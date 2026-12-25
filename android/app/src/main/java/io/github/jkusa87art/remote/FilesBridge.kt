package io.github.jkusa87art.remote

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.provider.OpenableColumns
import android.util.Base64
import android.view.WindowManager
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** Wysyłanie plików między sparowanymi urządzeniami: pliki z „Udostępnij”, zapis odbieranych i powiadomienia (window.PakerFilesAndroid). */
class FilesBridge(private val a: MainActivity) {

    private class Shared(val uri: Uri?, val data: ByteArray?, val name: String, val size: Long) { var input: InputStream? = null }
    private val shared = ConcurrentHashMap<Int, Shared>()
    private val fresh = java.util.Collections.synchronizedList(ArrayList<Int>())
    private val seq = AtomicInteger()

    /** Pliki przekazane przez systemowe „Udostępnij”. Zwraca true, gdy coś przyszło. */
    fun take(i: Intent): Boolean {
        if (i.action != Intent.ACTION_SEND && i.action != Intent.ACTION_SEND_MULTIPLE) return false
        @Suppress("DEPRECATION")
        val uris = (if (i.action == Intent.ACTION_SEND) listOfNotNull(i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)) else i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty())
            .filter { it.scheme == "content" && it.authority?.startsWith(a.packageName) != true }.take(500)
        for (u in uris) describe(u)?.let { add(it) }
        val text = i.getStringExtra(Intent.EXTRA_TEXT)
        if (uris.isEmpty() && !text.isNullOrBlank()) { val b = text.toByteArray(); add(Shared(null, b, "tekst.txt", b.size.toLong())) }
        i.action = null // obrót ekranu nie doda tych samych plików jeszcze raz
        return fresh.isNotEmpty()
    }
    private fun add(s: Shared) { val k = seq.incrementAndGet(); shared[k] = s; fresh.add(k) }
    private fun describe(u: Uri): Shared? = try {
        var name: String? = null; var size = -1L
        a.contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) { if (!c.isNull(0)) name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1) }
        }
        // rozmiar z bazy bywa nieaktualny, a wysyłanie sprawdza go co do bajta
        a.contentResolver.openAssetFileDescriptor(u, "r")?.use { if (it.length >= 0) size = it.length else if (it.declaredLength < 0) size = -1 }
        Shared(u, null, name ?: u.lastPathSegment ?: "plik", size)
    } catch (_: Exception) { null }

    @JavascriptInterface fun shared(): String {
        val out = JSONArray(); val l = synchronized(fresh) { ArrayList(fresh).also { fresh.clear() } }
        for (k in l) shared[k]?.let { out.put(JSONObject().put("i", k).put("name", it.name).put("size", it.size)) }
        return out.toString()
    }
    @JavascriptInterface fun sharedOpen(k: Int): Boolean {
        val s = shared[k] ?: return false
        return try { s.input?.close(); s.input = if (s.data != null) s.data.inputStream() else a.contentResolver.openInputStream(s.uri!!); s.input != null } catch (_: Exception) { false }
    }
    @JavascriptInterface fun sharedRead(k: Int, len: Int): String {
        val input = shared[k]?.input ?: throw IllegalStateException("brak pliku")
        val b = ByteArray(len.coerceIn(1, 4 shl 20)); var n = 0
        while (n < b.size) { val r = input.read(b, n, b.size - n); if (r < 0) break; n += r }
        return Base64.encodeToString(b, 0, n, Base64.NO_WRAP)
    }
    @JavascriptInterface fun sharedClose(k: Int) { shared.remove(k)?.let { try { it.input?.close() } catch (_: Exception) {} } }

    // ---- odbieranie: osobny wątek pisze prosto do folderu zapisu ----
    private class Incoming(val name: String) {
        val q = ArrayBlockingQueue<ByteArray>(8)
        @Volatile var failed = false; @Volatile var cancel = false; @Volatile var uri: Uri? = null; @Volatile var saved = false
        lateinit var worker: Thread
        fun pump(o: OutputStream) { while (true) { val b = q.poll(500, TimeUnit.MILLISECONDS); if (cancel) throw java.io.IOException("anulowano"); if (b == null) continue; if (b.isEmpty()) return; o.write(b) } }
    }
    private val incoming = ConcurrentHashMap<Int, Incoming>()
    @Volatile private var last: Triple<String, Uri, String>? = null

    private fun mime(n: String) = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
    @JavascriptInterface fun inOpen(name: String, size: Double): Int {
        val free = try { Environment.getDataDirectory().usableSpace } catch (_: Exception) { Long.MAX_VALUE }
        if (size > 0 && PakerFolder.chosen(a) == null && free < size + (64 shl 20)) return 0
        val safe = name.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]+"), "_").trim().ifEmpty { "plik" }.take(180)
        val x = Incoming(safe); val k = seq.incrementAndGet(); incoming[k] = x
        x.worker = thread(name = "odbior-$k") {
            try {
                var began = false
                val u = PakerFolder.save(a.applicationContext, safe, mime(safe)) { if (began) throw java.io.IOException("drugi raz"); began = true; x.pump(it) }
                if (u != null) { x.uri = u; x.saved = true }
                else if (!began && Build.VERSION.SDK_INT < 29) {
                    val dir = File(a.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Paker Remote"); dir.mkdirs()
                    var f = File(dir, safe); var n = 1; while (f.exists()) f = File(dir, "${n++}-$safe")
                    try { f.outputStream().use { x.pump(it) }; x.saved = true } catch (e: Exception) { f.delete(); throw e }
                }
            } catch (_: Exception) {}
            if (!x.saved) x.failed = true
        }
        return k
    }
    @JavascriptInterface fun inWrite(k: Int, b64: String): Boolean {
        val x = incoming[k] ?: return false; val b = Base64.decode(b64, Base64.DEFAULT)
        if (b.isEmpty()) return true
        while (!x.failed) if (x.q.offer(b, 500, TimeUnit.MILLISECONDS)) return true
        return false
    }
    @JavascriptInterface fun inEnd(k: Int, ok: Boolean): String {
        val x = incoming.remove(k) ?: return ""
        if (!ok) { x.cancel = true; x.q.clear(); x.worker.join(3000); return "" }
        while (!x.failed && !x.q.offer(ByteArray(0), 500, TimeUnit.MILLISECONDS)) { /* czeka na zapis */ }
        x.worker.join(60000)
        if (!x.saved) return ""
        x.uri?.let { last = Triple(x.name, it, mime(x.name)) }
        return PakerFolder.label(a) + "/" + x.name
    }
    fun stop() { for (x in incoming.values) x.cancel = true; for (s in shared.values) try { s.input?.close() } catch (_: Exception) {}; a.stopService(Intent(a, FilesService::class.java)) }

    /** Trwające przesyłanie: ekran nie gaśnie, a usługa z powiadomieniem chroni program przed uśpieniem. Pusty tekst = koniec. */
    @Volatile private var shown = ""
    @JavascriptInterface fun busy(text: String, percent: Int) {
        val now = if (text.isEmpty()) "" else "$text|$percent"; if (now == shown) return; val was = shown; shown = now
        if (text.isEmpty() || was.isEmpty()) a.runOnUiThread { if (text.isEmpty()) a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
        try {
            if (text.isEmpty()) { a.stopService(Intent(a, FilesService::class.java)); return }
            val i = Intent(a, FilesService::class.java).putExtra("t", text).putExtra("p", percent)
            if (was.isEmpty()) { if (Build.VERSION.SDK_INT >= 26) a.startForegroundService(i) else a.startService(i) } else FilesService.update(a, text, percent)
        } catch (_: Exception) { /* program w tle: przesyła dalej bez usługi */ }
    }
    @JavascriptInterface fun note(title: String, name: String) {
        val nm = a.getSystemService(NotificationManager::class.java); FilesService.channel(a, "files-in", title.substringBefore(':'), NotificationManager.IMPORTANCE_DEFAULT)
        val f = last; val open = if (f != null && f.second.scheme == "content") Intent(Intent.ACTION_VIEW).setDataAndType(f.second, f.third).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            else Intent(a, MainActivity::class.java)
        val pi = PendingIntent.getActivity(a, seq.incrementAndGet(), open, PendingIntent.FLAG_IMMUTABLE)
        val b = FilesService.builder(a, "files-in").setSmallIcon(android.R.drawable.stat_sys_download_done).setContentTitle(title).setContentText(name).setAutoCancel(true).setContentIntent(pi)
        try { nm.notify(7000 + seq.get() % 50, b.build()) } catch (_: Exception) {}
    }
}

/** Powiadomienie z postępem na czas przesyłania. */
class FilesService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        val n = notification(this, i?.getStringExtra("t") ?: "", i?.getIntExtra("p", -1) ?: -1)
        try { if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(ID, n) } catch (_: Exception) { stopSelf() }
        return START_NOT_STICKY
    }
    /** Android 15: system ogranicza łączny czas takiej usługi; kończymy ją sami, żeby nie zamknął programu. */
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
    companion object {
        private const val ID = 7100
        fun channel(c: Context, id: String, name: String, importance: Int) { if (Build.VERSION.SDK_INT >= 26) c.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(id, name.trim().trimEnd('…').ifEmpty { "Paker" }, importance)) }
        @Suppress("DEPRECATION")
        fun builder(c: Context, ch: String): android.app.Notification.Builder = if (Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(c, ch) else android.app.Notification.Builder(c)
        private fun notification(c: Context, text: String, p: Int): android.app.Notification {
            channel(c, "files", c.getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW)
            return builder(c, "files").setSmallIcon(android.R.drawable.stat_sys_upload).setContentTitle(text).setOngoing(true).setOnlyAlertOnce(true)
                .setProgress(100, p.coerceIn(0, 100), p < 0).setContentIntent(PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)).build()
        }
        fun update(c: Context, text: String, p: Int) { try { c.getSystemService(NotificationManager::class.java).notify(ID, notification(c, text, p)) } catch (_: Exception) {} }
    }
}
