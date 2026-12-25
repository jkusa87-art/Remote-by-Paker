// Pomoc i Dostęp Zdalny by Paker – program dla dekoderów z Enigma2 (Zgemma i inne).
// Ten sam protokół co shared/rtc.js i shared/lan.js: strona udostępniająca bez obrazu, tylko dostęp do usług dekodera.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"strings"
	"sync"
	"syscall"
	"time"
)

var version = "dev"

const brokers = "wss://public:public@public.cloud.shiftr.io wss://broker.emqx.io:8084/mqtt wss://broker.hivemq.com:8884/mqtt"

type Config struct {
	ID       string `json:"id"`
	Password string `json:"password"`
	Enabled  bool   `json:"enabled"`
	Lan      bool   `json:"lan"` // dostęp także do innych urządzeń w sieci dekodera
	Name     string `json:"name,omitempty"`
	Signal   string `json:"signal,omitempty"`
	TurnURL  string `json:"turnUrl,omitempty"`
	TurnUser string `json:"turnUser,omitempty"`
	TurnPass string `json:"turnPass,omitempty"`
}

var reID = regexp.MustCompile(`^[1-9]\d{8}$`)

func loadConfig(path string) (Config, error) {
	c := Config{Enabled: true}
	b, err := os.ReadFile(path)
	if err == nil {
		if err = json.Unmarshal(b, &c); err != nil {
			return c, err // uszkodzony plik zostawiamy, żeby nie zmienić po cichu ID i hasła
		}
	} else if !os.IsNotExist(err) {
		return c, err
	}
	if !reID.MatchString(c.ID) || len(c.Password) < 8 {
		if !reID.MatchString(c.ID) {
			c.ID = newID()
		}
		if len(c.Password) < 8 {
			c.Password = newPassword()
		}
		return c, saveConfig(path, c)
	}
	return c, nil
}

func saveConfig(path string, c Config) error {
	b, _ := json.MarshalIndent(c, "", " ")
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func boxName() string {
	for _, p := range []string{"/proc/stb/info/hwmodel", "/proc/stb/info/boxtype", "/proc/stb/info/model", "/etc/hostname"} {
		if b, err := os.ReadFile(p); err == nil {
			if s := strings.TrimSpace(string(b)); s != "" && len(s) <= 40 {
				return s
			}
		}
	}
	return "Enigma2"
}

type Status struct {
	mu   sync.Mutex
	path string
	last string
}

func (s *Status) write(state string, peers []string) {
	if peers == nil {
		peers = []string{}
	}
	b, _ := json.Marshal(map[string]any{"state": state, "sessions": peers, "version": version, "pid": os.Getpid()})
	s.mu.Lock()
	defer s.mu.Unlock()
	if string(b) == s.last {
		return
	}
	s.last = string(b)
	if os.WriteFile(s.path+".tmp", b, 0o600) == nil {
		_ = os.Rename(s.path+".tmp", s.path)
	}
}

// start – dodatek wersji dla Home Assistanta (homeassistant.go); na dekoderze pusty.
var start func(cfgPath string, st *Status) <-chan struct{}

func fmtID(id string) string { return id[:3] + " " + id[3:6] + " " + id[6:] }

func main() {
	cfgPath := flag.String("config", "/etc/enigma2/paker-remote.json", "plik ustawień")
	stPath := flag.String("status", "/tmp/paker-remote.status", "plik stanu")
	flag.Parse()
	switch flag.Arg(0) {
	case "version":
		fmt.Println(version)
		return
	case "init", "show":
		c, err := loadConfig(*cfgPath)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if flag.Arg(0) == "show" {
			fmt.Printf("\n  Pomoc i Dostęp Zdalny by Paker / Remote Help and Access by Paker %s\n\n  ID:                %s\n  Hasło / Password:  %s\n\n", version, fmtID(c.ID), c.Password)
		}
		return
	}
	debug.SetGCPercent(50)
	st := &Status{path: *stPath}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT)
	var wake <-chan struct{}
	if start != nil {
		wake = start(*cfgPath, st)
	}
	tick := time.NewTicker(2 * time.Second)
	var cur Config
	var host *Host
	first := true
	for {
		c, err := loadConfig(*cfgPath)
		if err != nil {
			fmt.Fprintln(os.Stderr, "ustawienia:", err)
		} else if first || c != cur {
			first = false
			cur = c
			if host != nil {
				host.Stop()
				host = nil
			}
			if c.Enabled {
				host = NewHost(c)
				host.Start()
			}
		}
		if host == nil {
			st.write("off", nil)
		} else {
			st.write(host.State())
		}
		select {
		case <-tick.C:
		case <-wake:
		case <-stop:
			if host != nil {
				host.Stop()
			}
			_ = os.Remove(*stPath)
			return
		}
	}
}
