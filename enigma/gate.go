package main

import (
	"context"
	"encoding/binary"
	"errors"
	"net"
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// Gate – połączenia TCP w kanale „lan”; ramki i okna jak w shared/lan.js (klasa Server).
const (
	fOpen, fOpened, fData, fClose, fAck = 1, 2, 3, 4, 5
	chunk, window, maxConn              = 16 * 1024, 192 * 1024, 80
)

type Net struct {
	IP     string `json:"ip"`
	Prefix int    `json:"prefix"`
}

var reVirtual = regexp.MustCompile(`^(lo|tun|tap|wg|ppp|docker|br-|veth|sit|ip6)`)

func localNets() (out []Net) {
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || reVirtual.MatchString(i.Name) || (service != nil && service.Ignore != nil && service.Ignore.MatchString(i.Name)) {
			continue
		}
		as, _ := i.Addrs()
		for _, a := range as {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.To4() == nil || !n.IP.IsPrivate() {
				continue
			}
			if p, _ := n.Mask.Size(); p >= 8 && p <= 30 && len(out) < 3 {
				out = append(out, Net{n.IP.To4().String(), p})
			}
		}
	}
	return
}

// permitted: zawsze sam dekoder; inne urządzenia z jego sieci tylko po włączeniu w ustawieniach.
func permitted(host string, nets []Net, lan bool) bool {
	ip, err := netip.ParseAddr(host)
	if err != nil || !ip.Is4() || !ip.IsPrivate() {
		return false
	}
	for _, n := range nets {
		if n.IP == host {
			return true
		}
	}
	if !lan {
		return false
	}
	for _, n := range nets {
		own, err := netip.ParseAddr(n.IP)
		if err != nil {
			continue
		}
		p := netip.PrefixFrom(own, n.Prefix).Masked()
		b := ip.As4()
		rest := binary.BigEndian.Uint32(b[:]) & (1<<(32-n.Prefix) - 1)
		if p.Contains(ip) && rest != 0 && rest != 1<<(32-n.Prefix)-1 {
			return true
		}
	}
	return false
}

type Gate struct {
	send  func([]byte) bool
	svc   *Service
	lan   bool
	nets  func() []Net
	mu    sync.Mutex
	conns map[uint32]*conn
	dead  bool
}

type conn struct {
	g       *Gate
	id      uint32
	ctx     context.Context
	cancel  context.CancelFunc
	mu      sync.Mutex
	cond    *sync.Cond
	queue   [][]byte
	waiting int
	credit  int
	ending  bool // druga strona skończyła: dopisz kolejkę i zamknij
	over    bool
	c       net.Conn
}

func NewGate(send func([]byte) bool, lan bool) *Gate {
	return &Gate{send: send, lan: lan, svc: service, nets: localNets, conns: map[uint32]*conn{}}
}

// Service – jedna wybrana usługa zamiast całego urządzenia (Home Assistant). nil: dekoder.
type Service struct {
	Host   string
	Port   func() int
	Dial   func(ctx context.Context) (net.Conn, error)
	OS     string
	Kind   string
	Ignore *regexp.Regexp // sieci wewnętrzne, których nie pokazujemy
}

var service *Service

func (g *Gate) allow(host string, port int) bool {
	if g.svc == nil {
		return permitted(host, g.nets(), g.lan)
	}
	return g.svc.is(host, port) || (g.lan && permitted(host, g.nets(), true))
}
func (s *Service) is(host string, port int) bool {
	return s != nil && host == s.Host && port == s.Port()
}

func (g *Gate) out(t byte, id uint32, body []byte) bool {
	b := make([]byte, 5+len(body))
	b[0] = t
	binary.BigEndian.PutUint32(b[1:], id)
	copy(b[5:], body)
	return g.send(b)
}

func (g *Gate) Frame(b []byte) {
	if len(b) < 5 {
		return
	}
	id, body := binary.BigEndian.Uint32(b[1:]), b[5:]
	g.mu.Lock()
	if g.dead {
		g.mu.Unlock()
		return
	}
	c := g.conns[id]
	if b[0] == fOpen {
		if c != nil {
			g.mu.Unlock()
			return
		}
		host, ps, _ := strings.Cut(string(body), ":")
		port, err := strconv.Atoi(ps)
		if err != nil || port < 1 || port > 65535 || len(g.conns) >= maxConn || !g.allow(host, port) {
			g.mu.Unlock()
			g.out(fClose, id, []byte("denied"))
			return
		}
		c = &conn{g: g, id: id, credit: window}
		c.cond = sync.NewCond(&c.mu)
		c.ctx, c.cancel = context.WithCancel(context.Background())
		g.conns[id] = c
		g.mu.Unlock()
		var dial func(context.Context) (net.Conn, error)
		if g.svc.is(host, port) {
			dial = g.svc.Dial
		}
		go c.run(net.JoinHostPort(host, strconv.Itoa(port)), dial)
		return
	}
	if b[0] == fClose {
		delete(g.conns, id)
	}
	g.mu.Unlock()
	if c == nil {
		return
	}
	switch b[0] {
	case fData:
		c.mu.Lock()
		c.waiting += len(body)
		full := c.waiting > window+4*chunk+65536
		c.queue = append(c.queue, append([]byte(nil), body...))
		c.cond.Broadcast()
		c.mu.Unlock()
		if full {
			c.finish("error")
		}
	case fAck:
		if len(body) == 4 {
			c.mu.Lock()
			if n := int64(c.credit) + int64(binary.BigEndian.Uint32(body)); n < window {
				c.credit = int(n)
			} else {
				c.credit = window
			}
			c.cond.Broadcast()
			c.mu.Unlock()
		}
	case fClose:
		c.mu.Lock()
		c.ending = true
		if c.c == nil {
			c.cancel()
		}
		c.cond.Broadcast()
		c.mu.Unlock()
	}
}

func (c *conn) run(addr string, dial func(context.Context) (net.Conn, error)) {
	if dial == nil {
		dial = func(ctx context.Context) (net.Conn, error) {
			d := net.Dialer{Timeout: 3 * time.Second}
			return d.DialContext(ctx, "tcp4", addr)
		}
	}
	s, err := dial(c.ctx)
	if err != nil {
		why := "error"
		var ne net.Error
		if errors.Is(err, syscall.ECONNREFUSED) {
			why = "refused"
		} else if errors.As(err, &ne) && ne.Timeout() {
			why = "timeout"
		}
		c.finish(why)
		return
	}
	c.mu.Lock()
	if c.over {
		c.mu.Unlock()
		s.Close()
		return
	}
	c.c = s
	c.mu.Unlock()
	if !c.g.out(fOpened, c.id, nil) {
		c.finish("gone")
		return
	}
	go c.writer(s)
	buf := make([]byte, chunk)
	for {
		n, err := s.Read(buf)
		if n > 0 {
			c.mu.Lock()
			for c.credit <= 0 && !c.over {
				c.cond.Wait()
			}
			c.credit -= n
			over := c.over
			c.mu.Unlock()
			if over || !c.g.out(fData, c.id, buf[:n]) {
				break
			}
		}
		if err != nil {
			break
		}
	}
	c.finish("eof")
}

func (c *conn) writer(s net.Conn) {
	for {
		c.mu.Lock()
		for len(c.queue) == 0 && !c.ending && !c.over {
			c.cond.Wait()
		}
		if c.over || len(c.queue) == 0 {
			c.mu.Unlock()
			break
		}
		b := c.queue[0]
		c.queue = c.queue[1:]
		c.mu.Unlock()
		if _, err := s.Write(b); err != nil {
			break
		}
		c.mu.Lock()
		c.waiting -= len(b)
		c.mu.Unlock()
		var n [4]byte
		binary.BigEndian.PutUint32(n[:], uint32(len(b)))
		c.g.out(fAck, c.id, n[:])
	}
	c.finish("eof")
}

func (c *conn) finish(why string) {
	c.g.mu.Lock()
	mine := c.g.conns[c.id] == c
	if mine {
		delete(c.g.conns, c.id)
	}
	c.g.mu.Unlock()
	if mine {
		c.g.out(fClose, c.id, []byte(why))
	}
	c.kill()
}
func (c *conn) kill() {
	c.mu.Lock()
	c.over = true
	s := c.c
	c.cond.Broadcast()
	c.mu.Unlock()
	c.cancel()
	if s != nil {
		s.Close()
	}
}
func (g *Gate) Close() {
	g.mu.Lock()
	g.dead = true
	a := g.conns
	g.conns = map[uint32]*conn{}
	g.mu.Unlock()
	for _, c := range a {
		c.kill()
	}
}
