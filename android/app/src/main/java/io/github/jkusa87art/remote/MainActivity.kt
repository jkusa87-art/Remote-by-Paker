package io.github.jkusa87art.remote

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.Icon
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.util.Locale

/** Pomoc i Dostęp Zdalny by Paker — okno programu. Interfejs to wspólny kod z folderu shared/ (WebView). */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var home: HomeView
    private var video: View? = null
    private var videoEnd: WebChromeClient.CustomViewCallback? = null
    private var netWatch: ConnectivityManager.NetworkCallback? = null
    private val local = LanLocal { type, key, v ->
        val s = when (v) { is ByteArray -> Base64.encodeToString(v, Base64.NO_WRAP); null -> ""; else -> v.toString() }
        runOnUiThread { if (!isDestroyed) web.evaluateJavascript("window.onPakerLan&&onPakerLan('$type','$key','$s')", null) }
    }
    private val files = FilesBridge(this)
    private var texts: Context? = null
    private var pendingPerm: PermissionRequest? = null
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var pendingDecide: Pair<String, Int>? = null
    private var ready = false
    private var pendingLink: String? = null
    private var pendingMic: ((Boolean) -> Unit)? = null
    private fun withMic(f: (Boolean) -> Unit) = runOnUiThread {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) f(true)
        else { pendingMic = f; requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC) }
    }

    private companion object {
        private var goneAt = -60_000L
        private var again = false // okno po zamknięciu silnika strony: link, który je otworzył, już został użyty
        const val REQ_CAM = 11
        const val REQ_FILE = 12
        const val REQ_PROJ = 13
        const val REQ_NOTIF = 14
        const val REQ_MIC = 15
        const val HOST = "appassets.androidplatform.net"
        const val HOME = "io.github.jkusa87art.remote.HOME"
        val OK_SCHEME = Regex("^(https?|mailto):", RegexOption.IGNORE_CASE)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#0B101B")
        window.navigationBarColor = Color.parseColor("#0B101B")
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true) // tylko wersja testowa
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0B101B"))
        val root = FrameLayout(this); root.addView(web, HomeView.full())

        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false

        web.webViewClient = object : WebViewClient() {
            /* Gdy systemowi zabraknie pamięci, zamyka proces strony. Bez tej obsługi Android zamykał wtedy cały program, razem z trwającym połączeniem. */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                android.util.Log.w("PakerRemote", "WebView renderer gone, crash=" + detail.didCrash())
                (view.parent as? android.view.ViewGroup)?.removeView(view)
                ready = false; gone = true; if (shown) window.decorView.post { revive() }
                return true
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                // instrukcja „Jak to działa” w ramce wewnątrz okna programu
                if (!request.isForMainFrame && request.url.scheme == "https" && request.url.host == "pakersoft.com") return false
                openUrl(request.url.toString()); return true
            }
            override fun onPageFinished(view: WebView?, url: String?) { ready = true; pendingLink?.let { deliverLink(it) }; pendingLink = null; pendingHome?.let { openHome(it) }; pendingHome = null }
        }
        val chrome = object : WebChromeClient() {
            // bez domyślnego szarego obrazka ze strzałką w pustym filmie
            override fun getDefaultVideoPoster(): android.graphics.Bitmap = android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (video != null) { callback.onCustomViewHidden(); return }
                video = view; videoEnd = callback; view.setBackgroundColor(Color.BLACK); root.addView(view, HomeView.full())
            }
            override fun onHideCustomView() { video?.let { root.removeView(it) }; video = null; videoEnd?.onCustomViewHidden(); videoEnd = null }
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val res = request.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                    if (res.isEmpty()) { request.deny(); return@runOnUiThread }
                    val need = res.map { if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) Manifest.permission.CAMERA else Manifest.permission.RECORD_AUDIO }
                        .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
                    if (need.isEmpty()) request.grant(res.toTypedArray())
                    else { pendingPerm = request; requestPermissions(need.toTypedArray(), REQ_CAM) }
                }
            }
            override fun onShowFileChooser(webView: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null); fileCb = callback
                return try { startActivityForResult(params.createIntent().also { if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) it.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true) }, REQ_FILE); true } catch (e: Exception) { fileCb = null; false }
            }
        }
        web.webChromeClient = chrome
        home = HomeView(this, chrome, { openUrl(it) }) { homeEvent(it) }
        root.addView(home, HomeView.full())
        setContentView(PakerEdge.wrap(this, root))
        web.addJavascriptInterface(Bridge(), "PakerAndroid")
        web.addJavascriptInterface(PakerFolder.Js(this), "PakerFolderAndroid")
        web.addJavascriptInterface(files, "PakerFilesAndroid")
        Hub.listener = { ev -> runOnUiThread { if (ready) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent(" + JSONObject.quote(ev.toString()) + ")", null) } }
        web.loadUrl("https://$HOST/assets/index.html")
        if (again) again = false else handleIntent(intent)
        // zmiana sieci (Wi-Fi w domu, internet komórkowy poza domem): Home Assistant łączy się od nowa od razu
        netWatch = object : ConnectivityManager.NetworkCallback() {
            private var last: Network? = null
            override fun onAvailable(network: Network) { val was = last; last = network; if (was != null && was != network) runOnUiThread { homeEvent("net") } }
        }
        try { getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(netWatch!!) } catch (_: Exception) { netWatch = null }
    }

    private fun homeEvent(e: String) { if (ready && !isDestroyed) web.evaluateJavascript("window.onPakerHome&&onPakerHome('$e')", null) }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (video != null) { video?.let { (it.parent as? ViewGroup)?.removeView(it) }; video = null; videoEnd?.onCustomViewHidden(); videoEnd = null }
        else if (home.shown) home.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }
    private var gone = false
    /** Okno od nowa: od razu, gdy je widać, a w tle dopiero po powrocie. Usługa działa przez cały czas. */
    private fun revive() {
        if (!gone || isFinishing || isDestroyed) return
        gone = false; val now = android.os.SystemClock.elapsedRealtime(); val often = now - goneAt < 10_000; goneAt = now
        if (often) finish() else { again = true; recreate() } // pada raz za razem: nie kręcimy się w kółko
    }
    private var shown = false
    override fun onStart() { super.onStart(); shown = true; if (gone) window.decorView.post { revive() } }
    override fun onStop() { super.onStop(); shown = false; homeEvent("pause") }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); handleIntent(intent) }
    private fun handleIntent(i: Intent?) {
        if (i != null && files.take(i)) { if (ready) web.evaluateJavascript("window.PakerShared&&PakerShared()", null); return }
        if (i?.action == HOME) i.getStringExtra("id")?.let { if (Regex("[1-9][0-9]{8}").matches(it)) { if (ready) openHome(it) else pendingHome = it } }
        val u = i?.data?.toString() ?: return
        if (ready) deliverLink(u) else pendingLink = u
    }
    private var pendingHome: String? = null
    private fun openHome(id: String) = web.evaluateJavascript("window.PakerOpenHome&&PakerOpenHome('$id')", null)
    private fun deliverLink(u: String) = web.evaluateJavascript("window.PakerOpenLink&&PakerOpenLink(" + JSONObject.quote(u) + ")", null)

    override fun onResume() {
        super.onResume()
        HostService.clearRequest(this)
        if (ready) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent('{\"e\":\"perm\"}')", null)
        Hub.core?.resend()
        homeEvent("resume")
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (requestCode == REQ_CAM) {
            val r = pendingPerm; pendingPerm = null
            if (r != null) {
                val granted = r.resources.filter {
                    (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) ||
                    (it == PermissionRequest.RESOURCE_AUDIO_CAPTURE && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                }
                if (granted.isNotEmpty()) r.grant(granted.toTypedArray()) else { r.deny(); toast(tr(R.string.no_camera)) }
            }
        }
        if (requestCode == REQ_MIC) { val a = pendingMic; pendingMic = null; a?.invoke(ok) }
        if (requestCode == REQ_NOTIF) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent('{\"e\":\"perm\"}')", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE) { val c = data?.clipData; fileCb?.onReceiveValue(if (resultCode == RESULT_OK && c != null && c.itemCount > 0) Array(c.itemCount) { c.getItemAt(it).uri } else WebChromeClient.FileChooserParams.parseResult(resultCode, data)); fileCb = null }
        if (requestCode == REQ_PROJ) {
            val p = pendingDecide; pendingDecide = null
            if (p == null) return
            if (resultCode == RESULT_OK && data != null) { HostService.projection(this, data); Hub.core?.decide(p.first, p.second) }
            else { Hub.core?.decide(p.first, 0); toast(tr(R.string.no_projection)) }
        }
    }

    override fun onDestroy() {
        Hub.listener = null
        netWatch?.let { try { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it) } catch (_: Exception) {} }
        local.stop(); home.hide(); files.stop()
        web.removeJavascriptInterface("PakerAndroid")
        web.destroy()
        super.onDestroy()
    }

    private fun tr(id: Int): String = (texts ?: this).getString(id)
    private fun toast(msg: String) = runOnUiThread { Toast.makeText(this, msg, Toast.LENGTH_LONG).show() }
    private fun openUrl(url: String) {
        if (!OK_SCHEME.containsMatchIn(url)) return
        runOnUiThread { try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { /* brak przeglądarki */ } }
    }
    private fun accessibilityOn(): Boolean {
        if (InputService.instance != null) return true
        val list = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return list.split(':').any { ComponentName.unflattenFromString(it)?.packageName == packageName }
    }

    /** Most JS → Android (window.PakerAndroid). */
    inner class Bridge {
        /** „Aktualizuj” przy nowej wersji: Menedżer aplikacji Paker instaluje sam; bez niego program otwiera plik z wydania. */
        @JavascriptInterface fun openManager(): Boolean {
            val p = "io.github.jkusa87art.pakermenedzer"; val i = packageManager.getLaunchIntentForPackage(p) ?: packageManager.getLeanbackLaunchIntentForPackage(p) ?: return false
            runOnUiThread { try { startActivity(i) } catch (e: android.content.ActivityNotFoundException) { } }; return true
        }
        @JavascriptInterface fun hostStart(conf: String) { HostService.start(this@MainActivity, conf) }
        @JavascriptInterface fun hostStop() { HostService.stop(this@MainActivity) }
        @JavascriptInterface fun hostConfig(conf: String) { Hub.core?.config(JSONObject(conf)) }
        @JavascriptInterface fun hostDecide(sid: String, level: Int) {
            val core = Hub.core ?: return
            if (level <= 0 || core.hasProjection) { core.decide(sid, level); return }
            runOnUiThread {
                pendingDecide = sid to level
                val mpm = getSystemService(MediaProjectionManager::class.java)
                val i = if (Build.VERSION.SDK_INT >= 34) mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()) else mpm.createScreenCaptureIntent()
                try { startActivityForResult(i, REQ_PROJ) } catch (e: Exception) { pendingDecide = null; core.decide(sid, 0) }
            }
        }
        @JavascriptInterface fun hostCall(sid: String, video: Boolean) { withMic { ok -> if (ok) Hub.core?.callStart(sid) else Hub.listener?.invoke(JSONObject().put("e", "call").put("sid", sid).put("state", JSONObject.NULL)) } }
        @JavascriptInterface fun hostCallAnswer(sid: String, ok: Boolean) { if (!ok) Hub.core?.callAnswer(sid, false) else withMic { g -> Hub.core?.callAnswer(sid, g) } }
        @JavascriptInterface fun hostCallEnd(sid: String) { Hub.core?.callEnd(sid) }
        @JavascriptInterface fun hostGuardAllow() { Hub.core?.allowGuard() }
        @JavascriptInterface fun hostSetLevel(sid: String, level: Int) { Hub.core?.setLevel(sid, level) }
        @JavascriptInterface fun hostLan(sid: String, ok: Boolean) { Hub.core?.lan(sid, ok) }
        @JavascriptInterface fun hostDisconnect(sid: String) { Hub.core?.disconnect(sid) }
        @JavascriptInterface fun hostChat(sid: String, s: String) { Hub.core?.chat(sid, s) }
        @JavascriptInterface fun hostSendFile(sid: String, name: String, b64: String) { Hub.core?.sendFile(sid, name, b64) }
        @JavascriptInterface fun permState(): String {
            val notif = if (Build.VERSION.SDK_INT >= 33) checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED else true
            return JSONObject().put("access", accessibilityOn()).put("notif", notif).toString()
        }
        @JavascriptInterface fun openAccessibility() { runOnUiThread { try { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) } catch (_: Exception) {} } }
        @JavascriptInterface fun askNotifications() { if (Build.VERSION.SDK_INT >= 33) runOnUiThread { requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF) } }
        @JavascriptInterface fun isTv(): Boolean = (getSystemService(Context.UI_MODE_SERVICE) as UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        @JavascriptInterface fun deviceName(): String = (try { Settings.Global.getString(contentResolver, "device_name") } catch (_: Exception) { null }) ?: Build.MODEL
        @JavascriptInterface fun version(): String = try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (_: Exception) { "" }
        @JavascriptInterface fun copy(text: String) { runOnUiThread { (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Paker Remote", text)) } }
        @JavascriptInterface fun saveFile(name: String, b64: String): String = HostCore.saveDownload(this@MainActivity, name, Base64.decode(b64, Base64.DEFAULT)) ?: ""
        /** Zapytania do Google (logowanie, ukryty folder programu na Dysku); odpowiedź trafia do window.onPakerHttp. */
        @JavascriptInterface fun http(id: String, method: String, url: String, headers: String, body: String?) {
            val key = JSONObject.quote(id)
            fun done(code: Int, text: String) = runOnUiThread { if (!isDestroyed) web.evaluateJavascript("window.onPakerHttp&&onPakerHttp($key,$code," + JSONObject.quote(text) + ")", null) }
            if (!GoogleBox.allowed(url)) { done(0, ""); return }
            GoogleBox.call(method, url, headers, body) { c, t -> done(c, t) }
        }
        @JavascriptInterface fun secret(op: String, v: String): String = GoogleBox.secret(op, v)
        /* ---- Home Assistant i panele urządzeń z drugiej sieci ---- */
        @JavascriptInterface fun lanListen(owner: String, host: String, port: Int): Int = local.listen(owner, host, port)
        @JavascriptInterface fun lanDeliver(key: String, b64: String) = local.deliver(key, Base64.decode(b64, Base64.DEFAULT))
        @JavascriptInterface fun lanAck(key: String, n: Int) = local.ack(key, n)
        @JavascriptInterface fun lanFinish(key: String) = local.finish(key)
        @JavascriptInterface fun lanStop() = local.stop()
        @JavascriptInterface fun homeOpen(o: String) { runOnUiThread { if (!isDestroyed) home.open(JSONObject(o)) } }
        @JavascriptInterface fun homeSay(text: String) { runOnUiThread { home.say(text) } }
        @JavascriptInterface fun homeBack() { runOnUiThread { home.back() } }
        @JavascriptInterface fun homeClose() { runOnUiThread { home.hide() } }
        @JavascriptInterface fun canPin(): Boolean = Build.VERSION.SDK_INT >= 26 && getSystemService(ShortcutManager::class.java)?.isRequestPinShortcutSupported == true
        /** Osobna ikona na ekranie telefonu, która od razu otwiera Home Assistanta. */
        @JavascriptInterface fun homePin(id: String, name: String) {
            if (Build.VERSION.SDK_INT < 26 || !Regex("[1-9][0-9]{8}").matches(id)) return
            runOnUiThread {
                val i = Intent(HOME).setClass(this@MainActivity, MainActivity::class.java).putExtra("id", id)
                val s = ShortcutInfo.Builder(this@MainActivity, "home-$id").setShortLabel(name.take(30).ifBlank { "Home Assistant" })
                    .setIcon(Icon.createWithResource(this@MainActivity, R.drawable.ic_home_pin)).setIntent(i).build()
                try { getSystemService(ShortcutManager::class.java).requestPinShortcut(s, null) } catch (_: Exception) {}
            }
        }
        @JavascriptInterface fun homeAsk(id: String, name: String, text: String, yes: String, no: String) {
            runOnUiThread { if (!isFinishing) AlertDialog.Builder(this@MainActivity).setMessage(text).setPositiveButton(yes) { _, _ -> homePin(id, name) }.setNegativeButton(no, null).show() }
        }
        @JavascriptInterface fun openUrl(url: String) = this@MainActivity.openUrl(url)
        @JavascriptInterface fun attention() { runOnUiThread { if (!hasWindowFocus()) startActivity(Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } }
        @JavascriptInterface fun setLang(code: String) {
            getSharedPreferences("remote", Context.MODE_PRIVATE).edit().putString("lang", code).apply()
            val cfg = Configuration(resources.configuration); cfg.setLocale(Locale.forLanguageTag(code)); texts = createConfigurationContext(cfg)
            HostService.refresh(this@MainActivity)
        }
    }
}
