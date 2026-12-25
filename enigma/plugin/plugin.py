# -*- coding: utf-8 -*-
# Pomoc i Dostęp Zdalny by Paker - ekran na telewizorze: ID, haslo, stan. Laczeniem zajmuje sie /usr/bin/paker-remote.
from __future__ import absolute_import
import json
import os
import random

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
    return native(TEXTS[key][lang()])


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
    tmp = CONFIG + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(cfg, f, indent=1)
    os.rename(tmp, CONFIG)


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
        owner.timer_conn = t.timeout.connect(fnc)
    return t


class PakerRemoteScreen(Screen):
    def __init__(self, session):
        k = 1.5 if getDesktop(0).size().width() >= 1920 else 1.0

        def p(*a):
            return ",".join(str(int(x * k)) for x in a)

        def w(name, x, y, cx, cy, size, extra=""):
            return '<widget name="%s" position="%s" size="%s" font="Regular;%s" valign="center" transparent="1" %s/>' % (name, p(x, y), p(cx, cy), p(size), extra)
        # kolory przyciskow jak na pilocie
        bar = '<eLabel position="%s" size="%s" backgroundColor="%s"/>'
        mid = 'halign="center" '
        self.skin = '<screen position="center,center" size="%s" title="%s">' % (p(760, 400), app_name()) + "".join((
            w("state", 20, 10, 720, 34, 22),
            w("idl", 20, 60, 240, 50, 22), w("id", 260, 60, 480, 50, 36),
            w("pwl", 20, 115, 240, 50, 22), w("pw", 260, 115, 480, 50, 36),
            w("info", 20, 180, 720, 90, 20),
            w("lan", 20, 275, 720, 34, 20),
            w("red", 20, 325, 170, 56, 18, mid), w("green", 205, 325, 170, 56, 18, mid),
            w("yellow", 390, 325, 170, 56, 18, mid), w("blue", 575, 325, 170, 56, 18, mid),
            bar % (p(20, 385), p(170, 5), "#00c03030"), bar % (p(205, 385), p(170, 5), "#0030a030"),
            bar % (p(390, 385), p(170, 5), "#00c0a020"), bar % (p(575, 385), p(170, 5), "#003060c0"),
        )) + "</screen>"
        Screen.__init__(self, session)
        for n in ("state", "idl", "id", "pwl", "pw", "info", "lan", "red", "green", "yellow", "blue"):
            self[n] = Label("")
        self["idl"].setText(_("id"))
        self["pwl"].setText(_("password"))
        self["info"].setText(_("info"))
        self["red"].setText(_("close"))
        self["yellow"].setText(_("newpw"))
        self["actions"] = ActionMap(["OkCancelActions", "ColorActions"], {
            "ok": self.close, "cancel": self.close, "red": self.close,
            "green": self.toggle, "yellow": self.ask_password, "blue": self.toggle_lan}, -1)
        self.timer = make_timer(self, self.refresh)
        self.onLayoutFinish.append(self.begin)
        self.onClose.append(self.timer.stop)

    def begin(self):
        if not os.path.exists(CONFIG):
            os.system(AGENT + " init >/dev/null 2>&1")
        if not read_json(STATUS):
            os.system(INIT + " start >/dev/null 2>&1")
        self.refresh()
        self.timer.start(2000, False)

    def refresh(self):
        c, s = read_json(CONFIG), read_json(STATUS)
        on, who = c.get("enabled", False), ", ".join(native(x) for x in s.get("sessions", []))
        if not on:
            state = _("off")
        elif who:
            state = _("connected") + " " + who
        else:
            state = _("ready") if s.get("state") == "on" else _("connecting")
        self["state"].setText(state)
        self["id"].setText(fmt_id(c.get("id", "")))
        self["pw"].setText(str(c.get("password", "")))
        self["green"].setText(_("disable") if on else _("enable"))
        self["lan"].setText(_("lan_on") if c.get("lan") else _("lan_off"))
        self["blue"].setText(_("lan_disable") if c.get("lan") else _("lan_enable"))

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
        self.change(lan=not read_json(CONFIG).get("lan", False))

    def ask_password(self):
        self.session.openWithCallback(self.set_password, MessageBox, _("newpw_ask"), MessageBox.TYPE_YESNO, default=False)

    def set_password(self, ok):
        if ok:
            self.change(password=new_password())


class Watcher(object):
    """Pokazuje na telewizorze krotka informacje, gdy ktos sie polaczy."""

    def __init__(self):
        self.seen = []
        self.timer = make_timer(self, self.check)
        self.timer.start(4000, False)

    def check(self):
        now = read_json(STATUS).get("sessions", [])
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


def main(session, **kwargs):
    session.open(PakerRemoteScreen)


def Plugins(**kwargs):
    return [
        PluginDescriptor(name=app_name(), description=_("desc"), where=PluginDescriptor.WHERE_PLUGINMENU, icon="plugin.png", fnc=main),
        PluginDescriptor(where=PluginDescriptor.WHERE_SESSIONSTART, fnc=session_start),
    ]
