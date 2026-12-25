package main

import (
	"encoding/json"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pion/webrtc/v4"
)

type M = map[string]any

type Session struct {
	h     *Host
	src   string
	nonce string
	ok    atomic.Bool
	over  atomic.Bool

	mu     sync.Mutex
	name   string
	pc     *webrtc.PeerConnection
	dc     *webrtc.DataChannel
	lan    *Gate
	lanOK  bool
	remote bool
	iceQ   []webrtc.ICECandidateInit
	timer  *time.Timer
}

func newSession(h *Host, src string) *Session {
	s := &Session{h: h, src: src, nonce: rndHex(16)}
	s.timer = time.AfterFunc(2*time.Minute, func() {
		if !s.ok.Load() {
			s.Close()
		}
	})
	return s
}
func (s *Session) peerName() string { s.mu.Lock(); defer s.mu.Unlock(); return s.name }

func (s *Session) answer(sdp string) {
	pc, err := s.h.api.NewPeerConnection(webrtc.Configuration{ICEServers: s.h.ice()})
	if err != nil {
		s.Close()
		return
	}
	s.mu.Lock()
	if s.over.Load() {
		s.mu.Unlock()
		pc.Close()
		return
	}
	s.pc = pc
	s.mu.Unlock()
	pc.OnICECandidate(func(c *webrtc.ICECandidate) {
		if c == nil {
			return
		}
		if s.ok.Load() {
			s.send(M{"t": "ice", "c": c.ToJSON()})
		} else {
			s.h.sig.Send(s.src, "CANDIDATE", M{"c": c.ToJSON()})
		}
	})
	pc.OnConnectionStateChange(func(st webrtc.PeerConnectionState) {
		if st == webrtc.PeerConnectionStateFailed || st == webrtc.PeerConnectionStateClosed {
			go s.Close()
		}
	})
	pc.OnDataChannel(func(d *webrtc.DataChannel) {
		switch d.Label() {
		case "ctl":
			s.mu.Lock()
			if s.dc != nil {
				s.mu.Unlock()
				_ = d.Close()
				return
			}
			s.dc = d
			s.mu.Unlock()
			d.OnMessage(func(m webrtc.DataChannelMessage) { s.onMsg(m.Data) })
			d.OnClose(func() { go s.Close() })
		case "lan":
			s.bindLan(d)
		}
	})
	if err = pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: sdp}); err != nil {
		s.Close()
		return
	}
	s.mu.Lock()
	s.remote = true
	q := s.iceQ
	s.iceQ = nil
	s.mu.Unlock()
	for _, c := range q {
		_ = pc.AddICECandidate(c)
	}
	a, err := pc.CreateAnswer(nil)
	if err == nil {
		err = pc.SetLocalDescription(a)
	}
	if err != nil {
		s.Close()
		return
	}
	s.h.sig.Send(s.src, "ANSWER", M{"sdp": pc.LocalDescription().SDP})
}

func (s *Session) addICE(c webrtc.ICECandidateInit) {
	s.mu.Lock()
	if !s.remote {
		if len(s.iceQ) < 128 {
			s.iceQ = append(s.iceQ, c)
		}
		s.mu.Unlock()
		return
	}
	pc := s.pc
	s.mu.Unlock()
	_ = pc.AddICECandidate(c)
}

func (s *Session) send(m M) {
	s.mu.Lock()
	d := s.dc
	s.mu.Unlock()
	if d == nil {
		return
	}
	b, _ := json.Marshal(m)
	_ = d.SendText(string(b))
}

func cut(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func (s *Session) onMsg(b []byte) {
	var m struct {
		T    string                   `json:"t"`
		Name string                   `json:"name"`
		Mac  string                   `json:"mac"`
		C    *webrtc.ICECandidateInit `json:"c"`
	}
	if json.Unmarshal(b, &m) != nil {
		return
	}
	switch m.T {
	case "bye":
		go s.Close()
		return
	case "hello":
		s.mu.Lock()
		if !s.ok.Load() {
			s.name = cut(m.Name, 60)
		}
		s.mu.Unlock()
		s.send(M{"t": "challenge", "nonce": s.nonce, "name": s.h.name(), "os": osName(), "v": 1})
		return
	case "auth":
		if s.ok.Load() {
			return
		}
		ok, locked := s.h.check(m.Mac, s.nonce, fingerprint(s.pc.LocalDescription().SDP), fingerprint(s.pc.RemoteDescription().SDP))
		if !ok {
			s.send(M{"t": "auth-fail", "locked": locked})
			time.AfterFunc(500*time.Millisecond, s.Close)
			return
		}
		s.ok.Store(true)
		s.send(M{"t": "accepted", "level": 3, "caps": M{"lan": true, "kind": kindName()}, "displays": []int{}})
		return
	}
	if !s.ok.Load() {
		return
	}
	switch m.T {
	case "ice":
		if m.C != nil {
			s.addICE(*m.C)
		}
	case "lan-req":
		n := localNets()
		if len(n) == 0 && service == nil {
			s.send(M{"t": "lan", "ok": false, "why": "nonet"})
			return
		}
		s.mu.Lock()
		s.lanOK = true
		s.mu.Unlock()
		if service != nil { // Home Assistant: jedna usługa pod stałym adresem, reszta sieci tylko po włączeniu
			if n == nil {
				n = []Net{}
			}
			s.send(M{"t": "lan", "ok": true, "nets": n, "self": s.h.c.Lan, "all": s.h.c.Lan, "ha": M{"host": service.Host, "port": service.Port()}})
			return
		}
		// self: usługi samego dekodera; all: także inne urządzenia w jego sieci
		s.send(M{"t": "lan", "ok": true, "nets": n, "self": true, "all": s.h.c.Lan})
	}
}

func osName() string {
	if service != nil {
		return service.OS
	}
	return "enigma2"
}
func kindName() string {
	if service != nil {
		return service.Kind
	}
	return "enigma"
}

func (h *Host) name() string {
	if h.c.Name != "" {
		return cut(h.c.Name, 40)
	}
	if service != nil {
		return "Home Assistant"
	}
	return boxName()
}

func (s *Session) bindLan(d *webrtc.DataChannel) {
	s.mu.Lock()
	if !s.lanOK || s.lan != nil || !s.ok.Load() || s.over.Load() {
		s.mu.Unlock()
		_ = d.Close()
		return
	}
	g := NewGate(func(b []byte) bool { return !s.over.Load() && d.Send(b) == nil }, s.h.c.Lan)
	s.lan = g
	s.mu.Unlock()
	d.OnMessage(func(m webrtc.DataChannelMessage) { g.Frame(m.Data) })
	d.OnClose(func() {
		g.Close()
		s.mu.Lock()
		if s.lan == g {
			s.lan = nil
		}
		s.mu.Unlock()
	})
}

func (s *Session) Close() {
	if s.over.Swap(true) {
		return
	}
	s.timer.Stop()
	s.h.mu.Lock()
	if s.h.sess[s.src] == s {
		delete(s.h.sess, s.src)
	}
	s.h.mu.Unlock()
	s.send(M{"t": "bye"})
	s.mu.Lock()
	pc, g := s.pc, s.lan
	s.mu.Unlock()
	if g != nil {
		g.Close()
	}
	if pc != nil {
		time.Sleep(50 * time.Millisecond)
		_ = pc.Close()
	}
}
