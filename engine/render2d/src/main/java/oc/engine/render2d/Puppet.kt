package oc.engine.render2d

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * 自動偶動畫（C.9 L0/L1）：只用一張立繪，以網格變形產生呼吸、走路、坐、躺、睡、
 * 吃東西點頭、尾巴與耳朵擺動、眨眼與情緒表情。任何 OC 都能「動起來」。
 */
class PuppetRenderer {
    private val cols = 18
    private val rows = 16
    private val verts = FloatArray((cols + 1) * (rows + 1) * 2)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF3A2A20.toInt() }
    private val lid = Paint(Paint.ANTI_ALIAS_FLAG)
    private val lidLine = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; color = 0xFF5A3324.toInt()
    }
    private val blushPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x66F08C8C }
    private val tmp = FloatArray(2)
    private val rect = RectF()
    private val path = Path()

    /** 本幀的變形參數。 */
    private class Params {
        var sx = 1f; var sy = 1f; var hop = 0f; var tilt = 0f; var shakeX = 0f
        var head = 0f; var swayMul = 1f; var swayFreqMul = 1f
        var eyes = Eyes.OPEN
        var t = 0f
    }

    enum class Eyes { OPEN, BLINK, CLOSED_SLEEP, HAPPY, HALF }

    private val p = Params()

    /**
     * 在世界座標（dp）中繪製角色。回傳角色在世界座標中的包圍框，供點擊判定。
     * @param footX 腳底在世界座標的 x
     * @param footY 腳底在世界座標的 y（未含 lift）
     */
    fun draw(c: Canvas, asset: PuppetAsset, v: CharacterView, timeSec: Float, footX: Float, footY: Float, bounds: RectF) {
        val s = asset.spec
        val laneScale = SceneMetrics.laneScale(v.lane)
        val k = s.heightDp / s.imageHeight * laneScale // dp / 影像像素
        val seed = (v.id.hashCode() and 0xFFFF) / 65535f * 10f
        val t = timeSec + seed
        computeParams(v, t)

        // 影子
        val shadowW = s.imageWidth * k * 0.36f * p.sx
        shadow.alpha = if (v.liftDp > 0f) 20 else 46
        rect.set(footX - shadowW, footY - 5f, footX + shadowW, footY + 5f)
        c.drawOval(rect, shadow)

        // 網格變形
        var i = 0
        for (r in 0..rows) {
            val y = s.imageHeight * r / rows
            for (col in 0..cols) {
                val x = s.imageWidth * col / cols
                deform(s, x, y, tmp)
                verts[i++] = tmp[0]; verts[i++] = tmp[1]
            }
        }

        c.save()
        c.translate(footX, footY - v.liftDp)
        val mirror = v.facing != 0 && v.facing != s.naturalFacing
        c.scale(if (mirror) -k else k, k)
        c.translate(-s.feetX, -s.feetY)
        c.drawBitmapMesh(asset.bitmap, cols, rows, verts, 0, null, 0, paint)
        drawEyes(c, asset)
        if (v.blush || v.reaction == ReactionView.SHY) drawBlush(c, asset)
        c.restore()

        // 包圍框（世界座標）
        val w = s.imageWidth * k
        val left = footX - (if (mirror) (s.imageWidth - s.feetX) else s.feetX) * k
        bounds.set(left, footY - v.liftDp - s.feetY * k * p.sy - p.hop * k, left + w, footY - v.liftDp + 4f)
    }

    /** 頭頂錨點在世界座標中的位置（泡泡用）。 */
    fun headPoint(asset: PuppetAsset, v: CharacterView, footX: Float, footY: Float, out: FloatArray) {
        val s = asset.spec
        val k = s.heightDp / s.imageHeight * SceneMetrics.laneScale(v.lane)
        deform(s, s.headX, s.headY, tmp)
        val mirror = v.facing != 0 && v.facing != s.naturalFacing
        val dx = (tmp[0] - s.feetX) * k
        out[0] = footX + if (mirror) -dx else dx
        out[1] = footY - v.liftDp + (tmp[1] - s.feetY) * k
    }

    private fun computeParams(v: CharacterView, t: Float) {
        p.sx = 1f; p.sy = 1f; p.hop = 0f; p.tilt = 0f; p.shakeX = 0f; p.head = 0f
        p.swayMul = 1f; p.swayFreqMul = 1f; p.t = t
        val breathFreq: Float
        var breathAmp: Float
        val pose = if (v.moving) "walk" else v.pose
        when (pose) {
            "walk" -> {
                val ph = t * 2f * PI.toFloat() * 1.9f
                p.hop = abs(sin(ph)) * 12f
                p.tilt = sin(ph) * 2.5f
                p.swayFreqMul = 2f; breathAmp = 0.006f; breathFreq = 0.5f
            }
            "sit" -> { p.sy = 0.95f; p.sx = 1.02f; breathAmp = 0.012f; breathFreq = 0.3f }
            "sleep" -> { p.sy = 0.8f; p.sx = 1.07f; p.swayMul = 0.25f; p.swayFreqMul = 0.4f; breathAmp = 0.024f; breathFreq = 0.18f; p.head = -6f }
            "lie" -> { p.sy = 0.84f; p.sx = 1.06f; p.swayMul = 0.6f; breathAmp = 0.018f; breathFreq = 0.22f; p.head = -3f }
            "eat", "drink" -> {
                p.head = -9f * max(0f, sin(t * 2f * PI.toFloat() * 1.1f)); breathAmp = 0.01f; breathFreq = 0.3f
            }
            "read", "work", "cook" -> {
                p.head = -4f + 2f * sin(t * 2f * PI.toFloat() * 0.4f); breathAmp = 0.01f; breathFreq = 0.28f
            }
            "talk" -> { p.head = 3f * sin(t * 2f * PI.toFloat() * 2.2f); breathAmp = 0.012f; breathFreq = 0.35f }
            "play", "dance" -> {
                val ph = t * 2f * PI.toFloat() * 2.3f
                p.hop = abs(sin(ph)) * 18f; p.tilt = sin(ph * 0.5f) * 7f
                p.swayFreqMul = 2.6f; p.swayMul = 1.6f; breathAmp = 0.01f; breathFreq = 0.6f
            }
            "stretch" -> {
                val e = (sin(t * 2f * PI.toFloat() * 0.35f) + 1f) / 2f
                p.sx = 1f + 0.1f * e; p.sy = 1f - 0.1f * e; breathAmp = 0.006f; breathFreq = 0.3f
            }
            else -> { breathAmp = 0.012f; breathFreq = 0.32f }
        }
        val breath = sin(t * 2f * PI.toFloat() * breathFreq)
        p.sy *= 1f + breathAmp * breath
        p.sx *= 1f - breathAmp * 0.5f * breath

        when (v.reaction) {
            ReactionView.HAPPY -> {
                val ph = t * 2f * PI.toFloat() * 3f
                p.hop = max(p.hop, abs(sin(ph)) * 10f); p.swayFreqMul = 3f; p.swayMul = 1.8f
            }
            ReactionView.SHY -> { p.sy *= 0.95f; p.head = -5f }
            ReactionView.ANNOYED -> p.shakeX = sin(t * 2f * PI.toFloat() * 9f) * 5f
            ReactionView.SLEEPY, ReactionView.NONE -> Unit
        }

        val blinkPhase = (t * 0.27f) % 1f
        p.eyes = when {
            v.pose == "sleep" && !v.moving -> Eyes.CLOSED_SLEEP
            v.reaction == ReactionView.HAPPY || v.reaction == ReactionView.SLEEPY -> Eyes.HAPPY
            v.pose == "lie" -> if (blinkPhase < 0.5f) Eyes.HALF else Eyes.OPEN
            blinkPhase < 0.035f -> Eyes.BLINK
            else -> Eyes.OPEN
        }
    }

    private fun smooth(e: Float): Float { val x = e.coerceIn(0f, 1f); return x * x * (3 - 2 * x) }

    /** 單一點的變形：區域擺動 → 頭部點頭 → 擠壓伸展 → 傾斜 → 跳躍。 */
    private fun deform(s: AppearanceSpec, x: Float, y: Float, out: FloatArray) {
        var px = x
        var py = y
        for (sw in s.sway) {
            val w = smooth((x - sw.minX) / 60f) * smooth((sw.maxX - x) / 60f) * smooth((sw.maxY - y) / 60f)
            if (w <= 0f) continue
            val ang = Math.toRadians((sw.amplitudeDeg * p.swayMul * sin(p.t * 2f * PI.toFloat() * sw.frequencyHz * p.swayFreqMul) * w).toDouble()).toFloat()
            val dx = px - sw.pivotX; val dy = py - sw.pivotY
            px = sw.pivotX + dx * cos(ang) - dy * sin(ang)
            py = sw.pivotY + dx * sin(ang) + dy * cos(ang)
        }
        val hy = s.headMaxY
        if (p.head != 0f && hy != null) {
            // 正面立繪：頭部上下輕點
            val w = smooth((hy - y) / (s.imageHeight * 0.12f))
            py -= p.head * 1.4f * w
        }
        val hm = s.headMaxX
        if (p.head != 0f && hm != null && hy == null) {
            val w = smooth((hm - x) / 90f)
            if (w > 0f) {
                // 頭在原圖的朝向那一側；朝左時正角度＝往下點頭。
                val ang = Math.toRadians((p.head * w * -s.naturalFacing).toDouble()).toFloat()
                val dx = px - s.headPivotX; val dy = py - s.headPivotY
                px = s.headPivotX + dx * cos(ang) - dy * sin(ang)
                py = s.headPivotY + dx * sin(ang) + dy * cos(ang)
            }
        }
        px = s.feetX + (px - s.feetX) * p.sx
        py = s.feetY + (py - s.feetY) * p.sy
        if (p.tilt != 0f) {
            val ang = Math.toRadians(p.tilt.toDouble()).toFloat()
            val dx = px - s.feetX; val dy = py - s.feetY
            px = s.feetX + dx * cos(ang) - dy * sin(ang)
            py = s.feetY + dx * sin(ang) + dy * cos(ang)
        }
        out[0] = px + p.shakeX
        out[1] = py - p.hop
    }

    private fun drawEyes(c: Canvas, asset: PuppetAsset) {
        if (p.eyes == Eyes.OPEN) return
        val s = asset.spec
        s.eyes.forEachIndexed { i, e ->
            deform(s, e.x, e.y, tmp)
            val cx = tmp[0]; val cy = tmp[1]
            val rx = e.rx * 1.12f * p.sx
            val ry = e.ry * 1.1f * min(1f, p.sy)
            lid.color = asset.lidColors[i]
            lidLine.strokeWidth = max(3f, e.rx * 0.28f)
            when (p.eyes) {
                Eyes.HALF -> {
                    rect.set(cx - rx, cy - ry, cx + rx, cy + ry * 0.05f)
                    c.drawOval(rect, lid)
                    c.drawLine(cx - rx * 0.85f, cy, cx + rx * 0.85f, cy, lidLine)
                }
                Eyes.OPEN -> Unit
                else -> {
                    rect.set(cx - rx, cy - ry, cx + rx, cy + ry)
                    c.drawOval(rect, lid)
                    path.reset()
                    if (p.eyes == Eyes.HAPPY) {
                        path.moveTo(cx - rx * 0.75f, cy + ry * 0.15f)
                        path.quadTo(cx, cy - ry * 0.7f, cx + rx * 0.75f, cy + ry * 0.15f)
                    } else {
                        path.moveTo(cx - rx * 0.8f, cy - ry * 0.05f)
                        path.quadTo(cx, cy + ry * 0.55f, cx + rx * 0.8f, cy - ry * 0.05f)
                    }
                    c.drawPath(path, lidLine)
                }
            }
        }
    }

    private fun drawBlush(c: Canvas, asset: PuppetAsset) {
        val s = asset.spec
        s.eyes.forEach { e ->
            deform(s, e.x, e.y + e.ry * 1.9f, tmp)
            rect.set(tmp[0] - e.rx * 1.2f, tmp[1] - e.ry * 0.45f, tmp[0] + e.rx * 1.2f, tmp[1] + e.ry * 0.45f)
            c.drawOval(rect, blushPaint)
        }
    }
}
