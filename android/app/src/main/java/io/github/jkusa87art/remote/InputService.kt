package io.github.jkusa87art.remote

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject

/**
 * Usługa ułatwień dostępu: zamienia polecenia osoby pomagającej na dotknięcia, przeciągnięcia,
 * przewijanie, wpisywanie tekstu i przyciski systemowe (Wstecz, Ekran główny…).
 * Działa tylko w czasie sesji zaakceptowanej przez użytkownika z poziomem „Sterowanie” lub wyższym.
 */
class InputService : AccessibilityService() {
    companion object {
        @Volatile var instance: InputService? = null
        fun handle(m: JSONObject, capW: Int, capH: Int) { instance?.let { s -> s.mainHandler.post { s.onInput(m) } } }
    }

    private val mainHandler by lazy { android.os.Handler(mainLooper) }
    private var px = 0f
    private var py = 0f
    private var downAt = 0L
    private var downBtn = ""
    private val path = ArrayList<FloatArray>()

    override fun onServiceConnected() { instance = this }
    override fun onDestroy() { if (instance === this) instance = null; super.onDestroy() }
    override fun onUnbind(intent: android.content.Intent?): Boolean { if (instance === this) instance = null; return super.onUnbind(intent) }
    /* ---------- ochrona przed oszustwami: aplikacje i strony finansowe na wierzchu ---------- */
    private var lastCheck = 0L
    private var sitesSrc: List<String>? = null
    private var sitesRe: List<Pair<String, Regex?>> = emptyList()
    private val urlIds = listOf("com.android.chrome:id/url_bar", "com.chrome.beta:id/url_bar", "com.microsoft.emmx:id/url_bar", "com.brave.browser:id/url_bar",
        "com.opera.browser:id/url_field", "org.mozilla.firefox:id/mozac_browser_toolbar_url_view", "org.mozilla.firefox:id/url_bar_title",
        "com.sec.android.app.sbrowser:id/location_bar_edit_text", "com.vivaldi.browser:id/url_bar", "com.duckduckgo.mobile.android:id/omnibarTextInput")

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        val core = Hub.core ?: return
        if (!core.hasSessions()) return
        val now = SystemClock.uptimeMillis()
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED && now - lastCheck < 1000) return
        lastCheck = now
        try { check(core) } catch (_: Exception) {}
    }

    private fun fold(s: String) = java.text.Normalizer.normalize(s.lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").replace('ł', 'l')

    private fun match(text: String, sites: List<String>): String {
        if (sites !== sitesSrc) {
            sitesSrc = sites
            sitesRe = sites.map { w -> w to (if (w.length <= 4) Regex("(^|[^\\p{L}\\p{N}])" + Regex.escape(w) + "($|[^\\p{L}\\p{N}])") else null) }
        }
        val t = fold(text)
        for ((w, re) in sitesRe) if (if (re != null) re.containsMatchIn(t) else t.contains(w)) return w
        return ""
    }

    private fun check(core: HostCore) {
        val root = rootInActiveWindow
        val pkg = root?.packageName?.toString() ?: ""
        if (pkg == packageName || pkg == "com.android.systemui") return
        var hit = core.guardApps().firstOrNull { it.isNotEmpty() && pkg.startsWith(it) } ?: ""
        if (hit.isEmpty() && root != null) {
            val sb = StringBuilder()
            for (id in urlIds) root.findAccessibilityNodeInfosByViewId(id)?.forEach { n -> n.text?.let { sb.append(it).append(' ') } }
            try { for (w in windows) w.title?.let { sb.append(it).append(' ') } } catch (_: Exception) {}
            hit = match(sb.toString(), core.guardSites())
        }
        core.guard(hit)
    }
    override fun onInterrupt() {}

    private fun size(): Pair<Int, Int> {
        val wm = getSystemService(WINDOW_SERVICE) as WindowManager
        return if (Build.VERSION.SDK_INT >= 30) wm.maximumWindowMetrics.bounds.let { it.width() to it.height() }
        else DisplayMetrics().also { @Suppress("DEPRECATION") wm.defaultDisplay.getRealMetrics(it) }.let { it.widthPixels to it.heightPixels }
    }

    private fun pos(m: JSONObject) {
        if (!m.has("x")) return
        val (w, h) = size()
        px = (m.optDouble("x", 0.5).coerceIn(0.0, 1.0) * (w - 1)).toFloat()
        py = (m.optDouble("y", 0.5).coerceIn(0.0, 1.0) * (h - 1)).toFloat()
    }

    private fun gesture(points: List<FloatArray>, duration: Long) {
        if (points.isEmpty()) return
        val p = Path(); p.moveTo(points[0][0], points[0][1])
        if (points.size == 1) p.lineTo(points[0][0], points[0][1]) else for (i in 1 until points.size) p.lineTo(points[i][0], points[i][1])
        val d = duration.coerceIn(1L, 59_000L)
        try { dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(p, 0, d)).build(), null, null) } catch (_: Exception) {}
    }

    fun onInput(m: JSONObject) {
        when (m.optString("e")) {
            "mm" -> { pos(m); if (downAt > 0 && path.size < 400) { val l = path.last(); if (Math.hypot((px - l[0]).toDouble(), (py - l[1]).toDouble()) > 6) path.add(floatArrayOf(px, py)) } }
            "md" -> { pos(m); downAt = SystemClock.uptimeMillis(); downBtn = m.optString("b", "left"); path.clear(); path.add(floatArrayOf(px, py)) }
            "mu" -> {
                pos(m)
                if (downAt == 0L) return
                val dt = SystemClock.uptimeMillis() - downAt
                downAt = 0
                if (downBtn == "right") { gesture(listOf(path[0]), 650); return }
                if (downBtn == "middle") { performGlobalAction(GLOBAL_ACTION_BACK); return }
                val l = path.last(); if (l[0] != px || l[1] != py) path.add(floatArrayOf(px, py))
                if (path.size == 1) gesture(path, if (dt > 550) dt else 40) else gesture(path.toList(), dt.coerceIn(80L, 5000L))
            }
            "wh" -> {
                val (_, h) = size()
                val dy = m.optDouble("dy", 0.0).toFloat().coerceIn(-1200f, 1200f) * 0.9f
                if (dy == 0f) return
                val y0 = py.coerceIn(h * 0.15f, h * 0.85f)
                val y1 = (y0 - dy).coerceIn(5f, h - 5f)
                gesture(listOf(floatArrayOf(px, y0), floatArrayOf(px, y1)), 180)
            }
            "nav" -> nav(m.optString("a"))
            "txt" -> type(m.optString("s"))
            "combo" -> { val k = m.optJSONArray("keys"); if (k != null && k.length() == 1) key(k.optString(0), "") }
            "kd" -> key(m.optString("code"), m.optString("key"))
        }
    }

    private fun nav(a: String) {
        val act = when (a) {
            "back" -> GLOBAL_ACTION_BACK; "home" -> GLOBAL_ACTION_HOME; "recents" -> GLOBAL_ACTION_RECENTS
            "notifications" -> GLOBAL_ACTION_NOTIFICATIONS; "quick" -> GLOBAL_ACTION_QUICK_SETTINGS; "power" -> GLOBAL_ACTION_POWER_DIALOG
            "lock" -> if (Build.VERSION.SDK_INT >= 28) GLOBAL_ACTION_LOCK_SCREEN else return
            else -> return
        }
        performGlobalAction(act)
    }

    private fun key(code: String, ch: String) {
        when (code) {
            "Backspace" -> edit { t -> if (t.isEmpty()) t else t.substring(0, t.offsetByCodePoints(t.length, -1)) }
            "Enter", "NumpadEnter" -> enter()
            "Escape" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "MetaLeft", "MetaRight", "Home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            else -> if (ch.isNotEmpty()) type(ch)
        }
    }

    private fun focused(): AccessibilityNodeInfo? = try { rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) } catch (_: Exception) { null }

    private fun edit(f: (String) -> String) {
        val n = focused() ?: return
        if (!n.isEditable) return
        val cur = if (Build.VERSION.SDK_INT >= 26 && n.isShowingHintText) "" else (n.text?.toString() ?: "")
        val nt = f(cur)
        val b = Bundle(); b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, nt)
        n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b)
        val sel = Bundle(); sel.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, nt.length); sel.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, nt.length)
        n.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, sel)
    }

    private fun type(s: String) {
        if (s.isEmpty()) return
        val parts = s.split("\n")
        parts.forEachIndexed { i, p -> if (p.isNotEmpty()) edit { it + p }; if (i < parts.size - 1) enter() }
    }

    private fun enter() {
        val n = focused() ?: return
        if (Build.VERSION.SDK_INT >= 30) n.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
        else edit { it + "\n" }
    }
}
