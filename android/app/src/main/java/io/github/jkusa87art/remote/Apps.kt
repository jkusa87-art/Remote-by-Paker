package io.github.jkusa87art.remote

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/** Lista zainstalowanych aplikacji, odinstalowanie (z potwierdzeniem systemu) i akcje systemowe. */
object Apps {
    fun list(ctx: Context): JSONArray {
        val pm = ctx.packageManager
        val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val tv = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER)
        val seen = HashSet<String>()
        val out = ArrayList<JSONObject>()
        for (ri in pm.queryIntentActivities(main, 0) + pm.queryIntentActivities(tv, 0)) {
            val ai = ri.activityInfo.applicationInfo
            if (!seen.add(ai.packageName) || ai.packageName == ctx.packageName) continue
            if ((ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0 && (ai.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0) continue
            val ver = try { if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(ai.packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0)).versionName else @Suppress("DEPRECATION") pm.getPackageInfo(ai.packageName, 0).versionName } catch (_: Exception) { "" }
            out.add(JSONObject().put("id", ai.packageName).put("name", ai.loadLabel(pm).toString()).put("ver", ver ?: "").put("pub", ai.packageName))
        }
        out.sortBy { it.optString("name").lowercase() }
        return JSONArray(out)
    }

    fun uninstall(ctx: Context, pkg: String): Boolean = try {
        (InputService.instance ?: ctx).startActivity(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
    } catch (_: Exception) { false }

    fun action(ctx: Context, a: String): Boolean = try {
        when (a) {
            "settings" -> { (InputService.instance ?: ctx).startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true }
            "lock" -> { val s = InputService.instance; if (s != null && Build.VERSION.SDK_INT >= 28) s.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN) else false }
            else -> false
        }
    } catch (_: Exception) { false }
}
