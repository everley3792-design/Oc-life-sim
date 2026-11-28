package oc.lifesim

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import oc.engine.render2d.ImageOps
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

/** 匯入中的角色外觀草稿（C.9：L0 單張圖即可，L1 再標眼睛、尾巴）。 */
data class ImportDraft(
    val source: Bitmap,
    val hadTransparency: Boolean,
    val removeBackground: Boolean,
    val tolerance: Int,
    val image: Bitmap,
    val feetX: Float, val feetY: Float,
    val headX: Float, val headY: Float,
    /** -1 臉朝左、1 臉朝右、0 正面。 */
    val facing: Int = -1,
    val eyes: List<Pair<Float, Float>> = emptyList(),
    val eyeSize: Float = 0.035f,
    val tail: Pair<Float, Float>? = null,
    val heightDp: Float = 130f,
)

object Importer {
    const val MAX_HEIGHT = 640
    private const val MAX_DECODE = 1600

    /** 解碼（GIF／動畫 WebP 取第一幀），限制尺寸，避免超大圖片造成記憶體問題（§30.6）。 */
    fun decode(resolver: ContentResolver, uri: Uri): Bitmap {
        val src = ImageDecoder.createSource(resolver, uri)
        return ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.isMutableRequired = false
            val longest = max(info.size.width, info.size.height)
            if (longest > MAX_DECODE) {
                val k = MAX_DECODE.toFloat() / longest
                decoder.setTargetSize((info.size.width * k).roundToInt(), (info.size.height * k).roundToInt())
            }
        }.copy(Bitmap.Config.ARGB_8888, false)
    }

    fun prepare(source: Bitmap, removeBackground: Boolean? = null, tolerance: Int = 28): ImportDraft {
        val w = source.width; val h = source.height
        val px = IntArray(w * h).also { source.getPixels(it, 0, w, 0, 0, w, h) }
        val transparent = ImageOps.borderTransparency(px, w, h) > 0.5f
        val doRemove = removeBackground ?: !transparent
        val cleaned = if (doRemove) ImageOps.removeBackground(px, w, h, tolerance) else px
        val b = ImageOps.opaqueBounds(cleaned, w, h, pad = 6) ?: ImageOps.Bounds(0, 0, w, h)
        val cropped = ImageOps.crop(cleaned, w, b)
        var bmp = Bitmap.createBitmap(cropped, b.width, b.height, Bitmap.Config.ARGB_8888)
        if (bmp.height > MAX_HEIGHT) {
            bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * MAX_HEIGHT.toFloat() / bmp.height).roundToInt().coerceAtLeast(1), MAX_HEIGHT, true)
        }
        val fw = bmp.width; val fh = bmp.height
        val fpx = IntArray(fw * fh).also { bmp.getPixels(it, 0, fw, 0, 0, fw, fh) }
        val a = ImageOps.autoAnchors(fpx, fw, fh)
        return ImportDraft(source, transparent, doRemove, tolerance, bmp, a.feetX, a.feetY, a.headX, a.headY)
    }

    /** 產生 appearance.json（引擎的 AppearanceSpec 格式）。 */
    fun appearanceJson(id: String, d: ImportDraft): String {
        val w = d.image.width.toFloat(); val h = d.image.height.toFloat()
        val o = JSONObject()
        o.put("id", id)
        o.put("level", if (d.eyes.isNotEmpty()) 1 else 0)
        o.put("image", "full.png")
        o.put("imageWidth", w.toDouble()); o.put("imageHeight", h.toDouble())
        o.put("heightDp", d.heightDp.toDouble())
        o.put("naturalFacing", if (d.facing == 1) 1 else -1)
        o.put("anchors", JSONObject().apply {
            put("feet", JSONArray(listOf(d.feetX.toDouble(), d.feetY.toDouble())))
            put("head", JSONArray(listOf(d.headX.toDouble(), d.headY.toDouble())))
        })
        val ry = h * d.eyeSize
        o.put("eyes", JSONArray(d.eyes.map { (x, y) ->
            JSONObject().apply {
                put("x", x.toDouble()); put("y", y.toDouble()); put("rx", (ry * 0.8f).toDouble()); put("ry", ry.toDouble())
                put("lidSample", JSONArray(listOf(x.toDouble(), (y - ry * 1.7f).coerceAtLeast(0f).toDouble())))
            }
        }))
        d.tail?.let { (tx, ty) ->
            val tailRight = tx >= d.feetX
            o.put("sway", JSONArray(listOf(JSONObject().apply {
                put("name", "tail"); put("pivot", JSONArray(listOf(tx.toDouble(), ty.toDouble())))
                put("minX", (if (tailRight) tx - 30f else 0f).toDouble())
                put("maxX", (if (tailRight) w else tx + 30f).toDouble())
                put("maxY", (ty + 50f).toDouble())
                put("amplitudeDeg", 7.0); put("frequencyHz", 0.55)
            })))
        }
        // 正面或任意立繪都適用的頭部區域：頭頂到身高約 38% 的位置
        val headSpan = (d.feetY - d.headY).coerceAtLeast(1f)
        o.put("headRegion", JSONObject().apply {
            put("maxY", (d.headY + headSpan * 0.38f).toDouble())
            put("pivot", JSONArray(listOf(d.headX.toDouble(), (d.headY + headSpan * 0.45f).toDouble())))
        })
        return o.toString(2)
    }
}
