package io.github.jkusa87art.remote

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Build
import android.os.IBinder
import org.json.JSONObject
import java.util.Locale

/** Hub łączy usługę z oknem: zdarzenia rdzenia trafiają do interfejsu, gdy jest otwarty. */
object Hub {
    var core: HostCore? = null
    @Volatile var listener: ((JSONObject) -> Unit)? = null
}

/**
 * Usługa pierwszoplanowa: utrzymuje gotowość na połączenia w tle i (po zgodzie) przechwytywanie ekranu.
 * Powiadomienie zawsze pokazuje, że urządzenie jest udostępniane, i pozwala natychmiast rozłączyć.
 */
class HostService : Service() {
    companion object {
        const val CH_HOST = "host"
        const val CH_REQ = "request"
        const val N_ID = 7
        const val N_REQ = 8
        @Volatile private var capturing = false
        @Volatile private var running = false
        @Volatile private var inCall = false
        fun callActive(ctx: Context, on: Boolean) { if (inCall != on) { inCall = on; if (running) ctx.startService(Intent(ctx, HostService::class.java).setAction("fg")) } }
        @Volatile private var names: List<String> = emptyList()

        fun start(ctx: Context, conf: String) = launch(ctx, Intent(ctx, HostService::class.java).setAction("start").putExtra("conf", conf))
        fun stop(ctx: Context) { Hub.core?.stop(); ctx.stopService(Intent(ctx, HostService::class.java)) }
        fun projection(ctx: Context, data: Intent) = launch(ctx, Intent(ctx, HostService::class.java).setAction("projection").putExtra("data", data))
        private fun launch(ctx: Context, i: Intent) { if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i) }

        fun texts(ctx: Context): Context {
            val l = ctx.getSharedPreferences("remote", Context.MODE_PRIVATE).getString("lang", null) ?: return ctx
            val c = Configuration(ctx.resources.configuration); c.setLocale(Locale.forLanguageTag(l)); return ctx.createConfigurationContext(c)
        }
        fun channels(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java); val t = texts(ctx)
            nm.createNotificationChannel(NotificationChannel(CH_HOST, t.getString(R.string.ch_host), NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel(CH_REQ, t.getString(R.string.ch_request), NotificationManager.IMPORTANCE_HIGH))
        }
        private fun openApp(ctx: Context) = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        fun build(ctx: Context): Notification {
            channels(ctx); val t = texts(ctx)
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CH_HOST) else @Suppress("DEPRECATION") Notification.Builder(ctx)
            val text = if (names.isNotEmpty()) t.getString(R.string.n_session, names.joinToString(", ")) else t.getString(R.string.n_listening)
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle(t.getString(R.string.app_name)).setContentText(text).setOngoing(true).setContentIntent(openApp(ctx))
            if (names.isNotEmpty()) {
                val stop = PendingIntent.getService(ctx, 1, Intent(ctx, HostService::class.java).setAction("disconnect"), PendingIntent.FLAG_IMMUTABLE)
                b.addAction(Notification.Action.Builder(null, t.getString(R.string.n_disconnect), stop).build())
            }
            return b.build()
        }
        fun refresh(ctx: Context) { if (!running) return; try { ctx.getSystemService(NotificationManager::class.java).notify(N_ID, build(ctx)) } catch (_: Exception) {} }

        fun request(ctx: Context, name: String) {
            /* okno programu na wierzch (gdy system pozwala), a zawsze powiadomienie z prośbą */
            try { ctx.startActivity(Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } catch (_: Exception) {}
            channels(ctx); val t = texts(ctx)
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CH_REQ) else @Suppress("DEPRECATION") Notification.Builder(ctx)
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle(t.getString(R.string.n_request)).setContentText(name.ifEmpty { "?" })
                .setAutoCancel(true).setContentIntent(openApp(ctx)).setFullScreenIntent(openApp(ctx), true).setCategory(Notification.CATEGORY_CALL)
            try { ctx.getSystemService(NotificationManager::class.java).notify(N_REQ, b.build()) } catch (_: Exception) {}
        }
        fun clearRequest(ctx: Context) { try { ctx.getSystemService(NotificationManager::class.java).cancel(N_REQ) } catch (_: Exception) {} }
        fun sessionsChanged(ctx: Context, n: List<String>) { names = n; if (n.isNotEmpty()) clearRequest(ctx); refresh(ctx) }
        fun captureStopped(ctx: Context) { if (capturing) { capturing = false; ctx.startService(Intent(ctx, HostService::class.java).setAction("fg")) } }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = true
        if (Hub.core == null) Hub.core = HostCore(applicationContext) { ev -> Hub.listener?.invoke(ev) }
    }

    private fun foreground() {
        val n = build(this)
        if (Build.VERSION.SDK_INT >= 34) {
            var type = if (capturing) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            if (inCall && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            try { startForeground(N_ID, n, type) } catch (e: Exception) { startForeground(N_ID, n, type and ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE.inv()) }
        } else if (Build.VERSION.SDK_INT >= 29) {
            var type = if (capturing) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0
            if (inCall && Build.VERSION.SDK_INT >= 30) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            try { startForeground(N_ID, n, type) } catch (e: Exception) { startForeground(N_ID, n, if (capturing) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0) }
        } else startForeground(N_ID, n)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val core = Hub.core!!
        when (intent?.action) {
            "start" -> { foreground(); core.start(JSONObject(intent.getStringExtra("conf") ?: "{}")) }
            "projection" -> {
                capturing = true; foreground()
                val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra("data", Intent::class.java) else @Suppress("DEPRECATION") intent.getParcelableExtra("data")
                if (data != null) core.setProjection(data)
            }
            "fg" -> foreground()
            "disconnect" -> { foreground(); core.disconnectAll() }
            else -> { foreground() }
        }
        return START_NOT_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) { super.onConfigurationChanged(newConfig); Hub.core?.onRotation() }

    override fun onDestroy() { running = false; Hub.core?.stop(); super.onDestroy() }
}
