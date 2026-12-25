//go:build ha

package main

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestHAGate(t *testing.T) {
	ha := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "dom") }))
	defer ha.Close()
	_, p, _ := net.SplitHostPort(ha.Listener.Addr().String())
	port, _ := strconv.Atoi(p)
	sup := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/core/info" || r.Header.Get("Authorization") != "Bearer x" {
			w.WriteHeader(403)
			return
		}
		io.WriteString(w, `{"result":"ok","data":{"port":`+p+`,"ssl":true}}`)
	}))
	defer sup.Close()
	t.Setenv("SUPERVISOR_TOKEN", "x")
	haAPI = sup.URL
	haInfo.at = time.Time{}
	got := make(chan []byte, 50)
	g := NewGate(func(b []byte) bool { got <- append([]byte(nil), b...); return true }, false)
	g.nets = func() []Net { return []Net{{"192.168.1.5", 24}} }
	for h, want := range map[string]bool{haHost + ":" + p: true, haHost + ":22": false, "192.168.1.5:" + p: false, "192.168.1.5:22": false, "192.168.1.9:80": false, "127.0.0.1:" + p: false} {
		a, b, _ := strings.Cut(h, ":")
		n, _ := strconv.Atoi(b)
		if g.allow(a, n) != want {
			t.Error(h)
		}
	}
	g.lan = true
	if !g.allow("192.168.1.9", 80) || !g.allow("192.168.1.5", 22) || g.allow("8.8.8.8", 80) {
		t.Error("sieć domowa po włączeniu")
	}
	g.lan = false
	g.Frame(append([]byte{fOpen, 0, 0, 0, 1}, haHost+":"+strconv.Itoa(port)...))
	if b := <-got; b[0] != fOpened {
		t.Fatal(b)
	}
	g.Frame(append([]byte{fData, 0, 0, 0, 1}, "GET / HTTP/1.0\r\n\r\n"...))
	var all string
	for !strings.Contains(all, "dom") {
		select {
		case b := <-got:
			if b[0] == fData {
				all += string(b[5:])
			}
		case <-time.After(5 * time.Second):
			t.Fatal("brak odpowiedzi: ", all)
		}
	}
	g.Close()
}

func TestPanel(t *testing.T) {
	cfg := filepath.Join(t.TempDir(), "c.json")
	wake := make(chan struct{}, 1)
	s := httptest.NewServer(panelHandler(cfg, &Status{}, wake))
	defer s.Close()
	if r, _ := http.Get(s.URL + "/api/state"); r.StatusCode != 403 {
		t.Error("obcy adres musi być odrzucony", r.StatusCode)
	}
	haFrom = "127.0.0.1"
	defer func() { haFrom = supervisor }()
	call := func(body, ct string) (m map[string]any, code int) {
		r, err := http.Post(s.URL+"/api/set", ct, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		_ = json.NewDecoder(r.Body).Decode(&m)
		return m, r.StatusCode
	}
	a, _ := call(`{}`, "application/json")
	b, _ := call(`{"newPassword":true,"lan":true}`, "application/json")
	if a["id"] != b["id"] || a["password"] == b["password"] || a["lan"] != false || b["lan"] != true {
		t.Error(a, b)
	}
	if _, code := call(`{"enabled":false}`, "text/plain"); code != 400 {
		t.Error("zapytanie z obcej strony", code)
	}
	for _, f := range []string{"/", "/panel.js", "/i18n.js", "/qrcode.js"} {
		if r, _ := http.Get(s.URL + f); r.StatusCode != 200 {
			t.Error(f, r.StatusCode)
		}
	}
	o := filepath.Join(t.TempDir(), "o.json")
	_ = os.WriteFile(o, []byte(`{"turn_url":"turn:x:3478"}`), 0o600)
	applyOptions(cfg, o)
	if c, _ := loadConfig(cfg); c.TurnURL != "turn:x:3478" || c.Password != b["password"] {
		t.Error(c)
	}
}
