package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	_ "golang.org/x/crypto/x509roots/fallback" // dekodery często nie mają listy urzędów certyfikacji
)

const (
	prefix    = "pakerrd-"
	maxSignal = 256 * 1024
	maxQueue  = 64
)

func rnd(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return b
}
func rndHex(n int) string { return hex.EncodeToString(rnd(n)) }
func sha(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }
func newID() string {
	return strconv.FormatUint(100000000+uint64(binary.BigEndian.Uint32(rnd(4)))%900000000, 10)
}

// Hasło stałe jest długie, bo na dekoderze nikt nie potwierdza połączenia.
func newPassword() string {
	const abc = "abcdefghjkmnpqrstuvwxyz23456789" // 31 znaków
	var o []byte
	for len(o) < 12 {
		if x := rnd(1)[0]; x < 248 {
			o = append(o, abc[x%31])
		}
	}
	return string(o)
}
func topic(id string) string { return "pakerrd/v1/" + hex.EncodeToString(sha("topic|" + id))[:32] }
func proof(pw, nonce, fpH, fpC string) string {
	m := hmac.New(sha256.New, []byte(strings.ToLower(strings.TrimSpace(pw))))
	m.Write([]byte(nonce + "|" + fpH + "|" + fpC))
	return hex.EncodeToString(m.Sum(nil))
}

var reFp = regexp.MustCompile(`a=fingerprint:\S+\s+([0-9A-Fa-f:]+)`)

func fingerprint(sdp string) string {
	if m := reFp.FindStringSubmatch(sdp); m != nil {
		return strings.ToUpper(m[1])
	}
	return ""
}

func gcm(id string) cipher.AEAD {
	b, _ := aes.NewCipher(sha("key|" + id))
	g, _ := cipher.NewGCM(b)
	return g
}
func seal(id string, text []byte) []byte { iv := rnd(12); return gcm(id).Seal(iv, iv, text, nil) }
func unseal(id string, b []byte) ([]byte, error) {
	if len(b) < 28 {
		return nil, errors.New("short")
	}
	return gcm(id).Open(nil, b[:12], b[12:], nil)
}

func mqStr(s string) []byte { return append([]byte{byte(len(s) >> 8), byte(len(s))}, s...) }
func mqPkt(t byte, body []byte) []byte {
	h := []byte{t}
	n := len(body)
	for {
		x := byte(n % 128)
		n /= 128
		if n > 0 {
			x |= 128
		}
		h = append(h, x)
		if n == 0 {
			break
		}
	}
	return append(h, body...)
}

// mqNext wyjmuje jedną pełną ramkę MQTT; ok=false: za mało danych.
func mqNext(b []byte) (t byte, body, rest []byte, ok bool, err error) {
	if len(b) < 2 {
		return
	}
	n, mul, i := 0, 1, 1
	for ; ; i++ {
		if i > 4 {
			return 0, nil, b, false, errors.New("mqtt: długość")
		}
		if i >= len(b) {
			return 0, nil, b, false, nil
		}
		n += int(b[i]&127) * mul
		mul *= 128
		if b[i]&128 == 0 {
			break
		}
	}
	if n > maxSignal {
		return 0, nil, b, false, errors.New("mqtt: za duża ramka")
	}
	if len(b) < i+1+n {
		return 0, nil, b, false, nil
	}
	return b[0], b[i+1 : i+1+n], b[i+1+n:], true, nil
}

type pending struct {
	topic string
	body  []byte
	at    time.Time
}

type Broker struct {
	s     *Signal
	raw   string
	mu    sync.Mutex
	ws    *websocket.Conn
	ready bool
	queue []pending
}

type Signal struct {
	id      string // pełne ID (z prefiksem) – temat i klucz szyfrowania
	onMsg   func(src, typ string, p json.RawMessage)
	brokers []*Broker
	seen    map[string]time.Time
	mu      sync.Mutex
	done    chan struct{}
	once    sync.Once
}

func NewSignal(id, urls string, onMsg func(src, typ string, p json.RawMessage)) *Signal {
	if strings.TrimSpace(urls) == "" {
		urls = brokers
	}
	s := &Signal{id: id, onMsg: onMsg, seen: map[string]time.Time{}, done: make(chan struct{})}
	for _, u := range strings.FieldsFunc(urls, func(r rune) bool { return r == ',' || r == ' ' || r == '\n' || r == '\t' }) {
		s.brokers = append(s.brokers, &Broker{s: s, raw: u})
	}
	return s
}
func (s *Signal) Start() {
	for _, b := range s.brokers {
		go b.loop()
	}
}
func (s *Signal) Stop() {
	s.once.Do(func() { close(s.done) })
	for _, b := range s.brokers {
		b.mu.Lock()
		if b.ws != nil {
			b.ws.Close()
		}
		b.mu.Unlock()
	}
}
func (s *Signal) Online() bool {
	for _, b := range s.brokers {
		b.mu.Lock()
		r := b.ready
		b.mu.Unlock()
		if r {
			return true
		}
	}
	return false
}

func (b *Broker) loop() {
	delay := time.Second
	for {
		if b.run() {
			delay = time.Second
		}
		select {
		case <-b.s.done:
			return
		case <-time.After(delay/2 + time.Duration(int64(delay/2)*int64(rnd(1)[0])/255)):
		}
		if delay *= 2; delay > 30*time.Second {
			delay = 30 * time.Second
		}
	}
}

func (b *Broker) run() (was bool) {
	u, err := url.Parse(b.raw)
	if err != nil {
		return
	}
	flags := byte(2)
	var auth []byte
	if u.User != nil {
		pw, _ := u.User.Password()
		auth = append(mqStr(u.User.Username()), mqStr(pw)...)
		flags = 0xc2
		u.User = nil
	}
	d := websocket.Dialer{HandshakeTimeout: 15 * time.Second, Subprotocols: []string{"mqtt"}, Proxy: http.ProxyFromEnvironment}
	ws, _, err := d.Dial(u.String(), nil)
	if err != nil {
		return
	}
	defer ws.Close()
	ws.SetReadLimit(2 * maxSignal)
	b.mu.Lock()
	b.ws = ws
	b.mu.Unlock()
	select {
	case <-b.s.done:
		return
	default:
	}
	defer func() { b.mu.Lock(); b.ws, b.ready = nil, false; b.mu.Unlock() }()
	conn := append(append(mqStr("MQTT"), 4, flags, 0, 60), append(mqStr("pk"+rndHex(8)), auth...)...)
	if b.write(mqPkt(0x10, conn)) != nil {
		return
	}
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		t := time.NewTicker(30 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-stop:
				return
			case <-t.C:
				_ = b.write([]byte{0xc0, 0})
			}
		}
	}()
	var buf []byte
	for {
		_ = ws.SetReadDeadline(time.Now().Add(90 * time.Second)) // odpowiedzi na ping przychodzą co 30 s
		_, data, err := ws.ReadMessage()
		if err != nil || len(buf)+len(data) > 2*maxSignal {
			return
		}
		buf = append(buf, data...)
		for {
			t, body, rest, ok, err := mqNext(buf)
			if err != nil {
				return
			}
			if !ok {
				break
			}
			buf = append([]byte(nil), rest...)
			switch t & 0xf0 {
			case 0x20:
				if len(body) != 2 || body[1] != 0 || b.write(mqPkt(0x82, append(append([]byte{0, 1}, mqStr(topic(b.s.id))...), 0))) != nil {
					return
				}
			case 0x90:
				if len(body) != 3 || body[2] != 0 {
					return
				}
				was = true
				b.mu.Lock()
				b.ready = true
				q := b.queue
				b.queue = nil
				b.mu.Unlock()
				for _, p := range q {
					if time.Since(p.at) < 30*time.Second {
						_ = b.write(mqPkt(0x30, append(mqStr(p.topic), p.body...)))
					}
				}
			case 0x30:
				if len(body) < 2 || t&6 != 0 {
					return
				}
				n := int(body[0])<<8 | int(body[1])
				if n == 0 || 2+n > len(body) {
					return
				}
				if string(body[2:2+n]) == topic(b.s.id) {
					b.s.in(append([]byte(nil), body[2+n:]...))
				}
			}
		}
	}
}
func (b *Broker) write(p []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ws == nil {
		return errors.New("rozłączony")
	}
	_ = b.ws.SetWriteDeadline(time.Now().Add(10 * time.Second))
	return b.ws.WriteMessage(websocket.BinaryMessage, p)
}

type envelope struct {
	I       string          `json:"i"`
	T       int64           `json:"t"`
	Src     string          `json:"src"`
	Type    string          `json:"type"`
	Payload json.RawMessage `json:"payload"`
}

var reMsg, reSrc = regexp.MustCompile(`^[0-9a-f]{16}$`), regexp.MustCompile(`^pakerrd-(?:[1-9]\d{8}|c[0-9a-f]{16})$`)

const fresh = 10 * time.Minute

func (s *Signal) in(data []byte) {
	text, err := unseal(s.id, data)
	if err != nil {
		return
	}
	var m envelope
	if json.Unmarshal(text, &m) != nil || !reMsg.MatchString(m.I) || !reSrc.MatchString(m.Src) || m.Src == s.id {
		return
	}
	now := time.Now()
	if d := now.Sub(time.UnixMilli(m.T)); d > fresh || d < -fresh {
		return
	}
	s.mu.Lock()
	if _, dup := s.seen[m.I]; dup {
		s.mu.Unlock()
		return
	}
	if len(s.seen) > 2000 {
		for k, t := range s.seen {
			if now.Sub(t) > 2*fresh {
				delete(s.seen, k)
			}
		}
		if len(s.seen) > 5000 { // zalewanie wiadomościami: odrzucamy zamiast zapominać świeże identyfikatory
			s.mu.Unlock()
			return
		}
	}
	s.seen[m.I] = now
	s.mu.Unlock()
	s.onMsg(m.Src, m.Type, m.Payload)
}

func (s *Signal) Send(dst, typ string, payload any) {
	p, _ := json.Marshal(payload)
	text, _ := json.Marshal(envelope{I: rndHex(8), T: time.Now().UnixMilli(), Src: s.id, Type: typ, Payload: p})
	if len(text) > maxSignal-128 {
		return
	}
	body, tp := seal(s.id, text), topic(dst)
	for _, b := range s.brokers {
		b.mu.Lock()
		if !b.ready {
			if len(b.queue) >= maxQueue {
				b.queue = b.queue[1:]
			}
			b.queue = append(b.queue, pending{tp, body, time.Now()})
			b.mu.Unlock()
			continue
		}
		b.mu.Unlock()
		go func(b *Broker) { _ = b.write(mqPkt(0x30, append(mqStr(tp), body...))) }(b)
	}
}
