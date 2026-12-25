package io.github.jkusa87art.remote

import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicInteger

/**
 * Strona łącząca się: usługa z drugiej sieci (Home Assistant, panel dekodera) dostaje na tym telefonie adres 127.0.0.1:port.
 * Odpowiednik desktop/lan.js; dane przenosi strona programu (shared/lan.js) szyfrowanym połączeniem.
 * Nasłuch jest tylko na 127.0.0.1, więc nie widzi go nikt z sieci. Klasa nie używa Androida, żeby dało się ją testować.
 */
class LanLocal(private val emit: (type: String, key: String, data: Any?) -> Unit) {
    private val servers = ConcurrentHashMap<String, ServerSocket>()
    private val socks = ConcurrentHashMap<String, Conn>()
    private val n = AtomicInteger()

    /** Zwraca port na tym telefonie (0: nie udało się). Ten sam cel ma zawsze ten sam port – inaczej strona zapominałaby logowanie. */
    @Synchronized fun listen(owner: String, host: String, port: Int): Int {
        val id = "$owner|$host:$port"
        servers[id]?.let { if (!it.isClosed) return it.localPort }
        val first = 20000 + (id.hashCode() and 0x7fffffff) % 12000
        for (p in (0 until 20).map { first + it } + 0) {
            val s = ServerSocket()
            try { s.reuseAddress = true; s.bind(InetSocketAddress(InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1)), p), 64) } catch (e: Exception) { s.close(); continue }
            servers[id] = s
            thread("lan-l") {
                while (!s.isClosed) {
                    val c = try { s.accept() } catch (e: Exception) { break }
                    if (socks.size >= MAX) { c.close(); continue }
                    val key = "a" + n.incrementAndGet(); val k = Conn(key, c); socks[key] = k
                    emit("conn", key, "$host:$port"); k.start()
                }
            }
            return s.localPort
        }
        return 0
    }

    fun deliver(key: String, b: ByteArray) { socks[key]?.queue?.add(b) }
    fun ack(key: String, n: Int) { socks[key]?.credit(n) }
    /** Dopisuje to, co jeszcze czeka, i zamyka. */
    fun finish(key: String) { socks.remove(key)?.queue?.add(END) }
    fun stop() { servers.values.forEach { try { it.close() } catch (_: Exception) {} }; servers.clear(); socks.values.toList().forEach { it.kill() }; socks.clear() }

    private inner class Conn(val key: String, val s: Socket) {
        val queue = LinkedBlockingQueue<ByteArray>()
        private val lock = Object()
        private var out = 0
        @Volatile private var over = false
        fun credit(n: Int) = synchronized(lock) { out = maxOf(0, out - n); lock.notifyAll() }
        fun start() {
            s.tcpNoDelay = true
            thread("lan-in") {
                val buf = ByteArray(LanGate.CHUNK)
                try {
                    val i = s.getInputStream()
                    while (!over) {
                        val r = i.read(buf); if (r < 0) break
                        synchronized(lock) { out += r }
                        emit("data", key, buf.copyOf(r))
                        synchronized(lock) { while (out >= LanGate.WINDOW && !over) lock.wait() }
                    }
                } catch (_: Exception) {}
                if (socks.remove(key, this)) { emit("close", key, null); kill() }
            }
            thread("lan-out") {
                try {
                    val o = s.getOutputStream()
                    while (!over) {
                        val b = queue.take(); if (b === END) break
                        o.write(b); emit("ack", key, b.size)
                    }
                } catch (_: Exception) {}
                kill()
            }
        }
        fun kill() { over = true; queue.add(END); synchronized(lock) { lock.notifyAll() }; try { s.close() } catch (_: Exception) {} }
    }

    private companion object {
        const val MAX = 80
        val END = ByteArray(0)
        fun thread(name: String, f: () -> Unit) { Thread(null, f, name, 128 * 1024).apply { isDaemon = true }.start() }
    }
}
