package oc.engine.render2d

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF

/** 頭頂泡泡與特效圖示：全部以路徑即時繪製，不使用 emoji，維持統一的手繪線條風格。 */
object Glyphs {
    const val INK = 0xFF5B4636.toInt()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()
    private val rect = RectF()

    fun heart(c: Canvas, cx: Float, cy: Float, s: Float, color: Int = 0xFFE8707A.toInt(), alpha: Int = 255) {
        path.reset()
        path.moveTo(cx, cy + s * 0.35f)
        path.cubicTo(cx - s * 0.9f, cy - s * 0.15f, cx - s * 0.45f, cy - s * 0.8f, cx, cy - s * 0.32f)
        path.cubicTo(cx + s * 0.45f, cy - s * 0.8f, cx + s * 0.9f, cy - s * 0.15f, cx, cy + s * 0.35f)
        fill.color = color; fill.alpha = alpha
        c.drawPath(path, fill)
    }

    fun bubble(c: Canvas, cx: Float, cy: Float, r: Float, tailX: Float, tailY: Float, bg: Int = 0xFFFFFDF9.toInt()) {
        fill.color = bg; fill.alpha = 245
        path.reset()
        path.moveTo(cx - r * 0.25f, cy + r * 0.8f)
        path.lineTo(tailX, tailY)
        path.lineTo(cx + r * 0.25f, cy + r * 0.85f)
        path.close()
        c.drawPath(path, fill)
        c.drawCircle(cx, cy, r, fill)
        stroke.color = INK; stroke.alpha = 70; stroke.strokeWidth = r * 0.07f
        c.drawCircle(cx, cy, r, stroke)
    }

    fun icon(c: Canvas, icon: BubbleIcon, cx: Float, cy: Float, s: Float, t: Float) {
        stroke.color = INK; stroke.alpha = 255; stroke.strokeWidth = s * 0.11f
        fill.alpha = 255
        when (icon) {
            BubbleIcon.HEART -> heart(c, cx, cy + s * 0.05f, s * 0.75f)
            BubbleIcon.ZZZ -> {
                stroke.color = 0xFF7C86B8.toInt()
                for (i in 0..1) {
                    val k = if (i == 0) 0.5f else 0.32f
                    val ox = cx - s * 0.2f + i * s * 0.42f
                    val oy = cy + s * 0.15f - i * s * 0.38f
                    path.reset(); path.moveTo(ox - s * k / 2, oy - s * k / 2); path.lineTo(ox + s * k / 2, oy - s * k / 2)
                    path.lineTo(ox - s * k / 2, oy + s * k / 2); path.lineTo(ox + s * k / 2, oy + s * k / 2)
                    c.drawPath(path, stroke)
                }
            }
            BubbleIcon.NOTE -> {
                fill.color = 0xFF7A6CC0.toInt()
                c.drawCircle(cx - s * 0.18f, cy + s * 0.25f, s * 0.17f, fill)
                stroke.color = 0xFF7A6CC0.toInt()
                c.drawLine(cx - s * 0.03f, cy + s * 0.25f, cx - s * 0.03f, cy - s * 0.38f, stroke)
                c.drawLine(cx - s * 0.03f, cy - s * 0.38f, cx + s * 0.28f, cy - s * 0.22f, stroke)
            }
            BubbleIcon.DROP -> {
                fill.color = 0xFF6FB3D9.toInt()
                path.reset(); path.moveTo(cx, cy - s * 0.42f)
                path.cubicTo(cx + s * 0.38f, cy, cx + s * 0.3f, cy + s * 0.38f, cx, cy + s * 0.38f)
                path.cubicTo(cx - s * 0.3f, cy + s * 0.38f, cx - s * 0.38f, cy, cx, cy - s * 0.42f)
                c.drawPath(path, fill)
            }
            BubbleIcon.BOWL -> {
                fill.color = 0xFFE0A15C.toInt()
                rect.set(cx - s * 0.4f, cy - s * 0.2f, cx + s * 0.4f, cy + s * 0.4f)
                c.drawArc(rect, 0f, 180f, true, fill)
                stroke.color = 0xFFB0B0B0.toInt(); stroke.strokeWidth = s * 0.07f
                c.drawLine(cx + s * 0.05f, cy - s * 0.45f, cx + s * 0.3f, cy + s * 0.05f, stroke)
                c.drawLine(cx + s * 0.18f, cy - s * 0.47f, cx + s * 0.4f, cy + s * 0.0f, stroke)
            }
            BubbleIcon.SPARKLE, BubbleIcon.STAR -> star(c, cx, cy, s * 0.42f, 0xFFF2B84B.toInt(), t)
            BubbleIcon.ANGER -> anger(c, cx, cy, s * 0.42f)
            BubbleIcon.SWEAT -> {
                fill.color = 0xFF8CC4E6.toInt()
                path.reset(); path.moveTo(cx + s * 0.1f, cy - s * 0.35f)
                path.quadTo(cx + s * 0.38f, cy + s * 0.15f, cx + s * 0.1f, cy + s * 0.3f)
                path.quadTo(cx - s * 0.2f, cy + s * 0.15f, cx + s * 0.1f, cy - s * 0.35f)
                c.drawPath(path, fill)
            }
            BubbleIcon.BOOK -> {
                fill.color = 0xFF8FB58A.toInt()
                rect.set(cx - s * 0.4f, cy - s * 0.3f, cx - s * 0.02f, cy + s * 0.3f); c.drawRoundRect(rect, s * 0.05f, s * 0.05f, fill)
                fill.color = 0xFF7FA6C9.toInt()
                rect.set(cx + s * 0.02f, cy - s * 0.3f, cx + s * 0.4f, cy + s * 0.3f); c.drawRoundRect(rect, s * 0.05f, s * 0.05f, fill)
            }
            BubbleIcon.SUN -> {
                fill.color = 0xFFF2B84B.toInt(); c.drawCircle(cx, cy, s * 0.22f, fill)
                stroke.color = 0xFFF2B84B.toInt(); stroke.strokeWidth = s * 0.08f
                for (i in 0 until 8) {
                    val a = Math.toRadians(i * 45.0 + t * 20).toFloat()
                    c.drawLine(cx + kotlin.math.cos(a) * s * 0.32f, cy + kotlin.math.sin(a) * s * 0.32f,
                        cx + kotlin.math.cos(a) * s * 0.44f, cy + kotlin.math.sin(a) * s * 0.44f, stroke)
                }
            }
            BubbleIcon.RAIN -> {
                fill.color = 0xFFB9C3CF.toInt()
                c.drawCircle(cx - s * 0.15f, cy - s * 0.05f, s * 0.2f, fill); c.drawCircle(cx + s * 0.12f, cy - s * 0.1f, s * 0.24f, fill)
                stroke.color = 0xFF6FB3D9.toInt(); stroke.strokeWidth = s * 0.07f
                for (i in -1..1) c.drawLine(cx + i * s * 0.18f, cy + s * 0.2f, cx + i * s * 0.18f - s * 0.06f, cy + s * 0.38f, stroke)
            }
            BubbleIcon.LONELY -> {
                stroke.color = INK
                for (i in 0..2) c.drawCircle(cx - s * 0.25f + i * s * 0.25f, cy, s * 0.035f, stroke)
            }
            BubbleIcon.CUP -> {
                fill.color = 0xFFE9D7C0.toInt()
                rect.set(cx - s * 0.3f, cy - s * 0.15f, cx + s * 0.2f, cy + s * 0.35f); c.drawRoundRect(rect, s * 0.08f, s * 0.08f, fill)
                stroke.color = 0xFFE9D7C0.toInt(); stroke.strokeWidth = s * 0.08f
                c.drawCircle(cx + s * 0.27f, cy + s * 0.08f, s * 0.1f, stroke)
                stroke.color = 0xFFBFAFA0.toInt(); stroke.strokeWidth = s * 0.05f
                val wob = kotlin.math.sin(t * 3f) * s * 0.04f
                c.drawLine(cx - s * 0.1f + wob, cy - s * 0.25f, cx - s * 0.05f - wob, cy - s * 0.45f, stroke)
            }
            BubbleIcon.QUESTION -> {
                stroke.color = INK
                rect.set(cx - s * 0.2f, cy - s * 0.42f, cx + s * 0.2f, cy - s * 0.02f)
                c.drawArc(rect, 180f, 230f, false, stroke)
                c.drawLine(cx + s * 0.02f, cy + s * 0.0f, cx, cy + s * 0.12f, stroke)
                fill.color = INK; c.drawCircle(cx, cy + s * 0.3f, s * 0.06f, fill)
            }
            BubbleIcon.BATH -> {
                fill.color = 0xFFBFE0F2.toInt()
                for (i in 0..2) c.drawCircle(cx - s * 0.2f + i * s * 0.2f, cy + (i % 2) * s * 0.15f - s * 0.05f, s * (0.12f + i * 0.03f), fill)
            }
        }
    }

    fun star(c: Canvas, cx: Float, cy: Float, r: Float, color: Int, t: Float = 0f) {
        path.reset()
        val rot = t * 0.6f
        for (i in 0 until 8) {
            val rr = if (i % 2 == 0) r else r * 0.38f
            val a = rot + i * Math.PI.toFloat() / 4
            val x = cx + kotlin.math.cos(a) * rr
            val y = cy + kotlin.math.sin(a) * rr
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        fill.color = color; fill.alpha = 255
        c.drawPath(path, fill)
    }

    fun anger(c: Canvas, cx: Float, cy: Float, r: Float) {
        stroke.color = 0xFFD9534F.toInt(); stroke.strokeWidth = r * 0.28f
        for (q in 0 until 4) {
            val sx = if (q % 2 == 0) -1 else 1
            val sy = if (q < 2) -1 else 1
            path.reset()
            path.moveTo(cx + sx * r * 0.25f, cy + sy * r * 0.95f)
            path.quadTo(cx + sx * r * 0.25f, cy + sy * r * 0.25f, cx + sx * r * 0.95f, cy + sy * r * 0.25f)
            c.drawPath(path, stroke)
        }
    }
}
