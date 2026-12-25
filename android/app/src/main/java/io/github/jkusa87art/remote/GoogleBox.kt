package io.github.jkusa87art.remote

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.security.KeyStore
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** "Moje komputery": połączenia z Google i przechowywanie klucza sieci (Android Keystore). */
object GoogleBox {
    private val ok = Regex("^https://(oauth2|www)\\.googleapis\\.com/(token|device/code|(upload/)?drive/v3/files([/?]|$)).*")
    private val http = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).followRedirects(false).build()
    private const val ALIAS = "paker-account"

    fun allowed(url: String) = ok.matches(url)

    fun call(method: String, url: String, headers: String, body: String?, done: (Int, String) -> Unit) {
        try {
            val b = Request.Builder().url(url)
            val h = JSONObject(headers)
            var type: String? = null
            for (k in h.keys()) if (k.equals("Content-Type", true)) type = h.getString(k) else b.header(k, h.getString(k))
            // bajty zamiast tekstu: OkHttp nie dopisuje wtedy charset do Content-Type
            val data = (body ?: "").toByteArray(Charsets.UTF_8).toRequestBody(type?.toMediaTypeOrNull())
            b.method(method, if (method == "POST" || method == "PATCH") data else null)
            http.newCall(b.build()).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) = done(0, "")
                override fun onResponse(call: Call, response: Response) { response.use { r -> done(r.code, try { r.body?.string() ?: "" } catch (e: IOException) { "" }) } }
            })
        } catch (e: Exception) { done(0, "") }
    }

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        g.init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        return g.generateKey()
    }

    fun secret(op: String, v: String): String = try {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        if (op == "enc") {
            c.init(Cipher.ENCRYPT_MODE, key())
            Base64.encodeToString(c.iv + c.doFinal(v.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        } else {
            val b = Base64.decode(v, Base64.NO_WRAP)
            c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12))
            String(c.doFinal(b, 12, b.size - 12), Charsets.UTF_8)
        }
    } catch (e: Exception) { "" }
}
