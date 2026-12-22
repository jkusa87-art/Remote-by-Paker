package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPermitted(t *testing.T) {
	n := []Net{{"192.168.1.50", 24}}
	for _, x := range []struct {
		ip      string
		lan, ok bool
	}{{"192.168.1.50", false, true}, {"192.168.1.1", false, false}, {"192.168.1.1", true, true}, {"192.168.1.0", true, false}, {"192.168.1.255", true, false}, {"192.168.2.1", true, false}, {"127.0.0.1", true, false}, {"8.8.8.8", true, false}, {"169.254.169.254", true, false}, {"x", true, false}, {"::1", true, false}} {
		if permitted(x.ip, n, x.lan) != x.ok {
			t.Error(x)
		}
	}
	if !permitted("10.1.1.0", []Net{{"10.1.0.9", 20}}, true) {
		t.Error("większa podsieć")
	}
}

func TestConfig(t *testing.T) {
	p := filepath.Join(t.TempDir(), "x", "c.json")
	a, err := loadConfig(p)
	if err != nil || !reID.MatchString(a.ID) || len(a.Password) != 12 || !a.Enabled || a.Lan {
		t.Fatal(a, err)
	}
	if b, _ := loadConfig(p); b != a {
		t.Error("ID i hasło muszą być stałe")
	}
	if fi, _ := os.Stat(p); fi.Mode().Perm() != 0o600 {
		t.Error(fi.Mode())
	}
	_ = os.WriteFile(p, []byte("{zepsute"), 0o600)
	if _, err := loadConfig(p); err == nil {
		t.Error("uszkodzony plik nie może dać nowego hasła po cichu")
	}
}

func TestMQTT(t *testing.T) {
	big := make([]byte, 300)
	b := mqPkt(0x30, big)
	for i := 0; i < len(b); i++ {
		if _, _, _, ok, err := mqNext(b[:i]); ok || err != nil {
			t.Fatal(i, ok, err)
		}
	}
	if _, body, rest, ok, _ := mqNext(append(b, 1)); !ok || len(body) != 300 || len(rest) != 1 {
		t.Error("ramka")
	}
	if _, _, _, _, err := mqNext([]byte{0x30, 255, 255, 255, 255, 1}); err == nil {
		t.Error("zła długość")
	}
	if x, err := unseal("a", seal("a", []byte("hej"))); err != nil || string(x) != "hej" {
		t.Error("szyfr")
	}
}

func TestLock(t *testing.T) {
	h := &Host{c: Config{Password: "Tajne haslo"}, sess: map[string]*Session{}}
	good := proof(" tajne HASLO ", "n", "H", "C")
	if ok, _ := h.check(good, "n", "H", "C"); !ok {
		t.Error("dobre hasło")
	}
	for i := 0; i < 8; i++ {
		h.check("x", "n", "H", "C")
	}
	if ok, l := h.check(good, "n", "H", "C"); ok || !l {
		t.Error("blokada")
	}
}
