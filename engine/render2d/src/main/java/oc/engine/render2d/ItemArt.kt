package oc.engine.render2d

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF

/** 物品圖示（程式繪製的佔位美術；之後可換成工坊手繪圖）。座標以 (cx, cy) 為中心、s 為邊長。 */
object ItemArt {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val r = RectF()
    private val path = Path()

    private fun ink(w: Float, color: Int = 0xFF6E5646.toInt()) { line.color = color; line.strokeWidth = w; line.alpha = 220 }

    fun draw(c: Canvas, art: String, cx: Float, cy: Float, s: Float) {
        val u = s / 24f
        when (art) {
            "cinnamon_bun" -> {
                fill.color = 0xFFE3A869.toInt(); c.drawCircle(cx, cy, 9f * u, fill)
                ink(1.8f * u, 0xFFA8693A.toInt())
                path.reset()
                var a = 0.0; var rad = 0.6f
                path.moveTo(cx, cy)
                while (a < Math.PI * 5) { a += 0.3; rad += 0.12f; path.lineTo(cx + (Math.cos(a) * rad * u).toFloat(), cy + (Math.sin(a) * rad * u).toFloat()) }
                c.drawPath(path, line)
                fill.color = 0xCCFFF6E8.toInt(); c.drawCircle(cx - 3f * u, cy - 3f * u, 1.6f * u, fill)
            }
            "cake" -> {
                fill.color = 0xFFFFF4E6.toInt(); r.set(cx - 8f * u, cy - 3f * u, cx + 8f * u, cy + 8f * u); c.drawRoundRect(r, 2f * u, 2f * u, fill)
                fill.color = 0xFFF2B8C2.toInt(); c.drawRect(cx - 8f * u, cy + 1f * u, cx + 8f * u, cy + 3f * u, fill)
                fill.color = 0xFFE4505E.toInt(); c.drawCircle(cx, cy - 6f * u, 3.4f * u, fill)
                ink(1.2f * u); r.set(cx - 8f * u, cy - 3f * u, cx + 8f * u, cy + 8f * u); c.drawRoundRect(r, 2f * u, 2f * u, line)
            }
            "cookie" -> {
                fill.color = 0xFFE5B877.toInt(); c.drawCircle(cx, cy, 8.5f * u, fill)
                fill.color = 0xFF7A4B2E.toInt()
                listOf(-3f to -3f, 3f to -1f, -1f to 3f, 4f to 4f).forEach { (dx, dy) -> c.drawCircle(cx + dx * u, cy + dy * u, 1.3f * u, fill) }
            }
            "apple" -> {
                fill.color = 0xFFE05A50.toInt(); c.drawCircle(cx - 3f * u, cy + 1.5f * u, 6.5f * u, fill); c.drawCircle(cx + 3f * u, cy + 1.5f * u, 6.5f * u, fill)
                ink(1.6f * u, 0xFF6E5646.toInt()); c.drawLine(cx, cy - 5f * u, cx + 1f * u, cy - 9f * u, line)
                fill.color = 0xFF7FAE7A.toInt(); r.set(cx + 1f * u, cy - 10f * u, cx + 7f * u, cy - 6f * u); c.drawOval(r, fill)
            }
            "milk" -> {
                fill.color = 0xFFFDFDFB.toInt(); r.set(cx - 5f * u, cy - 6f * u, cx + 5f * u, cy + 9f * u); c.drawRoundRect(r, 3f * u, 3f * u, fill)
                fill.color = 0xFF7FB3D9.toInt(); c.drawRect(cx - 5f * u, cy, cx + 5f * u, cy + 4f * u, fill)
                fill.color = 0xFF7FB3D9.toInt(); r.set(cx - 3f * u, cy - 10f * u, cx + 3f * u, cy - 6f * u); c.drawRect(r, fill)
                ink(1.2f * u); r.set(cx - 5f * u, cy - 6f * u, cx + 5f * u, cy + 9f * u); c.drawRoundRect(r, 3f * u, 3f * u, line)
            }
            "tea" -> {
                fill.color = 0xFFA4B98A.toInt(); r.set(cx - 7f * u, cy - 3f * u, cx + 5f * u, cy + 8f * u); c.drawRoundRect(r, 3f * u, 3f * u, fill)
                ink(1.8f * u, 0xFFA4B98A.toInt()); c.drawCircle(cx + 7f * u, cy + 2f * u, 2.6f * u, line)
                ink(1.2f * u, 0xFFBFB2A3.toInt()); c.drawLine(cx - 2f * u, cy - 6f * u, cx, cy - 10f * u, line); c.drawLine(cx + 2f * u, cy - 6f * u, cx + 3f * u, cy - 10f * u, line)
            }
            "flower" -> {
                ink(1.6f * u, 0xFF7FAE7A.toInt()); c.drawLine(cx, cy + 2f * u, cx, cy + 10f * u, line)
                fill.color = 0xFFFFFFFF.toInt()
                for (i in 0 until 5) {
                    val a = i * 2 * Math.PI / 5
                    c.drawCircle(cx + (Math.cos(a) * 4.5 * u).toFloat(), cy - 2f * u + (Math.sin(a) * 4.5 * u).toFloat(), 3.4f * u, fill)
                }
                fill.color = 0xFFF2C14B.toInt(); c.drawCircle(cx, cy - 2f * u, 2.6f * u, fill)
            }
            "ribbon" -> {
                fill.color = 0xFFE88AA0.toInt()
                path.reset(); path.moveTo(cx, cy); path.lineTo(cx - 9f * u, cy - 6f * u); path.lineTo(cx - 9f * u, cy + 6f * u); path.close(); c.drawPath(path, fill)
                path.reset(); path.moveTo(cx, cy); path.lineTo(cx + 9f * u, cy - 6f * u); path.lineTo(cx + 9f * u, cy + 6f * u); path.close(); c.drawPath(path, fill)
                fill.color = 0xFFD06C86.toInt(); c.drawCircle(cx, cy, 2.6f * u, fill)
            }
            "yarn" -> {
                fill.color = 0xFF9DB7E0.toInt(); c.drawCircle(cx, cy, 8.5f * u, fill)
                ink(1.1f * u, 0xFF7A95C2.toInt())
                for (i in -2..2) { r.set(cx - 8f * u, cy - 8f * u + i * 1.5f * u, cx + 8f * u, cy + 8f * u + i * 1.5f * u); c.drawArc(r, 200f + i * 15, 120f, false, line) }
                c.drawLine(cx + 7f * u, cy + 4f * u, cx + 11f * u, cy + 9f * u, line)
            }
            "shell" -> {
                fill.color = 0xFFF6D3C3.toInt()
                path.reset(); path.moveTo(cx, cy + 7f * u); path.lineTo(cx - 9f * u, cy - 3f * u)
                path.quadTo(cx, cy - 12f * u, cx + 9f * u, cy - 3f * u); path.close(); c.drawPath(path, fill)
                ink(1.1f * u, 0xFFD9A58F.toInt())
                for (i in -2..2) c.drawLine(cx, cy + 7f * u, cx + i * 3.5f * u, cy - 7f * u, line)
            }
            else -> { fill.color = 0xFFD8C8B4.toInt(); c.drawCircle(cx, cy, 8f * u, fill) }
        }
    }
}
