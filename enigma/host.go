package main

import (
	"crypto/subtle"
	"encoding/json"
	"strings"
	"sync"
	"time"

	"github.com/pion/webrtc/v4"
)

type Host struct {
	c     Config
	sig   *Signal
	api   *webrtc.API
	mu    sync.Mutex
	sess  map[string]*Session
	fails []time.Time
	dead  bool
}

func NewHost(c Config) *Host {
	h := &Host{c: c, sess: map[string]*Session{}}
	me := &webrtc.MediaEngine{}
	_ = me.RegisterDefaultCodecs() // pomocnik proponuje też obraz; odpowiadamy, ale nic nie wysyłamy
	h.api = webrtc.NewAPI(webrtc.WithMediaEngine(me))
	h.sig = NewSignal(prefix+c.ID, c.Signal, h.onSignal)
	return h
}
func (h *Host) Start() { h.sig.Start() }
func (h *Host) Stop() {
	h.mu.Lock()
	h.dead = true
	all := h.list()
	h.mu.Unlock()
	for _, s := range all {
		s.Close()
	}
	h.sig.Stop()
}
func (h *Host) list() (a []*Session) {
	for _, s := range h.sess {
		a = append(a, s)
	}
	return
}
func (h *Host) State() (string, []string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	var p []string
	for _, s := range h.sess {
		if s.ok.Load() {
			p = append(p, s.peerName())
		}
	}
	if h.sig.Online() {
		return "on", p
	}
	return "connecting", p
}
func (h *Host) locked() bool { // wołać z h.mu
	k := h.fails[:0]
	for _, t := range h.fails {
		if time.Since(t) < 10*time.Minute {
			k = append(k, t)
		}
	}
	h.fails = k
	return len(k) >= 8
}

// check sprawdza hasło; po 8 złych próbach blokuje logowanie na 10 minut.
func (h *Host) check(mac, nonce, fpH, fpC string) (ok, locked bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.locked() || fpH == "" || fpC == "" {
		return false, h.locked()
	}
	if subtle.ConstantTimeCompare([]byte(mac), []byte(proof(h.c.Password, nonce, fpH, fpC))) == 1 {
		return true, false
	}
	h.fails = append(h.fails, time.Now())
	return false, h.locked()
}

func (h *Host) onSignal(src, typ string, p json.RawMessage) {
	h.mu.Lock()
	s := h.sess[src]
	h.mu.Unlock()
	switch typ {
	case "OFFER":
		var m struct {
			SDP string `json:"sdp"`
		}
		if json.Unmarshal(p, &m) != nil || m.SDP == "" {
			return
		}
		if s != nil {
			s.Close()
		}
		h.mu.Lock()
		if h.dead {
			h.mu.Unlock()
			return
		}
		if len(h.sess) >= maxSess() {
			h.mu.Unlock()
			h.sig.Send(src, "LEAVE", map[string]string{"reason": "busy"})
			return
		}
		s = newSession(h, src)
		h.sess[src] = s
		h.mu.Unlock()
		go s.answer(m.SDP)
	case "CANDIDATE":
		var m struct {
			C *webrtc.ICECandidateInit `json:"c"`
		}
		if s != nil && json.Unmarshal(p, &m) == nil && m.C != nil {
			s.addICE(*m.C)
		}
	case "LEAVE":
		if s != nil {
			s.Close()
		}
	}
}

// maxSess: telefon po zmianie sieci łączy się od nowa, zanim stare połączenie wygaśnie, więc Home Assistant ma większy zapas.
func maxSess() int {
	if service != nil {
		return 10
	}
	return 3
}

func (h *Host) ice() []webrtc.ICEServer {
	a := []webrtc.ICEServer{{URLs: []string{"stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"}}, {URLs: []string{"stun:stun.cloudflare.com:3478"}}}
	if u := strings.Fields(strings.ReplaceAll(h.c.TurnURL, ",", " ")); len(u) > 0 {
		a = append(a, webrtc.ICEServer{URLs: u, Username: h.c.TurnUser, Credential: h.c.TurnPass})
	}
	return a
}
