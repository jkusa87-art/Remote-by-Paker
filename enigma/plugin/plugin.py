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
from Components.Language import language
from Plugins.Plugin import PluginDescriptor
from Screens.MessageBox import MessageBox
from Screens.Screen import Screen

from .texts import NAMES, TEXTS

CONFIG = "/etc/enigma2/paker-remote.json"
STATUS = "/tmp/paker-remote.status"
INIT = "/etc/init.d/paker-remote"
AGENT = "/usr/bin/paker-remote"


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
        k = min(1.5 if size.width() >= 1920 else 1.0, size.width() / 800.0, size.height() / 500.0)

        def p(*a):
            return ",".join(str(int(x * k)) for x in a)

        def w(name, x, y, cx, cy, size, extra=""):
            return '<widget name="%s" position="%s" size="%s" font="Regular;%s" valign="center" transparent="1" %s/>' % (name, p(x, y), p(cx, cy), p(size), extra)
        # kolory przyciskow jak na pilocie
        bar = '<eLabel position="%s" size="%s" backgroundColor="%s"/>'
        mid = 'halign="center" '
        self.skin = '<screen position="center,center" size="%s" title="%s">' % (p(760, 460), app_name()) + "".join((
            w("state", 20, 10, 720, 34, 22),
            w("idl", 20, 60, 240, 50, 22), w("id", 260, 60, 480, 50, 36),
            w("pwl", 20, 115, 240, 50, 22), w("pw", 260, 115, 480, 50, 36),
            w("ipl", 20, 175, 240, 40, 22), w("ip", 260, 175, 480, 40, 28),
            w("info", 20, 220, 720, 82, 20),
            w("lan", 20, 305, 720, 34, 20),
            w("hint", 20, 340, 720, 24, 18),
            w("red", 20, 385, 170, 56, 18, mid), w("green", 205, 385, 170, 56, 18, mid),
            w("yellow", 390, 385, 170, 56, 18, mid), w("blue", 575, 385, 170, 56, 18, mid),
            bar % (p(20, 445), p(170, 5), "#00c03030"), bar % (p(205, 445), p(170, 5), "#0030a030"),
            bar % (p(390, 445), p(170, 5), "#00c0a020"), bar % (p(575, 445), p(170, 5), "#003060c0"),
        )) + "</screen>"
        Screen.__init__(self, session)
        for n in ("state", "idl", "id", "pwl", "pw", "ipl", "ip", "info", "lan", "hint", "red", "green", "yellow", "blue"):
            self[n] = Label("")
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

    def begin(self):
        if not os.path.exists(CONFIG):
            os.system(AGENT + " init >/dev/null 2>&1")
        if not live_status():
            os.system(INIT + " start >/dev/null 2>&1")
        self.refresh()
        self.timer.start(2000, False)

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
        PluginDescriptor(name=app_name(), description=_("desc"), where=PluginDescriptor.WHERE_PLUGINMENU, icon=icon(), fnc=main),
        PluginDescriptor(where=PluginDescriptor.WHERE_SESSIONSTART, fnc=session_start),
    ]

