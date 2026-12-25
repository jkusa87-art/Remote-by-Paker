//go:build ha

// Wersja dla Home Assistanta (dodatek). Udostępnia tylko samego Home Assistanta; inne urządzenia w domu dopiero po włączeniu.
// Strona ustawień jest dostępna wyłącznie przez panel Home Assistanta (ingress), czyli po zalogowaniu się tam jako administrator.
package main

import (
	"context"
	"crypto/tls"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed panel
var panel embed.FS

const (
	haHost     = "172.30.32.1" // stały adres Home Assistanta w sieci wewnętrznej, taki sam w każdej instalacji
	supervisor = "172.30.32.2"
)

var haInfo = struct {
	sync.Mutex
	port int
	ssl  bool
	at   time.Time
}{port: 8123}

// zmienne tylko do testów
var haLocal, haAPI, haFrom = "127.0.0.1", "http://supervisor", supervisor

func api(path string, out any) error {
	r, _ := http.NewRequest("GET", haAPI+path, nil)
	r.Header.Set("Authorization", "Bearer "+os.Getenv("SUPERVISOR_TOKEN"))
	c := http.Client{Timeout: 5 * time.Second}
	a, err := c.Do(r)
	if err != nil {
		return err
	}
	defer a.Body.Close()
	if a.StatusCode != 200 {
		return fmt.Errorf("%s: %d", path, a.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(a.Body, 1<<20)).Decode(&struct {
		Data any `json:"data"`
	}{out})
}

// target: port i rodzaj połączenia Home Assistanta; użytkownik może je zmienić w configuration.yaml
func target() (int, bool) {
	haInfo.Lock()
	defer haInfo.Unlock()
	if time.Since(haInfo.at) > time.Minute {
		haInfo.at = time.Now()
		var d struct {
			Port int  `json:"port"`
			SSL  bool `json:"ssl"`
		}
		if err := api("/core/info", &d); err == nil && d.Port > 0 && d.Port < 65536 {
			haInfo.port, haInfo.ssl = d.Port, d.SSL
		}
	}
	return haInfo.port, haInfo.ssl
}

func dialHA(ctx context.Context) (net.Conn, error) {
	port, ssl := target()
	d := &net.Dialer{Timeout: 5 * time.Second}
	c, err := d.DialContext(ctx, "tcp", net.JoinHostPort(haLocal, strconv.Itoa(port)))
	if err != nil || !ssl {
		return c, err
	}
	// Certyfikat jest wystawiony na adres domowy, a łączymy się z tym samym komputerem, więc nazwy nie da się porównać.
	t := tls.Client(c, &tls.Config{InsecureSkipVerify: true, NextProtos: []string{"http/1.1"}})
	if err := t.HandshakeContext(ctx); err != nil {
		c.Close()
		return nil, err
	}
	return t, nil
}

func init() {
	service = &Service{Host: haHost, OS: "homeassistant", Kind: "ha", Dial: dialHA,
		Port: func() int { p, _ := target(); return p }, Ignore: regexp.MustCompile(`^(hassio|docker|br-|veth)`)}
	start = startPanel
}

func startPanel(cfgPath string, st *Status) <-chan struct{} {
	wake := make(chan struct{}, 1)
	applyOptions(cfgPath, "/data/options.json")
	go func() {
		for {
			var d struct {
				Port int `json:"ingress_port"`
			}
			if err := api("/addons/self/info", &d); err != nil || d.Port == 0 {
				fmt.Fprintln(os.Stderr, "panel:", err)
				time.Sleep(5 * time.Second)
				continue
			}
			h := panelHandler(cfgPath, st, wake)
			s := &http.Server{Addr: net.JoinHostPort(haHost, strconv.Itoa(d.Port)), Handler: h, ReadHeaderTimeout: 10 * time.Second}
			fmt.Println("panel:", s.Addr)
			fmt.Fprintln(os.Stderr, "panel:", s.ListenAndServe())
			time.Sleep(5 * time.Second)
		}
	}()
	return wake
}

// applyOptions przenosi zaawansowane opcje dodatku (własny serwer) do ustawień programu.
func applyOptions(cfgPath, options string) {
	var o struct {
		Signal   string `json:"signal_server"`
		TurnURL  string `json:"turn_url"`
		TurnUser string `json:"turn_user"`
		TurnPass string `json:"turn_password"`
	}
	b, err := os.ReadFile(options)
	if err != nil || json.Unmarshal(b, &o) != nil {
		return
	}
	c, err := loadConfig(cfgPath)
	if err != nil {
		return
	}
	n := c
	n.Signal, n.TurnURL, n.TurnUser, n.TurnPass = o.Signal, o.TurnURL, o.TurnUser, o.TurnPass
	if n != c {
		_ = saveConfig(cfgPath, n)
	}
}

func panelHandler(cfgPath string, st *Status, wake chan<- struct{}) http.Handler {
	files, _ := fs.Sub(panel, "panel")
	static := http.FileServer(http.FS(files))
	var mu sync.Mutex
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ip, _, _ := net.SplitHostPort(r.RemoteAddr); ip != haFrom { // tylko Home Assistant, nikt z sieci
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !strings.HasPrefix(r.URL.Path, "/api") {
			static.ServeHTTP(w, r)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		c, err := loadConfig(cfgPath)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		if r.Method == http.MethodPost {
			var m struct {
				Enabled *bool `json:"enabled"`
				Lan     *bool `json:"lan"`
				NewPass bool  `json:"newPassword"`
			}
			// Content-Type JSON: obca strona nie wyśle takiego zapytania bez zgody przeglądarki
			if r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&m) != nil {
				http.Error(w, "bad request", 400)
				return
			}
			if m.Enabled != nil {
				c.Enabled = *m.Enabled
			}
			if m.Lan != nil {
				c.Lan = *m.Lan
			}
			if m.NewPass {
				c.Password = newPassword()
			}
			if err := saveConfig(cfgPath, c); err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			select {
			case wake <- struct{}{}:
			default:
			}
		}
		st.mu.Lock()
		last := json.RawMessage(st.last)
		st.mu.Unlock()
		if len(last) == 0 {
			last = json.RawMessage(`{"state":"connecting","sessions":[]}`)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(M{"id": c.ID, "password": c.Password, "enabled": c.Enabled, "lan": c.Lan, "version": version, "status": last})
	})
}
