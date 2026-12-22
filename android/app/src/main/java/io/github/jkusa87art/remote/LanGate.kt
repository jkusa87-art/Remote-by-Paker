package io.github.jkusa87art.remote

import java.io.ByteArrayOutputStream
import java.net.ConnectException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * Dostęp do urządzeń w sieci tego telefonu lub telewizora (dekoder, router, komputer) – protokół jak w shared/lan.js.
 * Połączenia wychodzą wyłącznie do prywatnych adresów z tej samej sieci lokalnej, i tylko gdy ok() potwierdza zgodę.
 * Klasa nie używa Androida, żeby dało się ją testować na komputerze.
 */
class LanGate(private val nets: () -> List<Net>, private val ok: () -> Boolean, private val send: (ByteArray) -> Boolean) {
    /** Sieć lokalna: adres tego urządzenia, długość prefiksu i sposób tworzenia gniazd (Wi-Fi nawet bez internetu). */
    class Net(val ip: String, val prefix: Int, val socket: () -> Socket)

    private val conns = ConcurrentHashMap<Int, Conn>()
    @Volatile private var dead = false

    fun onFrame(b: ByteArray) {
        if (dead || b.size < 5) return
        val id = ByteBuffer.wrap(b, 1, 4).int
        val body = b.copyOfRange(5, b.size)
        when (b[0].toInt()) {
            OPEN -> {
                if (conns.containsKey(id)) return
                val m = Regex("^([0-9.]{7,15}):([0-9]{1,5})$").find(String(body, Charsets.UTF_8))
                val port = m?.groupValues?.get(2)?.toInt() ?: 0
                val host = m?.groupValues?.get(1) ?: ""
                val net = if (ok() && conns.size < MAX_CONN && port in 1..65535) match(host, nets()) else null
                if (net == null) { out(CLOSE, id, "denied".toByteArray()); return }
                val c = Conn(id, host, port, net); conns[id] = c; c.start()
            }
            DATA -> conns[id]?.let { if (it.queued(body.size)) it.queue.add(body) else it.finish("error") }
            ACK -> if (body.size == 4) conns[id]?.credit(ByteBuffer.wrap(body).int)
            CLOSE -> conns.remove(id)?.queue?.add(END)
        }
    }

    fun close() { dead = true; for (c in conns.values.toList()) c.kill(); conns.clear() }

    private fun out(type: Int, id: Int, body: ByteArray = NONE): Boolean {
        if (dead) return false
        return try { send(ByteBuffer.allocate(5 + body.size).put(type.toByte()).putInt(id).put(body).array()) } catch (_: Exception) { false }
    }

    private inner class Conn(val id: Int, val host: String, val port: Int, val net: Net) {
        val queue = LinkedBlockingQueue<ByteArray>()
        private val lock = Object()
        private var window = WINDOW
        private var waiting = 0
        private var sock: Socket? = null
        @Volatile private var over = false

        /** Druga strona nie może trzymać u nas więcej niż jedno okno niezapisanych danych. */
        fun queued(n: Int): Boolean = synchronized(lock) { waiting += n; waiting <= WINDOW + 2 * CHUNK + 65536 }
        fun credit(n: Int) = synchronized(lock) { if (n > 0) window = minOf(WINDOW, window + n); lock.notifyAll() }

        fun start() = thread("lan-r-$id") {
            val s: Socket
            try {
                s = net.socket(); sock = s
                s.tcpNoDelay = true
                s.connect(InetSocketAddress(InetAddress.getByAddress(bytes(host)), port), 2000)
            } catch (e: Exception) {
                finish(if (e is SocketTimeoutException) "timeout" else if (e is ConnectException && (e.message ?: "").contains("refused", true)) "refused" else "error")
                return@thread
            }
            if (over) { kill(); return@thread }
            if (!out(OPENED, id)) { finish("gone"); return@thread }
            thread("lan-w-$id") { writer(s) }
            val buf = ByteArray(CHUNK)
            try {
                val inp = s.getInputStream()
                while (!over) {
                    val n = inp.read(buf); if (n < 0) break
                    synchronized(lock) { while (window <= 0 && !over) lock.wait(1000); window -= n }
                    if (over || !out(DATA, id, buf.copyOf(n))) break
                }
            } catch (_: Exception) {}
            finish("eof")
        }

        private fun writer(s: Socket) {
            try {
                val o = s.getOutputStream()
                while (!over) {
                    val b = queue.poll(1, TimeUnit.SECONDS) ?: continue
                    if (b === END) break
                    o.write(b); o.flush()
                    synchronized(lock) { waiting -= b.size }
                    out(ACK, id, ByteBuffer.allocate(4).putInt(b.size).array())
                }
            } catch (_: Exception) {}
            finish("eof")
        }

        fun finish(why: String) { if (conns.remove(id, this)) out(CLOSE, id, why.toByteArray()); kill() }
        fun kill() { over = true; synchronized(lock) { lock.notifyAll() }; try { sock?.close() } catch (_: Exception) {} }
    }

    companion object {
        const val OPEN = 1; const val OPENED = 2; const val DATA = 3; const val CLOSE = 4; const val ACK = 5
        const val CHUNK = 16 * 1024; const val WINDOW = 192 * 1024; const val MAX_CONN = 80
        private val NONE = ByteArray(0)
        private val END = ByteArray(0)

        private fun thread(name: String, f: () -> Unit) { Thread(null, f, name, 128 * 1024).apply { isDaemon = true }.start() }
        private fun bytes(ip: String): ByteArray = ip.split('.').map { it.toInt().toByte() }.toByteArray()
        private fun num(ip: String): Long {
            val p = ip.split('.').map { it.toIntOrNull() ?: return -1 }
            if (p.size != 4 || p.any { it !in 0..255 }) return -1
            return p.fold(0L) { a, x -> a * 256 + x }
        }
        fun isPrivate(ip: String): Boolean {
            val n = num(ip); if (n < 0) return false
            return (n shr 24) == 10L || (n shr 20) == 0xAC1L || (n shr 16) == 0xC0A8L
        }
        /** Sieć, do której należy adres; null, gdy adres nie jest dozwolony. */
        fun match(host: String, nets: List<Net>): Net? {
            if (!isPrivate(host) || nets.any { it.ip == host }) return null
            return nets.firstOrNull {
                if (!isPrivate(it.ip) || it.prefix !in 8..30) return@firstOrNull false
                val bits = 32 - it.prefix; val rest = num(host) and ((1L shl bits) - 1)
                (num(host) shr bits) == (num(it.ip) shr bits) && rest != 0L && rest != (1L shl bits) - 1
            }
        }
    }
}
