package io.github.jkusa87art.remote

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.content.ContentValues
import android.util.Base64
import android.util.DisplayMetrics
import android.view.WindowManager
import android.media.projection.MediaProjection
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.*
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Strona udostępniająca na Androidzie: ten sam protokół co shared/rtc.js (klasa Host).
 * Sygnalizacja przez serwer zgodny z PeerJS, obraz przez WebRTC (ScreenCapturerAndroid),
 * hasło sprawdzane wyzwaniem HMAC-SHA256 powiązanym z odciskami DTLS.
 */
class HostCore(private val ctx: Context, private val events: (JSONObject) -> Unit) {
    private val maxSignal = 256 * 1024
    private val maxBuffer = 2 * maxSignal
    private val maxQueue = 64
    private val maxIce = 128
    private val exec = Executors.newSingleThreadScheduledExecutor()
    private val http = OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).build()
    private val rnd = SecureRandom()
    private var conf = JSONObject()
    private var online = false
    private var stopped = true
    private val sessions = LinkedHashMap<String, Session>()
    private val fails = ArrayList<Long>()

    private val egl: EglBase by lazy { EglBase.create() }
    private val factory: PeerConnectionFactory by lazy {
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(ctx.applicationContext).createInitializationOptions())
        PeerConnectionFactory.builder()
            .setAudioDeviceModule(org.webrtc.audio.JavaAudioDeviceModule.builder(ctx.applicationContext).setUseHardwareAcousticEchoCanceler(true).setUseHardwareNoiseSuppressor(true).createAudioDeviceModule())
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
            .createPeerConnectionFactory()
    }

    /* ---------- rozmowa głosowa: jeden mikrofon dla sesji ---------- */
    private var audioSrc: AudioSource? = null
    private var audioTrack: AudioTrack? = null
    private fun mic(): AudioTrack {
        audioTrack?.let { return it }
        val src = factory.createAudioSource(MediaConstraints()); audioSrc = src
        return factory.createAudioTrack("mic", src).also { audioTrack = it }
    }
    @Suppress("DEPRECATION")
    private fun audioMode(on: Boolean) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
        try {
            am.mode = if (on) android.media.AudioManager.MODE_IN_COMMUNICATION else android.media.AudioManager.MODE_NORMAL
            am.isSpeakerphoneOn = on
        } catch (_: Exception) {}
        HostService.callActive(ctx, on)
    }
    fun callStart(sid: String) = exec.execute { sessions[sid]?.requestCall() }
    fun callAnswer(sid: String, ok: Boolean) = exec.execute { sessions[sid]?.answerCall(ok) }
    fun callEnd(sid: String) = exec.execute { sessions[sid]?.endCall(false) }

    /* ---------- ochrona przed oszustwami ---------- */
    private var guardOn = false
    private var guardWhat = ""
    private var guardAllowed = ""
    fun guardSites(): List<String> { val a = conf.optJSONArray("guardSites") ?: return emptyList(); return (0 until a.length()).map { a.optString(it) } }
    fun guardApps(): List<String> { val a = conf.optJSONArray("guardApps") ?: return emptyList(); return (0 until a.length()).map { a.optString(it) } }
    fun guard(hit: String) = exec.execute {
        if (hit.isEmpty()) guardAllowed = ""
        val on = hit.isNotEmpty() && guardAllowed != hit
        if (on == guardOn) return@execute
        guardOn = on; guardWhat = hit
        val act = sessions.values.filter { it.level > 0 }
        if (act.isEmpty()) return@execute
        for (s in act) s.setGuard(on)
        events(JSONObject().put("e", "guard").put("on", on).put("what", hit))
    }
    fun allowGuard() = exec.execute { guardAllowed = guardWhat; guardOn = false; for (s in sessions.values) if (s.level > 0) s.setGuard(false) }
    @Volatile var activeSessions = 0
    fun hasSessions() = activeSessions > 0

    /* ---------- obraz ekranu (jeden wspólny dla wszystkich sesji) ---------- */
    private var projectionData: Intent? = null
    private var capturer: ScreenCapturerAndroid? = null
    private var source: VideoSource? = null
    private var track: VideoTrack? = null
    private var texHelper: SurfaceTextureHelper? = null
    var capW = 0; private set
    var capH = 0; private set
    val hasProjection get() = track != null

    fun setProjection(data: Intent) = exec.execute { projectionData = data; startCapture() }

    private fun screenSize(): Pair<Int, Int> {
        val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val (w, h) = if (Build.VERSION.SDK_INT >= 30) wm.maximumWindowMetrics.bounds.let { it.width() to it.height() }
        else DisplayMetrics().also { @Suppress("DEPRECATION") wm.defaultDisplay.getRealMetrics(it) }.let { it.widthPixels to it.heightPixels }
        val k = minOf(1.0, 1600.0 / maxOf(w, h))
        return (Math.round(w * k / 2.0) * 2).toInt() to (Math.round(h * k / 2.0) * 2).toInt()
    }

    private fun startCapture() {
        if (track != null) return
        val data = projectionData ?: return
        val (w, h) = screenSize(); capW = w; capH = h
        val cap = ScreenCapturerAndroid(data, object : MediaProjection.Callback() {
            override fun onStop() { exec.execute { stopCapture(); for (s in sessions.values) s.send(JSONObject().put("t", "info").put("k", "ended")) } }
        })
        val src = factory.createVideoSource(true)
        texHelper = SurfaceTextureHelper.create("PakerCapture", egl.eglBaseContext)
        cap.initialize(texHelper, ctx.applicationContext, src.capturerObserver)
        cap.startCapture(w, h, 30)
        capturer = cap; source = src
        track = factory.createVideoTrack("screen", src)
        for (s in sessions.values) if (s.level > 0) s.attachVideo()
    }

    fun onRotation() = exec.execute {
        val c = capturer ?: return@execute
        val (w, h) = screenSize()
        if (w != capW || h != capH) { capW = w; capH = h; try { c.changeCaptureFormat(w, h, 30) } catch (_: Exception) {} }
    }

    private fun stopCapture() {
        try { capturer?.stopCapture() } catch (_: Exception) {}
        try { capturer?.dispose() } catch (_: Exception) {}
        try { track?.dispose() } catch (_: Exception) {}
        try { source?.dispose() } catch (_: Exception) {}
        try { texHelper?.dispose() } catch (_: Exception) {}
        capturer = null; track = null; source = null; texHelper = null; projectionData = null
        HostService.captureStopped(ctx)
    }

    /* ---------- sygnalizacja: publiczne brokery MQTT przez WebSocket (jak shared/rtc.js) ----------
       Temat = skrót SHA-256 z ID, treść szyfrowana AES-GCM kluczem z ID tego urządzenia, kilka brokerów naraz. */
    private val brokers = ArrayList<Broker>()
    private val seen = LinkedHashSet<String>()
    private fun myId() = conf.optString("id")
    private fun topic(id: String) = "pakerrd/v1/" + hex(sha("topic|$id")).take(32)
    private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8))
    private fun seal(text: String): ByteArray {
        val iv = ByteArray(12).also { rnd.nextBytes(it) }
        val c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        c.init(javax.crypto.Cipher.ENCRYPT_MODE, SecretKeySpec(sha("key|" + myId()), "AES"), javax.crypto.spec.GCMParameterSpec(128, iv))
        return iv + c.doFinal(text.toByteArray(Charsets.UTF_8))
    }
    private fun unseal(b: ByteArray): String? = try {
        val c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        c.init(javax.crypto.Cipher.DECRYPT_MODE, SecretKeySpec(sha("key|" + myId()), "AES"), javax.crypto.spec.GCMParameterSpec(128, b, 0, 12))
        String(c.doFinal(b, 12, b.size - 12), Charsets.UTF_8)
    } catch (e: Exception) { null }
    private fun mqStr(s: String): ByteArray { val b = s.toByteArray(Charsets.UTF_8); return byteArrayOf((b.size shr 8).toByte(), (b.size and 255).toByte()) + b }
    private fun mqPkt(t: Int, body: ByteArray): ByteArray {
        val h = java.io.ByteArrayOutputStream(); h.write(t); var n = body.size
        do { var x = n % 128; n /= 128; if (n > 0) x = x or 128; h.write(x) } while (n > 0)
        h.write(body); return h.toByteArray()
    }

    inner class Broker(rawUrl: String) {
        private val cred = Regex("^(wss?://)([^:@/]+):([^@/]*)@(.*)$").find(rawUrl)
        private val url = if (cred != null) cred.groupValues[1] + cred.groupValues[4] else rawUrl
        private val user = cred?.groupValues?.get(2) ?: ""
        private val pass = cred?.groupValues?.get(3) ?: ""
        var ws: WebSocket? = null
        var ready = false
        private var retry = 0
        private var ping: ScheduledFuture<*>? = null
        private var buf = ByteArray(0)
        private val pending = AtomicInteger(0)
        val queue = ArrayList<Triple<String, ByteArray, Long>>()

        fun connect() {
            if (stopped) return
            val req = try { Request.Builder().url(url.replaceFirst("wss://", "https://").replaceFirst("ws://", "http://")).header("Sec-WebSocket-Protocol", "mqtt").build() } catch (e: Exception) { later(); return }
            buf = ByteArray(0)
            ws = http.newWebSocket(req, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) = exec.execute {
                    if (webSocket !== ws) return@execute
                    val flags: Byte = if (user.isNotEmpty()) 0xc2.toByte() else 2
                    val auth = if (user.isNotEmpty()) mqStr(user) + mqStr(pass) else ByteArray(0)
                    webSocket.send(ByteString.of(*mqPkt(0x10, mqStr("MQTT") + byteArrayOf(4, flags, 0, 60) + mqStr("pk" + hex(ByteArray(8).also { rnd.nextBytes(it) })) + auth)))
                }
                override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                    if (bytes.size > maxBuffer) { webSocket.cancel(); return }
                    if (pending.incrementAndGet() > maxQueue) { pending.decrementAndGet(); webSocket.cancel(); return }
                    exec.execute {
                        try {
                            if (webSocket === ws) {
                                if (bytes.size + buf.size > maxBuffer) { buf = ByteArray(0); webSocket.cancel() }
                                else { buf += bytes.toByteArray(); parse() }
                            }
                        } finally { pending.decrementAndGet() }
                    }
                }
                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = exec.execute { if (webSocket === ws) down() }
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = exec.execute { if (webSocket === ws) down() }
            })
        }
        private fun parse() {
            while (true) {
                val b = buf; if (b.size < 2) return
                var len = 0; var mul = 1; var i = 1
                while (true) { if (i >= b.size) return; val x = b[i].toInt() and 255; len += (x and 127) * mul; mul *= 128; if (x and 128 == 0) break; i++; if (i > 4) { ws?.cancel(); return } }
                if (len > maxSignal) { ws?.cancel(); return }
                val start = i + 1; val end = start + len; if (b.size < end) return
                val t = b[0].toInt() and 0xf0; val body = b.copyOfRange(start, end); buf = b.copyOfRange(end, b.size)
                when (t) {
                    0x20 -> if (body.size == 2 && body[1].toInt() == 0) ws?.send(ByteString.of(*mqPkt(0x82, byteArrayOf(0, 1) + mqStr(topic(myId())) + byteArrayOf(0)))) else ws?.cancel()
                    0x90 -> {
                        if (body.size != 3 || body[0].toInt() != 0 || body[1].toInt() != 1 || body[2].toInt() != 0) { ws?.cancel(); return }
                        ready = true; retry = 0
                        ping?.cancel(false); ping = exec.scheduleAtFixedRate({ ws?.send(ByteString.of(0xc0.toByte(), 0)) }, 30, 30, TimeUnit.SECONDS)
                        val now = System.currentTimeMillis()
                        for ((tp, data, at) in queue.toList()) if (now - at < 30000) publish(tp, data)
                        queue.clear()
                        if (!online) { online = true; emitNet() }
                    }
                    0x30 -> {
                        if (body.size < 2 || (b[0].toInt() and 6) != 0) { ws?.cancel(); return }
                        val tl = ((body[0].toInt() and 255) shl 8) or (body[1].toInt() and 255)
                        val off = 2 + tl
                        if (tl == 0 || off > body.size) { ws?.cancel(); return }
                        if (ready && String(body, 2, tl, Charsets.UTF_8) == topic(myId())) onSignal(body.copyOfRange(off, body.size))
                    }
                }
            }
        }
        fun publish(tp: String, data: ByteArray): Boolean {
            val w = ws ?: return false
            if (!ready || data.size + tp.toByteArray(Charsets.UTF_8).size + 2 > maxSignal || w.queueSize() > maxBuffer) return false
            return w.send(ByteString.of(*mqPkt(0x30, mqStr(tp) + data)))
        }
        private fun down() {
            ready = false; ws = null; buf = ByteArray(0); ping?.cancel(false)
            val any = brokers.any { it.ready }
            if (online != any) { online = any; emitNet() }
            later()
        }
        private fun later() { if (stopped) return; val d = minOf(30000L, 1000L shl minOf(retry++, 5)); exec.schedule({ if (!stopped && ws == null && brokers.contains(this)) connect() }, d, TimeUnit.MILLISECONDS) }
        fun close() { ping?.cancel(false); val w = ws; ws = null; ready = false; try { w?.send(ByteString.of(0xe0.toByte(), 0)); w?.close(1000, null) } catch (_: Exception) {} }
    }

    fun start(c: JSONObject) = exec.execute { conf = c; stopped = false; connect() }
    fun config(c: JSONObject) = exec.execute {
        val restart = c.optString("signal") != conf.optString("signal") || c.optString("id") != conf.optString("id")
        conf = c
        if (restart && !stopped) connect()
    }
    fun stop() = exec.execute {
        stopped = true; for (b in brokers) b.close(); brokers.clear(); online = false
        for (s in sessions.values.toList()) s.close("stopped")
        sessions.clear(); stopCapture(); emitNet(); emitSessions()
    }
    fun resend() = exec.execute { emitNet(); emitSessions(); for (s in sessions.values) if (s.deciding) s.emitRequest() }

    private fun emitNet() = events(JSONObject().put("e", "net").put("s", if (stopped) "stop" else if (online) "on" else "off"))

    private fun connect() {
        if (stopped) return
        for (b in brokers) b.close(); brokers.clear(); online = false
        val list = conf.optString("signal").ifBlank { DEFAULT_BROKERS }
            .split(Regex("[\\s,]+")).filter { it.startsWith("ws") && !it.contains("peerjs") }
            .ifEmpty { DEFAULT_BROKERS.split(" ") }
        for (u in list) { val b = Broker(u); brokers.add(b); b.connect() }
        emitNet()
    }

    private fun sig(dst: String, type: String, payload: JSONObject) {
        val text = JSONObject().put("i", hex(ByteArray(8).also { rnd.nextBytes(it) })).put("t", System.currentTimeMillis()).put("src", myId()).put("type", type).put("payload", payload).toString()
        if (text.toByteArray(Charsets.UTF_8).size > maxSignal - 128) return
        val body = try { seal(text) } catch (e: Exception) { return }
        val tp = topic(dst)
        for (b in brokers) if (!b.publish(tp, body)) {
            val now = System.currentTimeMillis()
            b.queue.removeAll { now - it.third >= 30000 }
            if (b.queue.size >= maxQueue) b.queue.removeAt(0)
            b.queue.add(Triple(tp, body, now))
        }
    }

    private fun onSignal(data: ByteArray) {
        if (data.size < 28 || data.size > maxSignal) return
        val text = unseal(data) ?: return
        val m = try { JSONObject(text) } catch (e: Exception) { return }
        val id = m.optString("i"); val src = m.optString("src")
        val at = m.optLong("t", 0)
        val now = System.currentTimeMillis()
        if (!id.matches(Regex("[0-9a-f]{16}")) || !src.matches(Regex("pakerrd-(?:[1-9][0-9]{8}|c[0-9a-f]{16})")) || src == myId() || at < now - 600000 || at > now + 600000) return
        val p = m.optJSONObject("payload") ?: return
        val type = m.optString("type")
        if (type !in listOf("OFFER", "ANSWER", "CANDIDATE", "LEAVE")) return
        if (type in listOf("OFFER", "ANSWER") && (p.opt("sdp") !is String || p.optString("sdp").isEmpty())) return
        if (type == "CANDIDATE" && p.optJSONObject("c") == null) return
        if (!seen.add(id)) return
        if (seen.size > 2000) { val iter = seen.iterator(); repeat(1500) { if (iter.hasNext()) { iter.next(); iter.remove() } } }
        when (m.optString("type")) {
            "OFFER" -> {
                if (!src.startsWith("pakerrd-")) return
                sessions.remove(src)?.close("replaced")
                if (sessions.size >= 3) { sig(src, "LEAVE", JSONObject().put("reason", "busy")); return }
                val s = Session(src); sessions[src] = s; s.answer(p.optString("sdp"))
            }
            "CANDIDATE" -> { val c = p.optJSONObject("c") ?: return; sessions[src]?.addIce(c) }
            "LEAVE" -> sessions[src]?.close("remote")
        }
    }

    /* ---------- polecenia z interfejsu ---------- */
    fun decide(sid: String, level: Int) = exec.execute { sessions[sid]?.decided(level) }
    fun setLevel(sid: String, level: Int) = exec.execute { sessions[sid]?.let { it.level = level; if (level < 3) it.lanStop(); it.send(JSONObject().put("t", "level").put("level", level).put("caps", caps(level))); emitSessions() } }
    fun lan(sid: String, ok: Boolean) = exec.execute { sessions[sid]?.let { if (ok || !it.lanOn()) it.lanDecided(ok) else it.lanStop() } }
    fun disconnect(sid: String) = exec.execute { sessions[sid]?.close("local") }
    fun chat(sid: String, s: String) = exec.execute { sessions[sid]?.send(JSONObject().put("t", "chat").put("s", s)) }
    fun sendFile(sid: String, name: String, b64: String) = exec.execute { sessions[sid]?.sendFile(name, Base64.decode(b64, Base64.DEFAULT)) }
    fun disconnectAll() = exec.execute { for (s in sessions.values.toList()) if (s.level > 0) s.close("local") }
    fun pendingDecision(sid: String) = sessions[sid]?.deciding == true
    fun activeCount() = sessions.values.count { it.level > 0 }

    private fun emitSessions() {
        val a = JSONArray()
        activeSessions = sessions.values.count { it.level > 0 }
        for (s in sessions.values) if (s.level > 0) a.put(JSONObject().put("sid", s.src).put("name", s.peerName).put("os", s.peerOs).put("level", s.level).put("lan", s.lanOn()))
        events(JSONObject().put("e", "sessions").put("list", a))
        HostService.sessionsChanged(ctx, sessions.values.filter { it.level > 0 }.map { it.peerName })
    }

    private fun caps(l: Int): JSONObject {
        val acc = InputService.instance != null
        return JSONObject().put("control", l >= 2 && acc).put("clipboard", false).put("files", l >= 3).put("privacy", false)
            .put("programs", l >= 3).put("lan", l >= 3).put("call", JSONObject().put("video", false)).put("guard", acc).put("actions", if (l >= 3) JSONArray(listOf("settings", "lock")) else JSONArray()).put("kind", "android")
    }

    private fun locked(): Boolean { val now = System.currentTimeMillis(); fails.removeAll { now - it > 600_000 }; return fails.size >= 8 }

    /* ---------- jedna sesja ---------- */
    inner class Session(val src: String) {
        var level = 0
        var peerName = ""
        var peerOs = ""
        var want = 1
        var deciding = false
        var guarded = false
        var call: String? = null
        private var callTx: RtpTransceiver? = null
        private var permanent = false
        private val nonce = hex(ByteArray(16).also { rnd.nextBytes(it) })
        private var pc: PeerConnection? = null
        private var dc: DataChannel? = null
        private var sender: RtpSender? = null
        private var closed = false
        private var authTimer: ScheduledFuture<*>? = null
        private val files = HashMap<String, IncomingFile>()

        private val sdpNoop = object : SdpObserver { override fun onCreateSuccess(p0: SessionDescription?) {}; override fun onSetSuccess() {}; override fun onCreateFailure(p0: String?) {}; override fun onSetFailure(p0: String?) {} }

        fun answer(sdp: String) {
            val ice = ArrayList<PeerConnection.IceServer>()
            val arr = conf.optJSONArray("ice") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val u = o.opt("urls"); val urls = if (u is JSONArray) (0 until u.length()).map { u.getString(it) } else listOf(u.toString())
                val b = PeerConnection.IceServer.builder(urls)
                if (o.has("username")) b.setUsername(o.optString("username")).setPassword(o.optString("credential"))
                ice.add(b.createIceServer())
            }
            val cfg = PeerConnection.RTCConfiguration(ice).apply { sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN }
            pc = factory.createPeerConnection(cfg, object : PeerConnection.Observer {
                override fun onSignalingChange(p0: PeerConnection.SignalingState?) {}
                override fun onIceConnectionChange(s: PeerConnection.IceConnectionState?) { if (s == PeerConnection.IceConnectionState.FAILED) exec.execute { close("net") } }
                override fun onIceConnectionReceivingChange(p0: Boolean) {}
                override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState?) {}
                override fun onIceCandidate(c: IceCandidate) = exec.execute {
                    val j = JSONObject().put("candidate", c.sdp).put("sdpMid", c.sdpMid).put("sdpMLineIndex", c.sdpMLineIndex)
                    if (level > 0) send(JSONObject().put("t", "ice").put("c", j)) else sig(src, "CANDIDATE", JSONObject().put("c", j))
                }
                override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>?) {}
                override fun onAddStream(p0: MediaStream?) {}
                override fun onRemoveStream(p0: MediaStream?) {}
                override fun onDataChannel(ch: DataChannel) = exec.execute { if (ch.label() == "ctl") bind(ch) else if (ch.label() == "lan") bindLan(ch) }
                override fun onRenegotiationNeeded() {}
            }) ?: run { close("error"); return }
            pc!!.setRemoteDescription(object : SdpObserver by sdpNoop {
                override fun onSetSuccess() {
                    exec.execute { remoteSet = true; val q = iceQ.toList(); iceQ.clear(); for (c in q) addIce(c) }
                    pc?.createAnswer(object : SdpObserver by sdpNoop {
                        override fun onCreateSuccess(d: SessionDescription?) {
                            d ?: return
                            pc?.setLocalDescription(object : SdpObserver by sdpNoop {
                                override fun onSetSuccess() { exec.execute { sig(src, "ANSWER", JSONObject().put("sdp", pc?.localDescription?.description ?: "")) } }
                            }, d)
                        }
                    }, MediaConstraints())
                }
                override fun onSetFailure(p0: String?) { exec.execute { close("error") } }
            }, SessionDescription(SessionDescription.Type.OFFER, sdp))
            authTimer = exec.schedule({ if (level == 0) close("timeout") }, 120, TimeUnit.SECONDS)
        }

        private var remoteSet = false
        private val iceQ = ArrayList<JSONObject>()
        fun addIce(c: JSONObject) {
            if (!remoteSet) { if (iceQ.size < maxIce) iceQ.add(c); return }
            pc?.addIceCandidate(IceCandidate(c.optString("sdpMid"), c.optInt("sdpMLineIndex"), c.optString("candidate")))
        }

        private fun bind(ch: DataChannel) {
            dc = ch
            ch.registerObserver(object : DataChannel.Observer {
                override fun onBufferedAmountChange(p0: Long) {}
                override fun onStateChange() { if (ch.state() == DataChannel.State.CLOSED) exec.execute { close("closed") } }
                override fun onMessage(b: DataChannel.Buffer) {
                    val bytes = ByteArray(b.data.remaining()); b.data.get(bytes)
                    val s = String(bytes, Charsets.UTF_8)
                    exec.execute { try { onMsg(JSONObject(s)) } catch (_: Exception) {} }
                }
            })
        }

        /* ---------- urządzenia w sieci (osobny kanał, osobna zgoda) ---------- */
        private var lan: LanGate? = null
        private var lanOk = false
        private var lanAsked = false
        private fun bindLan(ch: DataChannel) {
            if (!lanOk || lan != null) { ch.close(); return }
            var cache = emptyList<LanGate.Net>(); var at = 0L
            val g = LanGate({ val now = System.currentTimeMillis(); if (now - at > 5000) { cache = lanNets(ctx); at = now }; cache }, { lanOk && level >= 3 && !guarded && !closed }, { b ->
                !closed && ch.state() == DataChannel.State.OPEN && ch.send(DataChannel.Buffer(ByteBuffer.wrap(b), true))
            })
            lan = g
            ch.registerObserver(object : DataChannel.Observer {
                override fun onBufferedAmountChange(p0: Long) {}
                override fun onStateChange() { if (ch.state() == DataChannel.State.CLOSED) exec.execute { if (lan === g) lan = null; g.close() } }
                override fun onMessage(b: DataChannel.Buffer) { val x = ByteArray(b.data.remaining()); b.data.get(x); g.onFrame(x) }
            })
        }
        private fun lanRequest() {
            if (lanAsked) return
            if (level < 3 || guarded) { lanReply("level"); return }
            if (lanNets(ctx).isEmpty()) { lanReply("nonet"); return }
            if (lanOk || (permanent && conf.optBoolean("unattended") && conf.optBoolean("lanAuto"))) { lanAsked = true; lanDecided(true); return }
            lanAsked = true
            events(JSONObject().put("e", "lan").put("sid", src).put("name", peerName))
            HostService.request(ctx, peerName)
        }
        fun lanDecided(ok: Boolean) {
            if (!lanAsked || closed) return
            lanAsked = false
            if (!ok || level < 3) { lanReply("denied"); return }
            lanOk = true
            val a = JSONArray(); for (n in lanNets(ctx)) a.put(JSONObject().put("ip", n.ip).put("prefix", n.prefix))
            send(JSONObject().put("t", "lan").put("ok", true).put("nets", a)); emitSessions()
        }
        fun lanStop() {
            val was = lanOk
            lanOk = false; lanAsked = false; lan?.close(); lan = null
            if (was && !closed) { lanReply("off"); emitSessions() }
        }
        fun lanOn() = lanOk
        private fun lanReply(why: String) = send(JSONObject().put("t", "lan").put("ok", false).put("why", why))

        fun send(m: JSONObject): Boolean {
            val ch = dc ?: return false
            if (ch.state() != DataChannel.State.OPEN) return false
            return ch.send(DataChannel.Buffer(ByteBuffer.wrap(m.toString().toByteArray(Charsets.UTF_8)), false))
        }

        fun emitRequest() = events(JSONObject().put("e", "request").put("sid", src).put("name", peerName).put("os", peerOs).put("want", want).put("permanent", permanent))

        private fun onMsg(m: JSONObject) {
            when (m.optString("t")) {
                "bye" -> { close("remote"); return }
                "hello" -> {
                    peerName = m.optString("name").take(60); peerOs = m.optString("os").take(30)
                    want = m.optInt("want", 1).coerceIn(1, 3)
                    send(JSONObject().put("t", "challenge").put("nonce", nonce).put("name", conf.optString("name")).put("os", conf.optString("os", "android")).put("v", 1))
                    return
                }
                "auth" -> {
                    if (level > 0 || deciding) return
                    if (locked()) { send(JSONObject().put("t", "auth-fail").put("locked", true)); close("locked"); return }
                    val fpH = fingerprint(pc?.localDescription?.description); val fpC = fingerprint(pc?.remoteDescription?.description)
                    val mac = m.optString("mac")
                    val pws = conf.optJSONArray("passwords") ?: JSONArray()
                    var hit: JSONObject? = null
                    for (i in 0 until pws.length()) { val p = pws.optJSONObject(i) ?: continue; if (p.optString("pw").isNotEmpty() && eq(proof(p.optString("pw"), nonce, fpH, fpC), mac)) { hit = p; break } }
                    if (hit == null) { fails.add(System.currentTimeMillis()); events(JSONObject().put("e", "badpw")); send(JSONObject().put("t", "auth-fail").put("locked", locked())); close("badpw"); return }
                    permanent = hit.optBoolean("permanent")
                    deciding = true; send(JSONObject().put("t", "wait"))
                    if (permanent && conf.optBoolean("unattended") && hasProjection) { decided(conf.optInt("unattendedLevel", 2)); return }
                    emitRequest()
                    HostService.request(ctx, peerName)
                    return
                }
            }
            if (level == 0) return
            when (m.optString("t")) {
                "sdp" -> if (m.has("answer")) pc?.setRemoteDescription(sdpNoop, SessionDescription(SessionDescription.Type.ANSWER, m.optString("answer")))
                "ice" -> m.optJSONObject("c")?.let { addIce(it) }
                "chat" -> events(JSONObject().put("e", "chat").put("sid", src).put("s", m.optString("s").take(4000)))
                "file-start", "file-chunk", "file-end" -> onFile(m)
                "in" -> if (level >= 2 && !guarded) InputService.handle(m, capW, capH) else Unit
                "call-req" -> { if (call != null) { send(JSONObject().put("t", "call-no").put("busy", true)); return }; call = "in"; events(JSONObject().put("e", "call").put("sid", src).put("state", "in").put("name", peerName)) }
                "call-ok" -> if (call != null) startCall()
                "call-no" -> { call = null; events(JSONObject().put("e", "call").put("sid", src).put("state", JSONObject.NULL)); events(JSONObject().put("e", "call-declined").put("sid", src)) }
                "call-end" -> endCall(true)
                "programs" -> if (level >= 3 && !guarded) send(JSONObject().put("t", "programs").put("list", Apps.list(ctx)))
                "uninstall" -> if (level >= 3 && !guarded) send(JSONObject().put("t", "info").put("k", if (Apps.uninstall(ctx, m.optString("id"))) "uninstall-started" else "uninstall-failed"))
                "action" -> if (level >= 3 && !guarded) send(JSONObject().put("t", "info").put("k", if (Apps.action(ctx, m.optString("a"))) "action-ok" else "action-failed"))
                "display" -> send(JSONObject().put("t", "display").put("i", 0))
                "privacy" -> send(JSONObject().put("t", "privacy").put("on", false))
                "lan-req" -> lanRequest()
                "lan-stop" -> lanStop()
            }
        }

        fun decided(l: Int) {
            if (closed || !deciding) return
            deciding = false
            if (l <= 0) { send(JSONObject().put("t", "denied")); close("denied"); return }
            authTimer?.cancel(false)
            level = l
            send(JSONObject().put("t", "accepted").put("level", l).put("caps", caps(l)).put("displays", JSONArray().put(JSONObject().put("i", 0).put("name", Build.MODEL).put("w", capW).put("h", capH))))
            if (l >= 2 && InputService.instance == null) send(JSONObject().put("t", "info").put("k", "noaccess"))
            if (guardOn) { setGuard(true); events(JSONObject().put("e", "guard").put("on", true).put("what", guardWhat)) }
            emitSessions()
            if (track != null) attachVideo()
        }

        fun attachVideo() {
            val t = track ?: return
            val p = pc ?: return
            if (sender != null) return
            sender = p.addTrack(t, listOf("screen"))
            if (guarded) try { sender?.setTrack(null, false) } catch (_: Exception) {}
            try {
                val par = sender!!.parameters
                par.degradationPreference = RtpParameters.DegradationPreference.MAINTAIN_RESOLUTION
                for (e in par.encodings) e.maxBitrateBps = 5_000_000
                sender!!.parameters = par
            } catch (_: Exception) {}
            p.createOffer(object : SdpObserver by sdpNoop {
                override fun onCreateSuccess(d: SessionDescription?) {
                    d ?: return
                    p.setLocalDescription(object : SdpObserver by sdpNoop {
                        override fun onSetSuccess() { exec.execute { send(JSONObject().put("t", "sdp").put("offer", p.localDescription.description)); send(JSONObject().put("t", "display").put("i", 0)) } }
                    }, d)
                }
            }, MediaConstraints())
        }

        fun setGuard(on: Boolean) {
            guarded = on
            try { sender?.setTrack(if (on) null else track, false) } catch (_: Exception) {}
            send(JSONObject().put("t", "guard").put("on", on).put("what", guardWhat))
        }

        fun requestCall() { if (call != null) return; call = "out"; send(JSONObject().put("t", "call-req").put("video", false)); events(JSONObject().put("e", "call").put("sid", src).put("state", "out").put("name", peerName)) }
        fun answerCall(ok: Boolean) {
            if (call != "in") return
            if (!ok) { call = null; send(JSONObject().put("t", "call-no")); events(JSONObject().put("e", "call").put("sid", src).put("state", JSONObject.NULL)); return }
            startCall()
        }
        fun startCall() {
            val p = pc ?: return
            call = "on"; audioMode(true)
            events(JSONObject().put("e", "call").put("sid", src).put("state", "on").put("name", peerName))
            val tx = callTx
            if (tx == null) {
                val t = p.addTransceiver(mic(), RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_RECV, listOf("call")))
                callTx = t
                p.createOffer(object : SdpObserver by sdpNoop {
                    override fun onCreateSuccess(d: SessionDescription?) {
                        d ?: return
                        p.setLocalDescription(object : SdpObserver by sdpNoop {
                            override fun onSetSuccess() { exec.execute {
                                send(JSONObject().put("t", "call-mids").put("mids", JSONArray().put(t.mid)))
                                send(JSONObject().put("t", "sdp").put("offer", p.localDescription.description))
                                send(JSONObject().put("t", "call-start").put("video", false))
                            } }
                        }, d)
                    }
                }, MediaConstraints())
            } else {
                try { tx.sender.setTrack(mic(), false) } catch (_: Exception) {}
                send(JSONObject().put("t", "call-start").put("video", false))
            }
        }
        fun endCall(silent: Boolean) {
            if (call == null) return
            call = null
            if (!silent) send(JSONObject().put("t", "call-end"))
            try { callTx?.sender?.setTrack(null, false) } catch (_: Exception) {}
            if (sessions.values.none { it.call == "on" && it !== this }) audioMode(false)
            events(JSONObject().put("e", "call").put("sid", src).put("state", JSONObject.NULL))
        }

        private inner class IncomingFile(val name: String, val size: Long) { val out = java.io.ByteArrayOutputStream() }
        private fun onFile(m: JSONObject) {
            val id = m.optString("id")
            when (m.optString("t")) {
                "file-start" -> { if (level < 3 || m.optLong("size") > 512L * 1024 * 1024) { send(JSONObject().put("t", "file-refused").put("id", id)); return }; files[id] = IncomingFile(m.optString("name"), m.optLong("size")) }
                "file-chunk" -> files[id]?.out?.write(Base64.decode(m.optString("d"), Base64.DEFAULT))
                "file-end" -> files.remove(id)?.let { f -> val p = saveDownload(ctx, f.name, f.out.toByteArray()); if (p != null) events(JSONObject().put("e", "file").put("path", p)) }
            }
        }

        fun sendFile(name: String, bytes: ByteArray) {
            val id = hex(ByteArray(6).also { rnd.nextBytes(it) })
            send(JSONObject().put("t", "file-start").put("id", id).put("name", name.take(200)).put("size", bytes.size))
            var o = 0
            while (o < bytes.size && !closed) {
                while ((dc?.bufferedAmount() ?: 0L) > (1L shl 20) && !closed) Thread.sleep(30)
                val n = minOf(48 * 1024, bytes.size - o)
                send(JSONObject().put("t", "file-chunk").put("id", id).put("d", Base64.encodeToString(bytes, o, n, Base64.NO_WRAP)))
                o += n
            }
            send(JSONObject().put("t", "file-end").put("id", id))
        }

        fun close(reason: String) {
            if (closed) return
            closed = true
            lanStop()
            if (deciding) events(JSONObject().put("e", "gone").put("sid", src))
            if (call != null) endCall(true)
            deciding = false
            authTimer?.cancel(false)
            try { send(JSONObject().put("t", "bye")) } catch (_: Exception) {}
            try { dc?.close() } catch (_: Exception) {}
            try { pc?.close() } catch (_: Exception) {}
            exec.schedule({ try { pc?.dispose() } catch (_: Exception) {} }, 1, TimeUnit.SECONDS)
            if (sessions[src] === this) sessions.remove(src)
            if (level > 0) emitSessions()
            if (sessions.values.none { it.level > 0 }) stopCapture()
        }
    }

    /* ---------- pomocnicze ---------- */
    companion object {
        const val DEFAULT_BROKERS = "wss://public:public@public.cloud.shiftr.io wss://broker.emqx.io:8084/mqtt wss://broker.hivemq.com:8884/mqtt"
        fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
        fun fingerprint(sdp: String?): String = Regex("a=fingerprint:\\S+\\s+([0-9A-Fa-f:]+)").find(sdp ?: "")?.groupValues?.get(1)?.uppercase() ?: ""
        fun proof(pw: String, nonce: String, fpH: String, fpC: String): String {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(pw.trim().lowercase().toByteArray(Charsets.UTF_8), "HmacSHA256"))
            return hex(mac.doFinal("$nonce|$fpH|$fpC".toByteArray(Charsets.UTF_8)))
        }
        fun eq(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

        /** Sieci lokalne Wi-Fi i kablowe (bez sieci komórkowej i VPN). */
        @Suppress("DEPRECATION")
        fun lanNets(ctx: Context): List<LanGate.Net> = try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
            cm.allNetworks.flatMap { n ->
                val c = cm.getNetworkCapabilities(n)
                if (c == null || c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) || !(c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET))) emptyList()
                else (cm.getLinkProperties(n)?.linkAddresses ?: emptyList()).filter { it.address is java.net.Inet4Address }
                    .map { LanGate.Net(it.address.hostAddress ?: "", it.prefixLength) { n.socketFactory.createSocket() } }
            }.filter { LanGate.isPrivate(it.ip) && it.prefix in 8..30 }.take(3)
        } catch (_: Exception) { emptyList() }

        fun saveDownload(ctx: Context, name: String, bytes: ByteArray): String? {
            val safe = name.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]+"), "_").trim().ifEmpty { "plik" }.take(180)
            return try {
                if (Build.VERSION.SDK_INT >= 29) {
                    val v = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safe)
                        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Paker Remote")
                    }
                    val uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: return null
                    ctx.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return null
                } else {
                    val dir = java.io.File(ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Paker Remote"); dir.mkdirs()
                    java.io.File(dir, safe).writeBytes(bytes)
                }
                "Download/Paker Remote/$safe"
            } catch (e: Exception) { null }
        }
    }
}
