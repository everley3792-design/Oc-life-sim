package oc.engine.render2d

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.json.JSONObject

data class EyeSpec(val x: Float, val y: Float, val rx: Float, val ry: Float, val lidX: Float, val lidY: Float)

data class SwaySpec(
    val name: String, val pivotX: Float, val pivotY: Float,
    val minX: Float, val maxX: Float, val maxY: Float,
    val amplitudeDeg: Float, val frequencyHz: Float,
)

/** 外觀規格（C.9）。L0 只需要圖與腳底錨點；其餘欄位越完整，動作越細緻。 */
data class AppearanceSpec(
    val id: String,
    val image: String = "full.webp",
    val imageWidth: Float,
    val imageHeight: Float,
    val heightDp: Float,
    val naturalFacing: Int,
    val feetX: Float, val feetY: Float,
    val headX: Float, val headY: Float,
    val mouthX: Float, val mouthY: Float,
    val eyes: List<EyeSpec>,
    val sway: List<SwaySpec>,
    val headMaxX: Float?, val headPivotX: Float, val headPivotY: Float,
    /** 正面立繪用：頭部＝這個高度以上的區域，點頭改為上下位移。 */
    val headMaxY: Float? = null,
) {
    companion object {
        fun parse(text: String): AppearanceSpec {
            val o = JSONObject(text)
            val a = o.getJSONObject("anchors")
            fun pt(obj: JSONObject, k: String, defX: Float, defY: Float): Pair<Float, Float> =
                obj.optJSONArray(k)?.let { it.getDouble(0).toFloat() to it.getDouble(1).toFloat() } ?: (defX to defY)
            val w = o.getDouble("imageWidth").toFloat()
            val h = o.getDouble("imageHeight").toFloat()
            val feet = pt(a, "feet", w / 2, h)
            val head = pt(a, "head", w / 2, 0f)
            val mouth = pt(a, "mouth", head.first, head.second + h * 0.3f)
            val eyes = o.optJSONArray("eyes")?.let { arr ->
                (0 until arr.length()).map { i ->
                    val e = arr.getJSONObject(i)
                    val lid = e.optJSONArray("lidSample")
                    EyeSpec(
                        e.getDouble("x").toFloat(), e.getDouble("y").toFloat(), e.getDouble("rx").toFloat(), e.getDouble("ry").toFloat(),
                        lid?.getDouble(0)?.toFloat() ?: e.getDouble("x").toFloat(),
                        lid?.getDouble(1)?.toFloat() ?: (e.getDouble("y") - e.getDouble("ry") * 1.6).toFloat(),
                    )
                }
            }.orEmpty()
            val sway = o.optJSONArray("sway")?.let { arr ->
                (0 until arr.length()).map { i ->
                    val s = arr.getJSONObject(i)
                    val p = s.getJSONArray("pivot")
                    SwaySpec(
                        s.getString("name"), p.getDouble(0).toFloat(), p.getDouble(1).toFloat(),
                        s.optDouble("minX", 0.0).toFloat(), s.optDouble("maxX", w.toDouble()).toFloat(), s.optDouble("maxY", h.toDouble()).toFloat(),
                        s.optDouble("amplitudeDeg", 5.0).toFloat(), s.optDouble("frequencyHz", 0.5).toFloat(),
                    )
                }
            }.orEmpty()
            val headRegion = o.optJSONObject("headRegion")
            val headPivot = headRegion?.let { pt(it, "pivot", w / 2, h * 0.6f) } ?: (w / 2 to h * 0.6f)
            return AppearanceSpec(
                id = o.getString("id"), image = o.optString("image", "full.webp"), imageWidth = w, imageHeight = h,
                heightDp = o.optDouble("heightDp", 150.0).toFloat(), naturalFacing = o.optInt("naturalFacing", -1),
                feetX = feet.first, feetY = feet.second, headX = head.first, headY = head.second,
                mouthX = mouth.first, mouthY = mouth.second, eyes = eyes, sway = sway,
                headMaxX = headRegion?.optDouble("maxX")?.takeIf { !it.isNaN() }?.toFloat(),
                headPivotX = headPivot.first, headPivotY = headPivot.second,
                headMaxY = headRegion?.optDouble("maxY")?.takeIf { !it.isNaN() }?.toFloat(),
            )
        }
    }
}

class PuppetAsset(val bitmap: Bitmap, val spec: AppearanceSpec) {
    /** 從原圖取樣的眼皮顏色（閉眼、眨眼時覆蓋眼睛）。 */
    val lidColors: IntArray = spec.eyes.map { e ->
        val x = e.lidX.toInt().coerceIn(0, bitmap.width - 1)
        val y = e.lidY.toInt().coerceIn(0, bitmap.height - 1)
        bitmap.getPixel(x, y) or (0xFF shl 24)
    }.toIntArray()
}

/** 從 characters/<id>/ 載入外觀，帶快取。來源可以是 App 的 assets 或工坊匯入的檔案。 */
class AppearanceLibrary(private val open: (String) -> java.io.InputStream) {
    constructor(assets: AssetManager) : this({ path -> assets.open(path) })

    private val cache = HashMap<String, PuppetAsset?>()

    /** 重新匯入或編輯外觀後清掉快取。 */
    fun invalidate(id: String) { cache.remove(id) }

    fun get(id: String): PuppetAsset? = cache.getOrPut(id) {
        runCatching {
            val spec = AppearanceSpec.parse(open("characters/$id/appearance.json").bufferedReader().use { it.readText() })
            val bmp = open("characters/$id/${spec.image}").use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 })
            } ?: return@runCatching null
            PuppetAsset(bmp, spec)
        }.getOrNull()
    }
}
