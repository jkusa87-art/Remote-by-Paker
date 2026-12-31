# -*- coding: utf-8 -*-
# Pomoc i Dostęp Zdalny by Paker - ekran na telewizorze: ID, haslo, stan. Laczeniem zajmuje sie /usr/bin/paker-remote.
from __future__ import absolute_import
import json
import os
import random
import socket
import struct
import fcntl
import tempfile

from enigma import eTimer, getDesktop
from Components.ActionMap import ActionMap
from Components.Label import Label
from Components.Pixmap import Pixmap
from Components.Language import language
from Plugins.Plugin import PluginDescriptor
from Screens.MessageBox import MessageBox
from Screens.Screen import Screen

from . import banner
from .paker import descriptor
from .texts import NAMES, TEXTS
from .update import Updater   # update.py, packages.py, update_texts.py, paker.py, banner*.py, ui/ i certs.pem pochodza z Paker-Menedzer/PakerMenedzerEnigma2

CONFIG = "/etc/enigma2/paker-remote.json"
STATUS = "/tmp/paker-remote.status"
INIT = "/etc/init.d/paker-remote"
AGENT = "/usr/bin/paker-remote"
PACKAGE = "enigma2-plugin-extensions-paker-remote"


def lang():
    try:
        code = language.getLanguage()[:2]
    except Exception:
        code = "en"
    return code if code in NAMES else "en"


def native(s):
    # Python 2: enigma2 oczekuje bajtow UTF-8, Python 3: zwyklego napisu
    return s if isinstance(s, str) else s.encode("utf-8")


def _(key):
    return native(TEXTS[key].get(lang(), TEXTS[key]["en"]))


def app_name():
    return native(NAMES[lang()])


def read_json(path):
    try:
        with open(path) as f:
            v = json.load(f)
            return v if isinstance(v, dict) else {}
    except (IOError, OSError, ValueError):
        return {}


def save_config(cfg):
    fd, tmp = tempfile.mkstemp(prefix=".paker-remote-", dir=os.path.dirname(CONFIG))
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(cfg, f, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.rename(tmp, CONFIG)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def local_ip():
    """Primary active IPv4, then another active interface; no external lookup."""
    preferred = []
    try:
        with open("/proc/net/route") as f:
            for line in f:
                fields = line.split()
                if len(fields) > 7 and fields[1] == "00000000" and int(fields[3], 16) & 1:
                    preferred.append((int(fields[6]), fields[0]))
    except (IOError, OSError, ValueError):
        pass
    try:
        names = [name for _, name in sorted(preferred)] + sorted(os.listdir("/sys/class/net"))
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            for name in names:
                if name == "lo":
                    continue
                req = struct.pack("256s", name.encode("ascii")[:15])
                try:
                    flags = struct.unpack_from("H", fcntl.ioctl(sock.fileno(), 0x8913, req), 16)[0]
                    if not flags & 1:
                        continue
                    ip = socket.inet_ntoa(fcntl.ioctl(sock.fileno(), 0x8915, req)[20:24])
                    if not ip.startswith("127.") and ip != "0.0.0.0":
                        return ip
                except (IOError, OSError):
                    continue
        finally:
            sock.close()
    except (IOError, OSError, ValueError):
        pass
    return ""


def live_status():
    s = read_json(STATUS)
    try:
        pid = int(s.get("pid", 0))
        if pid <= 1 or os.readlink("/proc/%d/exe" % pid) != AGENT:
            return {}
    except (IOError, OSError, TypeError, ValueError):
        return {}
    return s


def new_password():
    r = random.SystemRandom()
    return "".join(r.choice("abcdefghjkmnpqrstuvwxyz23456789") for _i in range(12))


def fmt_id(i):
    i = str(i)
    return " ".join((i[0:3], i[3:6], i[6:9]))


def make_timer(owner, fnc):
    t = eTimer()
    try:
        t.callback.append(fnc)
    except AttributeError:
        owner.timer_connections = getattr(owner, "timer_connections", [])
        owner.timer_connections.append(t.timeout.connect(fnc))
    return t


class PakerRemoteScreen(Screen):
    def __init__(self, session):
        size = getDesktop(0).size()
        k = min(size.width() / 1280.0, size.height() / 720.0)
        bg, bar, card, line, white, muted, blue = "#000d1526", "#0013203a", "#0018263f", "#002a3a57", "#00e8eef8", "#009fb0c8", "#003b9eff"

        def p(*a):
            return ",".join(str(int(round(x * k))) for x in a)

        def box(x, y, cx, cy, color, z=-1):
            return '<eLabel position="%s" size="%s" backgroundColor="%s" zPosition="%d"/>' % (p(x, y), p(cx, cy), color, z)

        def panel(x, y, cx, cy):   # karta z cienka ramka, jak w programie na telefon i komputer
            return box(x, y, cx, cy, line, -2) + box(x + 1, y + 1, cx - 2, cy - 2, card) + box(x + 1, y + 50, cx - 2, 1, line, 0)

        def w(name, x, y, cx, cy, size, color=white, back=card, extra=""):
            return '<widget name="%s" position="%s" size="%s" font="Regular;%d" foregroundColor="%s" backgroundColor="%s" valign="%s" zPosition="2" %s/>' % (
                name, p(x, y), p(cx, cy), max(10, int(round(size * k))), color, back, "top" if name in ("info", "lan") else "center", extra)
        mid = 'halign="center" '
        icon_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "brand-%s.png" % ("fhd" if k >= 1.4 else "hd" if k >= 0.9 else "sd"))
        self.skin = '<screen position="center,center" size="%s" title="%s" backgroundColor="%s" flags="wfNoBorder">' % (p(1280, 720), app_name(), bg) + "".join((
            box(0, 0, 1280, 72, bar),
            '<widget name="brand" position="%s" size="%s" pixmap="%s" zPosition="2" scale="1"/>' % (p(36, 10), p(52, 52), icon_path),
            w("title", 98, 8, 800, 34, 24, white, bar), w("sub", 98, 40, 800, 24, 15, muted, bar),
            panel(36, 96, 740, 430), box(56, 116, 12, 12, "#00f0586b", 1),
            '<widget name="dot" position="%s" size="%s" backgroundColor="#0034c98b" font="Regular;10" zPosition="3"/>' % (p(56, 116), p(12, 12)),
            w("this", 80, 104, 400, 36, 17, muted), w("state", 400, 104, 356, 36, 16, muted, card, 'halign="right" '),
            w("info", 60, 164, 690, 70, 18, muted),
            w("idl", 60, 252, 180, 70, 18, muted), w("id", 250, 252, 500, 70, 46), box(60, 330, 692, 1, line, 1),
            w("pwl", 60, 340, 180, 70, 18, muted), w("pw", 250, 340, 500, 70, 42), box(60, 418, 692, 1, line, 1),
            w("ipl", 60, 428, 180, 70, 18, muted), w("ip", 250, 428, 500, 70, 32),
            panel(800, 96, 444, 430), w("side", 820, 104, 404, 36, 17, muted),
            w("lan", 824, 170, 396, 110, 22), w("hint", 824, 300, 396, 60, 17, blue),
            w("red", 36, 590, 296, 44, 19, white, bg, mid), w("green", 340, 590, 296, 44, 19, white, bg, mid),
            w("yellow", 644, 590, 296, 44, 19, white, bg, mid), w("blue", 948, 590, 296, 44, 19, white, bg, mid),
            box(36, 636, 296, 5, "#00c03030"), box(340, 636, 296, 5, "#0030a030"), box(644, 636, 296, 5, "#00c0a020"), box(948, 636, 296, 5, "#003060c0"),
            banner.xml(k),
        )) + "</screen>"
        Screen.__init__(self, session)
        self["brand"] = Pixmap()
        self.ads = banner.Banner(self, k)
        for n in ("title", "sub", "this", "side", "dot", "state", "idl", "id", "pwl", "pw", "ipl", "ip", "info", "lan", "hint", "red", "green", "yellow", "blue"):
            self[n] = Label("")
        self["title"].setText(app_name())
        self["sub"].setText(_("desc"))
        self["this"].setText(_("this"))
        self["side"].setText(_("access"))
        self["idl"].setText(_("id"))
        self["pwl"].setText(_("password"))
        self["info"].setText(_("info"))
        self["red"].setText(_("close"))
        self["ipl"].setText(_("ip"))
        self["hint"].setText(_("menu_lan"))
        self["blue"].setText(_("newpw"))
        self.revealed = False
        self["actions"] = ActionMap(["OkCancelActions", "ColorActions", "MenuActions"], {
            "ok": self.close, "cancel": self.close, "red": self.close,
            "green": self.toggle, "yellow": self.toggle_password, "blue": self.ask_password, "menu": self.toggle_lan}, -1)
        self.timer = make_timer(self, self.refresh)
        self.onLayoutFinish.append(self.begin)
        self.hide_timer = make_timer(self, self.hide_password)
        self.onClose.append(self.cleanup)
        self.onLayoutFinish.append(self.watch_version)

    def begin(self):
        if not os.path.exists(CONFIG):
            os.system(AGENT + " init >/dev/null 2>&1")
        if not live_status():
            os.system(INIT + " start >/dev/null 2>&1")
        self.refresh()
        self.timer.start(2000, False)

    def watch_version(self):
        # aktualizacja zatrzymuje usluge, wiec nie pytamy, gdy ktos jest wlasnie polaczony
        self.updater = Updater(self, PACKAGE, lambda: bool(live_status().get("sessions")))

    def refresh(self):
        c, s = read_json(CONFIG), live_status()
        on, who = c.get("enabled", False), ", ".join(native(x) for x in s.get("sessions", []))
        if not on:
            state = _("off")
        elif not s:
            state = _("not_running")
        elif who:
            state = _("connected") + " " + who
        else:
            state = _("ready") if s.get("state") == "on" else _("connecting")
        self["state"].setText(state)
        (self["dot"].show if on and s.get("state") == "on" else self["dot"].hide)()   # zielona kropka przykrywa czerwona
        self["id"].setText(fmt_id(c.get("id", "")))
        password = c.get("password", "")
        self["pw"].setText(native(password) if self.revealed and password else ("************" if password else "-"))
        self["yellow"].setText(_("hide_pw") if self.revealed else _("show_pw"))
        self["ip"].setText(local_ip() or _("no_ip"))
        self["green"].setText(_("disable") if on else _("enable"))
        self["lan"].setText(_("lan_on") if c.get("lan") else _("lan_off"))


    def toggle_password(self):
        if self.revealed:
            self.hide_password()
        else:
            self.revealed = True
            self.hide_timer.start(30000, True)
            self.refresh()

    def hide_password(self):
        self.hide_timer.stop()
        self.revealed = False
        self.refresh()

    def cleanup(self):
        self.timer.stop()
        self.hide_timer.stop()
        self.revealed = False
        self["pw"].setText("")

    def change(self, **kw):
        c = read_json(CONFIG)
        if not c.get("id"):
            return  # brak lub uszkodzony plik: nie nadpisujemy
        c.update(kw)
        try:
            save_config(c)
        except (IOError, OSError) as e:
            self.session.open(MessageBox, str(e), MessageBox.TYPE_ERROR, timeout=10)
        self.refresh()

    def toggle(self):
        self.change(enabled=not read_json(CONFIG).get("enabled", False))

    def toggle_lan(self):
        if read_json(CONFIG).get("lan", False):
            self.change(lan=False)
        else:
            self.session.openWithCallback(self.enable_lan, MessageBox, _("lan_on") + "?", MessageBox.TYPE_YESNO, default=False)

    def enable_lan(self, ok):
        if ok:
            self.change(lan=True)

    def ask_password(self):
        self.session.openWithCallback(self.set_password, MessageBox, _("newpw_ask"), MessageBox.TYPE_YESNO, default=False)

    def set_password(self, ok):
        if ok:
            self.hide_password()
            self.change(password=new_password())


class Watcher(object):
    """Pokazuje na telewizorze krotka informacje, gdy ktos sie polaczy."""

    def __init__(self):
        self.seen = []
        self.timer = make_timer(self, self.check)
        self.timer.start(4000, False)

    def check(self):
        now = live_status().get("sessions", [])
        new = [x for x in now if x not in self.seen]
        self.seen = now
        if new:
            try:
                from Tools.Notifications import AddPopup
                AddPopup(app_name() + "\n" + _("connected") + " " + ", ".join(native(x) for x in new), MessageBox.TYPE_INFO, 8, "PakerRemote")
            except Exception as e:
                print("[PakerRemote] %s" % e)


watcher = None


def session_start(reason, **kwargs):
    global watcher
    if reason == 0 and watcher is None:
        watcher = Watcher()
    elif reason == 1 and watcher is not None:
        watcher.timer.stop()
        watcher = None


def main(session, **kwargs):
    session.open(PakerRemoteScreen)


def icon():
    # Nowsze systemy skaluja ikone do skory (wtedy ostra jest wieksza), starsze by ja uciely - dla nich 100x40.
    try:
        from Components import PluginList
        if hasattr(PluginList, "BT_SCALE"):
            return "plugin-hd.png"
    except Exception:
        pass
    return "plugin.png"


def Plugins(**kwargs):
    return [
        descriptor(-10, name=app_name(), description=_("desc"), where=PluginDescriptor.WHERE_PLUGINMENU, icon=icon(), fnc=main),
        PluginDescriptor(where=PluginDescriptor.WHERE_SESSIONSTART, fnc=session_start),
    ]

