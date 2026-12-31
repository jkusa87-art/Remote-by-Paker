import importlib
import json
import os
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

def mock_module(name, **values):
    module = types.ModuleType(name)
    module.__dict__.update(values)
    sys.modules[name] = module

class Timer:
    def __init__(self):
        self.callback = []
        self.running = False
    def start(self, delay, once):
        self.running = True
        self.delay = delay
        self.once = once
    def stop(self):
        self.running = False

class Screen(dict):
    def __init__(self, session):
        self.session = session
        self.onLayoutFinish = []
        self.onClose = []
    def close(self):
        for callback in self.onClose:
            callback()

class Label:
    def __init__(self, text=""):
        self.text = text
    def setText(self, text):
        self.text = text
    shown = True
    def show(self):
        self.shown = True
    def hide(self):
        self.shown = False

mock_module("enigma", eConsoleAppContainer=object, eTimer=Timer, getDesktop=lambda _: types.SimpleNamespace(size=lambda: types.SimpleNamespace(width=lambda:1280, height=lambda:720)))
mock_module("Components.ActionMap", ActionMap=lambda *args: args)
mock_module("Components.Label", Label=Label)
mock_module("Components.Pixmap", Pixmap=Label)
mock_module("Tools.LoadPixmap", LoadPixmap=lambda path: path)
mock_module("Components.Language", language=types.SimpleNamespace(getLanguage=lambda:"pl_PL"))
mock_module("Plugins.Plugin", PluginDescriptor=types.SimpleNamespace(WHERE_PLUGINMENU=1, WHERE_SESSIONSTART=2))
mock_module("Screens.MessageBox", MessageBox=types.SimpleNamespace(TYPE_YESNO=1, TYPE_ERROR=2))
mock_module("Screens.Screen", Screen=Screen)
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
plugin = importlib.import_module("plugin.plugin")

class PluginTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.TemporaryDirectory()
        self.addCleanup(self.root.cleanup)
        self.cfg = os.path.join(self.root.name, "config.json")
        self.status = os.path.join(self.root.name, "status.json")
        for key, value in (("CONFIG", self.cfg), ("STATUS", self.status)):
            p = patch.object(plugin, key, value)
            p.start()
            self.addCleanup(p.stop)
        plugin.save_config({"id":"123456789", "password":"abcdefgh2345", "enabled":True, "lan":False, "signal":"custom"})
        self.screen = plugin.PakerRemoteScreen(None)
    def test_password_hidden_and_timed(self):
        with patch.object(plugin, "local_ip", return_value="192.168.1.20"), patch.object(plugin, "live_status", return_value={"state":"on","sessions":[]}):
            self.screen.refresh()
            self.assertEqual(self.screen["ip"].text, "192.168.1.20")
            self.assertEqual(self.screen["id"].text, "123 456 789")
            self.assertNotIn("abcdefgh2345", self.screen["pw"].text)
            self.screen.toggle_password()
            self.assertEqual(self.screen["pw"].text,"abcdefgh2345")
            self.assertEqual(self.screen.hide_timer.delay,30000)
            self.assertTrue(self.screen.hide_timer.once)
            self.screen.hide_password()
            self.assertNotEqual(self.screen["pw"].text,"abcdefgh2345")
            self.screen.toggle_password()
            self.screen.close()
            self.assertFalse(self.screen.hide_timer.running)
            self.assertEqual(self.screen["pw"].text,"")
    def test_rotate_preserves_config(self):
        self.screen.set_password(False)
        self.assertEqual(plugin.read_json(self.cfg)["password"],"abcdefgh2345")
        with patch.object(plugin, "new_password", return_value="zyxwvuts2345"):
            self.screen.set_password(True)
        c = plugin.read_json(self.cfg)
        self.assertEqual(c["id"],"123456789")
        self.assertEqual(c["signal"],"custom")
        self.assertFalse(c["lan"])
        self.assertEqual(c["password"],"zyxwvuts2345")
        self.assertEqual(os.stat(self.cfg).st_mode & 0o777, 0o600)
        self.assertFalse(self.screen.revealed)
    def test_ip_and_state_refresh(self):
        with patch.object(plugin, "local_ip", side_effect=["192.168.1.20","192.168.1.21",""]), patch.object(plugin, "live_status", side_effect=[{"state":"on","sessions":[]},{"state":"on","sessions":["Tester"]},{}]):
            self.screen.refresh()
            self.assertEqual(self.screen["ip"].text,"192.168.1.20")
            self.screen.refresh()
            self.assertEqual(self.screen["ip"].text,"192.168.1.21")
            self.assertIn("Tester",self.screen["state"].text)
            self.screen.refresh()
            self.assertEqual(self.screen["ip"].text,plugin._("no_ip"))
            self.assertEqual(self.screen["state"].text,plugin._("not_running"))
    def test_stale_status(self):
        with open(self.status,"w") as f:
            json.dump({"pid":123,"state":"on","sessions":["Nobody"]},f)
        with patch.object(plugin.os,"readlink",side_effect=OSError):
            self.assertEqual(plugin.live_status(),{})
        with patch.object(plugin.os,"readlink",return_value=plugin.AGENT):
            self.assertEqual(plugin.live_status()["state"],"on")
    def test_all_languages(self):
        for key in ("ip","no_ip","show_pw","hide_pw","menu_lan","not_running","this","access"):
            self.assertEqual(set(plugin.TEXTS[key]),set(plugin.NAMES))
    def test_screen(self):
        import xml.etree.ElementTree as ET
        root = ET.fromstring(self.screen.skin)
        names = [e.get("name") for e in root if e.get("name")]
        self.assertEqual(sorted(names), sorted(self.screen.keys() - {"actions"}))
        for e in root:
            x, y = map(int, e.get("position").split(","))
            w, h = map(int, e.get("size").split(","))
            self.assertTrue(x + w <= 1280 and y + h <= 720)
            if e.get("pixmap"):
                self.assertTrue(os.path.exists(e.get("pixmap")))
        with patch.object(plugin, "live_status", return_value={"state":"on"}):
            self.screen.refresh()
            self.assertTrue(self.screen["dot"].shown)
            self.screen.toggle()
            self.assertFalse(self.screen["dot"].shown)
    def test_update_question(self):
        import hashlib, io
        update, packages = plugin.Updater.__init__.__globals__, importlib.import_module("plugin.packages")
        body = b"paczka"
        app = {"id":"remote", "package":plugin.PACKAGE, "folder":"PakerRemote", "version":"9.9.9", "sha256":hashlib.sha256(body).hexdigest(),
               "url":"https://example.invalid/Remote-Enigma2.ipk", "size":len(body), "names":{"en":"Remote"}, "desc":{"en":"x"}}
        catalog = json.dumps({"format":1, "apps":[app]}).encode()
        asked, sessions = [], ["Tester"]
        self.screen.session = types.SimpleNamespace(openWithCallback=lambda *a, **k: asked.append((a, k)))
        self.screen.execing = True
        with patch.object(packages, "fetch", return_value=catalog), patch.object(packages, "installed", return_value={plugin.PACKAGE:"1.9.10"}), \
             patch.dict(update, {"SKIPPED":os.path.join(self.root.name, "skip.json")}), patch.object(plugin, "live_status", side_effect=lambda: {"state":"on", "sessions":sessions}):
            self.screen.watch_version()
            up = self.screen.updater
            up.task.thread.join(5) if hasattr(up.task, "thread") else None
            up.checked(update["find"](plugin.PACKAGE), None)
            up.show()
            self.assertEqual(asked, [])   # ktos jest polaczony
            del sessions[:]
            up.show()
            self.assertIn("9.9.9", asked[0][0][2])
            asked[0][0][0]("skip")
            self.assertIsNone(update["find"](plugin.PACKAGE))
        self.screen.close()
    def test_icon(self):
        folder = pathlib.Path(plugin.__file__).parent
        for scale, size in ((True,(300,120)),(False,(100,40))):
            mock_module("Components.PluginList", **({"BT_SCALE":1} if scale else {}))
            mock_module("Components", PluginList=sys.modules["Components.PluginList"])
            data = (folder / plugin.icon()).read_bytes()
            self.assertEqual((int.from_bytes(data[16:20],"big"),int.from_bytes(data[20:24],"big")),size)
    def test_ip_no_network(self):
        with patch.object(plugin.os,"listdir",return_value=["lo"]):
            with patch.object(plugin,"open",side_effect=OSError,create=True):
                self.assertEqual(plugin.local_ip(),"")

if __name__ == "__main__":
    unittest.main()
