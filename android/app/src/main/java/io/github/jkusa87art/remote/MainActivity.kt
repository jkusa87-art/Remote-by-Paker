package io.github.jkusa87art.remote

import android.Manifest
import android.app.Activity
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.util.Locale

/** Pomoc Zdalna by Paker — okno programu. Interfejs to wspólny kod z folderu shared/ (WebView). */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var texts: Context? = null
    private var pendingPerm: PermissionRequest? = null
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var pendingDecide: Pair<String, Int>? = null
    private var ready = false
    private var pendingLink: String? = null

    private companion object {
        const val REQ_CAM = 11
        const val REQ_FILE = 12
        const val REQ_PROJ = 13
        const val REQ_NOTIF = 14
        const val HOST = "appassets.androidplatform.net"
        val OK_SCHEME = Regex("^(https?|mailto):", RegexOption.IGNORE_CASE)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#0F1420")
        window.navigationBarColor = Color.parseColor("#0F1420")
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0F1420"))
        setContentView(web)

        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                openUrl(request.url.toString()); return true
            }
            override fun onPageFinished(view: WebView?, url: String?) { ready = true; pendingLink?.let { deliverLink(it) }; pendingLink = null }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                        else { pendingPerm = request; requestPermissions(arrayOf(Manifest.permission.CAMERA), REQ_CAM) }
                    } else request.deny()
                }
            }
            override fun onShowFileChooser(webView: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null); fileCb = callback
                return try { startActivityForResult(params.createIntent(), REQ_FILE); true } catch (e: Exception) { fileCb = null; false }
            }
        }
        web.addJavascriptInterface(Bridge(), "PakerAndroid")
        Hub.listener = { ev -> runOnUiThread { if (ready) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent(" + JSONObject.quote(ev.toString()) + ")", null) } }
        web.loadUrl("https://$HOST/assets/index.html")
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); handleIntent(intent) }
    private fun handleIntent(i: Intent?) {
        val u = i?.data?.toString() ?: return
        if (ready) deliverLink(u) else pendingLink = u
    }
    private fun deliverLink(u: String) = web.evaluateJavascript("window.PakerOpenLink&&PakerOpenLink(" + JSONObject.quote(u) + ")", null)

    override fun onResume() {
        super.onResume()
        HostService.clearRequest(this)
        if (ready) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent('{\"e\":\"perm\"}')", null)
        Hub.core?.resend()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (requestCode == REQ_CAM) {
            val r = pendingPerm; pendingPerm = null
            if (r != null) { if (ok) r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else { r.deny(); toast(tr(R.string.no_camera)) } }
        }
        if (requestCode == REQ_NOTIF) web.evaluateJavascript("window.PakerHostEvent&&PakerHostEvent('{\"e\":\"perm\"}')", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE) { fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data)); fileCb = null }
        if (requestCode == REQ_PROJ) {
            val p = pendingDecide; pendingDecide = null
            if (p == null) return
            if (resultCode == RESULT_OK && data != null) { HostService.projection(this, data); Hub.core?.decide(p.first, p.second) }
            else { Hub.core?.decide(p.first, 0); toast(tr(R.string.no_projection)) }
        }
    }

    override fun onDestroy() {
        Hub.listener = null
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
        @JavascriptInterface fun hostSetLevel(sid: String, level: Int) { Hub.core?.setLevel(sid, level) }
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
        @JavascriptInterface fun openUrl(url: String) = this@MainActivity.openUrl(url)
        @JavascriptInterface fun attention() { runOnUiThread { if (!hasWindowFocus()) startActivity(Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } }
        @JavascriptInterface fun setLang(code: String) {
            getSharedPreferences("remote", Context.MODE_PRIVATE).edit().putString("lang", code).apply()
            val cfg = Configuration(resources.configuration); cfg.setLocale(Locale.forLanguageTag(code)); texts = createConfigurationContext(cfg)
            HostService.refresh(this@MainActivity)
        }
    }
}
