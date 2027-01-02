package io.github.jkusa87art.remote

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * Okno z Home Assistantem albo panelem urządzenia z drugiej sieci. Osobny WebView: ta strona nie ma dostępu do żadnych funkcji programu.
 * Adresy inne niż otwarta usługa idą do zwykłej przeglądarki.
 */
@SuppressLint("SetJavaScriptEnabled")
class HomeView(private val a: Activity, private val chrome: WebChromeClient, private val outside: (String) -> Unit, private val event: (String) -> Unit) : LinearLayout(a) {
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private val bar = LinearLayout(a)
    private val title = TextView(a)
    private val state = TextView(a)
    private val again = button(R.drawable.ic_refresh) { state.text = ""; event("retry"); web?.let { if (failed) load() else it.reload() } }
    private val close = button(R.drawable.ic_close) { event("close") }
    private var web: WebView? = null
    private var url = ""
    private var failed = false

    init {
        orientation = VERTICAL; visibility = View.GONE; isClickable = true
        bar.gravity = Gravity.CENTER_VERTICAL; bar.setPadding(dp(12), 0, dp(4), 0)
        title.textSize = 16f; title.setTypeface(title.typeface, 1); title.maxLines = 1; title.ellipsize = TextUtils.TruncateAt.END
        state.textSize = 13f; state.maxLines = 1; state.ellipsize = TextUtils.TruncateAt.END; state.setPadding(dp(10), 0, dp(6), 0)
        bar.addView(title, LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        bar.addView(state, LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(again); bar.addView(close)
        addView(bar, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44)))
    }

    private fun button(icon: Int, f: () -> Unit) = ImageView(a).apply {
        setImageResource(icon); scaleType = ImageView.ScaleType.CENTER; isFocusable = true
        layoutParams = LayoutParams(dp(44), dp(44)); setOnClickListener { f() }
        val t = android.util.TypedValue(); a.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, t, true); setBackgroundResource(t.resourceId)
    }

    val shown get() = visibility == View.VISIBLE

    /** o: url, title, close, reload, bg, panel, text, muted, line (kolory #rrggbb z trybu programu) */
    fun open(o: JSONObject) {
        fun c(k: String, d: String) = try { Color.parseColor(o.optString(k, d)) } catch (_: Exception) { Color.parseColor(d) }
        title.text = o.optString("title"); state.text = ""
        close.contentDescription = o.optString("close"); again.contentDescription = o.optString("reload")
        bar.background = GradientDrawable().apply { setColor(c("panel", "#141b2a")) }; setBackgroundColor(c("bg", "#0b101b"))
        title.setTextColor(c("text", "#f3f6fb")); state.setTextColor(c("muted", "#b3bfd3")); again.setColorFilter(c("text", "#f3f6fb")); close.setColorFilter(c("text", "#f3f6fb"))
        val u = o.optString("url")
        if (!LOCAL.matches(u)) return
        visibility = View.VISIBLE
        if (web == null || url != u) { url = u; fresh(c("bg", "#0b101b")); load() } else if (failed) load()
        web?.requestFocus()
    }

    fun say(text: String) { state.text = text }
    /** Połączenie wróciło: jeśli strona się nie wczytała, wczytaj ją teraz. */
    fun back() { state.text = ""; if (failed) load() }
    private fun load() { failed = false; web?.loadUrl(url) }

    private fun fresh(bg: Int) {
        drop()
        val w = WebView(a); web = w
        w.setBackgroundColor(bg)
        w.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false; allowContentAccess = false; useWideViewPort = true; loadWithOverviewMode = true; builtInZoomControls = true; displayZoomControls = false
        }
        w.webChromeClient = chrome
        w.webViewClient = object : WebViewClient() {
            // brak pamięci: okno programu i tak wczytuje się od nowa (MainActivity)
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean { removeView(view); return true }
            private fun mine(u: Uri) = u.scheme == "http" && u.host == "127.0.0.1" && u.port == Uri.parse(url).port
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (mine(request.url)) return false
                if (request.isForMainFrame) outside(request.url.toString())
                return request.isForMainFrame
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) { failed = true; view.loadData("", "text/html", "utf-8"); event("failed") }
            }
        }
        addView(w, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    }

    /** Wstecz: najpierw w otwartej stronie, potem program schodzi w tło, a połączenie zostaje. */
    fun goBack() { val w = web; if (w != null && w.canGoBack() && !failed) w.goBack() else a.moveTaskToBack(true) }
    fun hide() { visibility = View.GONE; drop() }
    private fun drop() { web?.let { removeView(it); it.stopLoading(); it.destroy() }; web = null; failed = false }

    companion object {
        private val LOCAL = Regex("^http://127\\.0\\.0\\.1:\\d{4,5}/$")
        fun full(): FrameLayout.LayoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
    }
}
