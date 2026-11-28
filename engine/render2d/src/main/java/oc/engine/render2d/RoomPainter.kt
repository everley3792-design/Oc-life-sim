package oc.engine.render2d

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * 「午後紙箱劇場」風格的程式繪製場景（C.8）。所有家具都是佔位美術，
 * 介面固定為 (art 鍵, 寬度, 狀態)，之後可逐件換成手繪素材而不動渲染流程。
 */
class RoomPainter {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
    }
    private val tint = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.MULTIPLY) }
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.SCREEN) }
    private val r = RectF()
    private val path = Path()

    private val ink = 0xFF6E5646.toInt()

    private fun outline(width: Float = 2.2f, color: Int = ink, alpha: Int = 200) {
        line.color = color; line.alpha = alpha; line.strokeWidth = width
    }

    private fun rr(c: Canvas, l: Float, t: Float, rgt: Float, b: Float, rad: Float, color: Int, stroke: Boolean = true) {
        r.set(l, t, rgt, b)
        fill.color = color; fill.shader = null
        c.drawRoundRect(r, rad, rad, fill)
        if (stroke) { outline(); c.drawRoundRect(r, rad, rad, line) }
    }

    // ───────────────────────────── 房屋 ─────────────────────────────

    fun house(c: Canvas, rooms: List<RoomView>, timeSec: Float) {
        val x0 = rooms.minOf { it.x0 }
        val x1 = rooms.maxOf { it.x0 + it.width }
        // 屋頂
        path.reset()
        path.moveTo(x0 - 18f, 0f)
        path.lineTo(x0 + 40f, -SceneMetrics.ROOF_HEIGHT)
        path.lineTo(x1 - 40f, -SceneMetrics.ROOF_HEIGHT)
        path.lineTo(x1 + 18f, 0f)
        path.close()
        fill.shader = null; fill.color = 0xFFC9826B.toInt()
        c.drawPath(path, fill)
        outline(3f); c.drawPath(path, line)
        line.alpha = 60; line.strokeWidth = 2f
        var x = x0 + 30f
        while (x < x1 - 30f) { c.drawLine(x, -SceneMetrics.ROOF_HEIGHT + 10f, x - 10f, -6f, line); x += 34f }

        for (room in rooms) wall(c, room)
        // 地基
        rr(c, x0 - 10f, SceneMetrics.ROOM_HEIGHT, x1 + 10f, SceneMetrics.ROOM_HEIGHT + SceneMetrics.GROUND_HEIGHT, 6f, 0xFFB79C86.toInt())
        // 房間之間的隔牆：垂直於畫面的牆只看得到側邊
        for (room in rooms.drop(1)) {
            fill.shader = LinearGradient(room.x0 - 4f, 0f, room.x0 + 4f, 0f, 0x22000000, 0x00000000, Shader.TileMode.CLAMP)
            c.drawRect(room.x0 - 4f, 0f, room.x0 + 10f, SceneMetrics.FLOOR_TOP, fill)
            fill.shader = null
            outline(1.6f, ink, 90); c.drawLine(room.x0, 0f, room.x0, SceneMetrics.FLOOR_TOP, line)
        }
        // 外框
        outline(5f); r.set(x0, 0f, x1, SceneMetrics.ROOM_HEIGHT); c.drawRect(r, line)
    }

    private fun wall(c: Canvas, room: RoomView) {
        val (wallC, patC) = when (room.wallpaper) {
            "peach" -> 0xFFF3DAC8.toInt() to 0xFFEACBB5.toInt()
            "mint" -> 0xFFDDEBDF.toInt() to 0xFFCCDFD1.toInt()
            "sky" -> 0xFFD9E7F1.toInt() to 0xFFC8DAE8.toInt()
            "lavender" -> 0xFFE6DEF0.toInt() to 0xFFD8CDE6.toInt()
            "sage" -> 0xFFE2E8D6.toInt() to 0xFFD3DCC4.toInt()
            else -> 0xFFF4E9D5.toInt() to 0xFFE9DABF.toInt()
        }
        val (floorC, floorL) = when (room.floor) {
            "wood_light" -> 0xFFDDB890.toInt() to 0xFFC79E72.toInt()
            "tile_cream" -> 0xFFEDE3D1.toInt() to 0xFFD8CAB1.toInt()
            "tile_blue" -> 0xFFD3E0EA.toInt() to 0xFFB8CAD9.toInt()
            else -> 0xFFCD9F70.toInt() to 0xFFB5865B.toInt()
        }
        val x0 = room.x0; val x1 = room.x0 + room.width
        fill.shader = null
        fill.color = wallC; c.drawRect(x0, 0f, x1, SceneMetrics.FLOOR_TOP, fill)
        fill.color = patC
        when (room.wallpaper) {
            "peach", "mint", "lavender" -> { var x = x0 + 14f; while (x < x1) { c.drawRect(x, 0f, x + 7f, SceneMetrics.FLOOR_TOP, fill); x += 28f } }
            "sky" -> { var y = 150f; while (y < SceneMetrics.FLOOR_TOP) { c.drawRect(x0, y, x1, y + 1.5f, fill); y += 24f }
                var x = x0; while (x < x1) { c.drawRect(x, 150f, x + 1.5f, SceneMetrics.FLOOR_TOP, fill); x += 24f } }
            else -> { var y = 20f; var row = 0
                while (y < SceneMetrics.FLOOR_TOP) { var x = x0 + 16f + (row % 2) * 18f; while (x < x1) { c.drawCircle(x, y, 2.4f, fill); x += 36f }; y += 30f; row++ } }
        }
        // 護牆板
        fill.color = 0xFFF8F1E6.toInt(); c.drawRect(x0, SceneMetrics.FLOOR_TOP - 12f, x1, SceneMetrics.FLOOR_TOP, fill)
        // 地板：越往前越亮，營造深度
        fill.shader = LinearGradient(0f, SceneMetrics.FLOOR_TOP, 0f, SceneMetrics.ROOM_HEIGHT, darken(floorC, 0.86f), floorC, Shader.TileMode.CLAMP)
        c.drawRect(x0, SceneMetrics.FLOOR_TOP, x1, SceneMetrics.ROOM_HEIGHT, fill)
        fill.shader = null
        outline(1.4f, floorL, 160)
        if (room.floor.startsWith("wood")) {
            var y = SceneMetrics.FLOOR_TOP + 22f; var gap = 22f
            while (y < SceneMetrics.ROOM_HEIGHT) { c.drawLine(x0, y, x1, y, line); gap *= 1.12f; y += gap }
        } else {
            var y = SceneMetrics.FLOOR_TOP + 20f; var gap = 20f
            while (y < SceneMetrics.ROOM_HEIGHT) { c.drawLine(x0, y, x1, y, line); gap *= 1.14f; y += gap }
            var x = x0 + 30f
            while (x < x1) { c.drawLine(x, SceneMetrics.FLOOR_TOP, x0 + (x - x0 - room.width / 2) * 1.5f + room.width / 2, SceneMetrics.ROOM_HEIGHT, line); x += 30f }
        }
        outline(2f, darken(floorC, 0.7f), 180); c.drawLine(x0, SceneMetrics.FLOOR_TOP, x1, SceneMetrics.FLOOR_TOP, line)
    }

    // ───────────────────────────── 家具 ─────────────────────────────

    /** 家具是否畫在角色之下（地毯類）。 */
    fun isFloorDecal(art: String) = art == "rug"

    fun furniture(c: Canvas, f: FurnitureView, frame: SceneFrame, t: Float) {
        val x = f.x
        val w = f.width
        val b = SceneMetrics.baseY(f.lane)
        when (f.art) {
            "bed" -> {
                rr(c, x - w / 2, b - 70f, x - w / 2 + 14f, b, 5f, 0xFFB98B66.toInt())
                rr(c, x - w / 2 + 6f, b - 38f, x + w / 2, b - 8f, 8f, 0xFFF7F1E8.toInt())
                rr(c, x - w / 2 + 12f, b - 50f, x - w / 2 + 50f, b - 34f, 8f, 0xFFFFFFFF.toInt())
                rr(c, x + w / 2 - 10f, b - 52f, x + w / 2, b, 4f, 0xFFB98B66.toInt())
                rr(c, x - w / 2 + 4f, b - 10f, x + w / 2 - 4f, b, 3f, 0xFFA77A57.toInt())
            }
            "desk" -> {
                rr(c, x - w / 2, b - 64f, x + w / 2, b - 56f, 3f, 0xFFC99D74.toInt())
                rr(c, x - w / 2 + 4f, b - 56f, x - w / 2 + 10f, b, 2f, 0xFFB08460.toInt())
                rr(c, x + w / 2 - 10f, b - 56f, x + w / 2 - 4f, b, 2f, 0xFFB08460.toInt())
                rr(c, x + 4f, b - 56f, x + w / 2 - 12f, b - 18f, 3f, 0xFFD5AE86.toInt())
                // 電腦
                rr(c, x - 30f, b - 104f, x + 14f, b - 72f, 4f, 0xFF5D5A66.toInt())
                fill.color = if (f.inUse) blend(0xFF9FD3E8.toInt(), 0xFFC8E6C9.toInt(), (sin(t * 0.8f) + 1) / 2) else 0xFF3E3C46.toInt()
                r.set(x - 27f, b - 101f, x + 11f, b - 75f); c.drawRoundRect(r, 2f, 2f, fill)
                rr(c, x - 12f, b - 72f, x - 4f, b - 64f, 1f, 0xFF5D5A66.toInt(), false)
                rr(c, x + 22f, b - 76f, x + 36f, b - 64f, 3f, 0xFFE8A27C.toInt())
            }
            "window" -> window(c, x, w, frame, t)
            "rug" -> {
                fill.shader = null; fill.color = 0xFFE7B9A0.toInt()
                r.set(x - w / 2, b - 12f, x + w / 2, b + 12f); c.drawOval(r, fill)
                fill.color = 0xFFF1D2BF.toInt(); r.inset(12f, 4f); c.drawOval(r, fill)
                outline(1.6f, 0xFFD39B7F.toInt(), 200); r.inset(-12f, -4f); c.drawOval(r, line)
            }
            "plant" -> {
                val sway = sin(t * 1.3f + x) * 2.5f
                fill.color = 0xFF7FAE7A.toInt()
                for (i in -2..2) {
                    path.reset(); path.moveTo(x, b - 34f)
                    path.quadTo(x + i * 9f + sway, b - 60f - abs(i) * -4f, x + i * 14f + sway * 1.5f, b - 70f + abs(i) * 8f)
                    path.quadTo(x + i * 4f, b - 52f, x, b - 34f)
                    c.drawPath(path, fill)
                }
                path.reset(); path.moveTo(x - 16f, b - 36f); path.lineTo(x + 16f, b - 36f); path.lineTo(x + 12f, b); path.lineTo(x - 12f, b); path.close()
                fill.color = 0xFFD98E6B.toInt(); c.drawPath(path, fill); outline(); c.drawPath(path, line)
            }
            "lamp" -> {
                rr(c, x - 2f, b - 120f, x + 2f, b, 1f, 0xFF8C7A6B.toInt(), false)
                rr(c, x - 12f, b - 4f, x + 12f, b, 2f, 0xFF8C7A6B.toInt())
                path.reset(); path.moveTo(x - 10f, b - 150f); path.lineTo(x + 10f, b - 150f); path.lineTo(x + 20f, b - 118f); path.lineTo(x - 20f, b - 118f); path.close()
                fill.color = if (isNight(frame.hourFloat)) 0xFFFFE6A8.toInt() else 0xFFF4E2C2.toInt()
                c.drawPath(path, fill); outline(); c.drawPath(path, line)
            }
            "sofa" -> {
                rr(c, x - w / 2 + 8f, b - 72f, x + w / 2 - 8f, b - 34f, 14f, 0xFF9DB7C8.toInt())
                rr(c, x - w / 2 + 6f, b - 40f, x + w / 2 - 6f, b - 14f, 8f, 0xFFAFC6D4.toInt())
                rr(c, x - w / 2, b - 52f, x - w / 2 + 18f, b - 10f, 8f, 0xFF8EA9BB.toInt())
                rr(c, x + w / 2 - 18f, b - 52f, x + w / 2, b - 10f, 8f, 0xFF8EA9BB.toInt())
                rr(c, x - w / 2 + 6f, b - 10f, x - w / 2 + 12f, b, 2f, 0xFF8C6E58.toInt(), false)
                rr(c, x + w / 2 - 12f, b - 10f, x + w / 2 - 6f, b, 2f, 0xFF8C6E58.toInt(), false)
                rr(c, x + 18f, b - 62f, x + 42f, b - 40f, 6f, 0xFFF1C9A5.toInt())
            }
            "tv" -> {
                rr(c, x - w / 2, b - 34f, x + w / 2, b, 4f, 0xFFB08B6A.toInt())
                rr(c, x - w / 2 + 4f, b - 98f, x + w / 2 - 4f, b - 40f, 5f, 0xFF4A4752.toInt())
                r.set(x - w / 2 + 9f, b - 93f, x + w / 2 - 9f, b - 45f)
                if (f.inUse) {
                    val bands = intArrayOf(0xFFF6C177.toInt(), 0xFF9AD1C3.toInt(), 0xFFE79CA8.toInt(), 0xFFA6B8F0.toInt())
                    val off = ((t * 0.7f) % 4).toInt()
                    val bw = r.width() / 4
                    for (i in 0..3) { fill.color = bands[(i + off) % 4]; c.drawRect(r.left + i * bw, r.top, r.left + (i + 1) * bw, r.bottom, fill) }
                    fill.color = 0x55FFFFFF; c.drawCircle(r.centerX() + sin(t) * 18f, r.centerY(), 9f, fill)
                } else { fill.color = 0xFF2F2D35.toInt(); c.drawRect(r, fill); fill.color = 0x22FFFFFF; c.drawRect(r.left, r.top, r.left + 12f, r.bottom, fill) }
            }
            "bookshelf" -> {
                rr(c, x - w / 2, b - 150f, x + w / 2, b, 4f, 0xFFB78B65.toInt())
                val cols = intArrayOf(0xFFE59C8A.toInt(), 0xFF8FB58A.toInt(), 0xFF7FA6C9.toInt(), 0xFFF2C46D.toInt(), 0xFFB79BD1.toInt())
                for (shelf in 0..3) {
                    val sy = b - 146f + shelf * 36f
                    fill.color = 0xFF94694A.toInt(); c.drawRect(x - w / 2 + 4f, sy + 32f, x + w / 2 - 4f, sy + 35f, fill)
                    var bx = x - w / 2 + 7f; var i = shelf
                    while (bx < x + w / 2 - 12f) {
                        val bwid = 7f + (i * 3 % 5); val bh = 22f + (i * 7 % 9)
                        fill.color = cols[i % cols.size]; c.drawRect(bx, sy + 32f - bh, bx + bwid, sy + 32f, fill)
                        bx += bwid + 1.5f; i++
                    }
                }
                outline(); r.set(x - w / 2, b - 150f, x + w / 2, b); c.drawRoundRect(r, 4f, 4f, line)
            }
            "radio" -> {
                rr(c, x - 26f, b - 40f, x + 26f, b, 3f, 0xFFC99D74.toInt())
                rr(c, x - 20f, b - 72f, x + 20f, b - 44f, 7f, 0xFFE58F74.toInt())
                fill.color = 0xFF8C5A48.toInt(); c.drawCircle(x - 8f, b - 58f, 7f, fill)
                fill.color = 0xFFF8E6D4.toInt(); c.drawRect(x + 4f, b - 62f, x + 15f, b - 54f, fill)
                outline(1.8f); c.drawLine(x + 10f, b - 72f, x + 22f, b - 90f, line)
                if (f.inUse) for (i in 0..1) {
                    val ph = (t * 0.6f + i * 0.5f) % 1f
                    Glyphs.icon(c, BubbleIcon.NOTE, x + 18f + ph * 20f, b - 84f - ph * 40f, 14f, t)
                }
            }
            "toybasket" -> {
                fill.color = 0xFFF28B82.toInt(); c.drawCircle(x - 8f, b - 32f, 9f, fill)
                fill.color = 0xFF9AD1C3.toInt(); c.drawCircle(x + 10f, b - 30f, 8f, fill)
                fill.color = 0xFFF5E4C8.toInt(); c.drawCircle(x + 2f, b - 38f, 9f, fill)
                fill.color = 0xFF5B4636.toInt(); c.drawCircle(x - 1f, b - 39f, 1.3f, fill); c.drawCircle(x + 5f, b - 39f, 1.3f, fill)
                path.reset(); path.moveTo(x - w / 2, b - 26f); path.lineTo(x + w / 2, b - 26f); path.lineTo(x + w / 2 - 6f, b); path.lineTo(x - w / 2 + 6f, b); path.close()
                fill.color = 0xFFD9B27C.toInt(); c.drawPath(path, fill); outline(); c.drawPath(path, line)
                outline(1.4f, 0xFFB38B5A.toInt(), 200)
                for (i in 1..3) c.drawLine(x - w / 2 + 4f, b - 26f + i * 6.5f, x + w / 2 - 4f, b - 26f + i * 6.5f, line)
            }
            "clock" -> {
                val cy = 72f
                fill.color = 0xFFFFFDF7.toInt(); c.drawCircle(x, cy, 17f, fill)
                outline(2.6f); c.drawCircle(x, cy, 17f, line)
                val m = frame.minuteOfDay
                val ha = ((m / 60f) % 12f) / 12f * 2 * PI.toFloat() - PI.toFloat() / 2
                val ma = (m % 60) / 60f * 2 * PI.toFloat() - PI.toFloat() / 2
                outline(2.4f); c.drawLine(x, cy, x + cos(ha) * 9f, cy + sin(ha) * 9f, line)
                outline(1.6f); c.drawLine(x, cy, x + cos(ma) * 13f, cy + sin(ma) * 13f, line)
            }
            "fridge" -> {
                rr(c, x - w / 2, b - 150f, x + w / 2, b, 8f, 0xFFF1F3F2.toInt())
                outline(1.8f); c.drawLine(x - w / 2, b - 98f, x + w / 2, b - 98f, line)
                rr(c, x + w / 2 - 12f, b - 140f, x + w / 2 - 8f, b - 108f, 2f, 0xFFB9BFC0.toInt(), false)
                rr(c, x + w / 2 - 12f, b - 90f, x + w / 2 - 8f, b - 50f, 2f, 0xFFB9BFC0.toInt(), false)
                fill.color = 0xFFF2B84B.toInt(); c.drawCircle(x - 12f, b - 125f, 5f, fill)
                fill.color = 0xFFE8707A.toInt(); c.drawCircle(x + 2f, b - 120f, 4f, fill)
                if (f.inUse) { fill.color = 0x66FFF6CC; r.set(x - w / 2 - 6f, b - 96f, x + w / 2 + 6f, b - 4f); c.drawRoundRect(r, 8f, 8f, fill) }
            }
            "stove" -> {
                rr(c, x - w / 2, b - 64f, x + w / 2, b, 5f, 0xFFF0E6DA.toInt())
                rr(c, x - w / 2 - 2f, b - 70f, x + w / 2 + 2f, b - 62f, 3f, 0xFF8C8F94.toInt())
                rr(c, x - w / 2 + 10f, b - 52f, x + w / 2 - 10f, b - 14f, 4f, 0xFF4A4752.toInt())
                rr(c, x - 30f, b - 84f, x + 4f, b - 70f, 5f, 0xFF5D5A66.toInt())
                outline(2.4f); c.drawLine(x + 4f, b - 78f, x + 22f, b - 80f, line)
                if (f.inUse) {
                    fill.color = 0xFFF29C50.toInt()
                    for (i in 0..2) { val h = 6f + 3f * sin(t * 12f + i); c.drawCircle(x - 22f + i * 8f, b - 70f + 2f - h / 3, 3.2f, fill) }
                    fill.color = 0x88FFFFFF.toInt()
                    for (i in 0..2) { val ph = (t * 0.5f + i / 3f) % 1f; c.drawCircle(x - 14f + sin(ph * 6f) * 6f, b - 92f - ph * 46f, 5f + ph * 5f, fill) }
                }
            }
            "table" -> {
                rr(c, x - w / 2, b - 48f, x + w / 2, b - 40f, 3f, 0xFFC99D74.toInt())
                rr(c, x - w / 2 + 8f, b - 40f, x - w / 2 + 14f, b, 2f, 0xFFB08460.toInt())
                rr(c, x + w / 2 - 14f, b - 40f, x + w / 2 - 8f, b, 2f, 0xFFB08460.toInt())
                rr(c, x - 12f, b - 60f, x + 4f, b - 48f, 3f, 0xFFFFFFFF.toInt())
                if (f.inUse) { fill.color = 0x88FFFFFF.toInt(); val ph = (t * 0.4f) % 1f; c.drawCircle(x - 4f, b - 66f - ph * 22f, 3f + ph * 3f, fill) }
            }
            "sink" -> {
                rr(c, x - 6f, b - 56f, x + 6f, b, 2f, 0xFFE6ECEF.toInt())
                rr(c, x - w / 2, b - 74f, x + w / 2, b - 54f, 9f, 0xFFF6F8F9.toInt())
                rr(c, x - 3f, b - 92f, x + 3f, b - 74f, 2f, 0xFFB9BFC0.toInt(), false)
                rr(c, x - 3f, b - 94f, x + 16f, b - 88f, 2f, 0xFFB9BFC0.toInt(), false)
                rr(c, x - 22f, b - 170f, x + 22f, b - 116f, 10f, 0xFFE3F0F7.toInt())
                fill.color = 0x66FFFFFF; c.drawRect(x - 14f, b - 162f, x - 8f, b - 124f, fill)
                if (f.inUse) { fill.color = 0xFF8CC4E6.toInt(); val ph = (t * 1.6f) % 1f; c.drawCircle(x + 14f, b - 86f + ph * 12f, 2.5f, fill) }
            }
            "bathtub" -> {
                rr(c, x - w / 2 + 4f, b - 112f, x - w / 2 + 10f, b - 52f, 2f, 0xFFB9BFC0.toInt(), false)
                rr(c, x - w / 2 + 4f, b - 112f, x - w / 2 + 24f, b - 106f, 2f, 0xFFB9BFC0.toInt(), false)
            }
            else -> rr(c, x - w / 2, b - 40f, x + w / 2, b, 6f, 0xFFD8C8B4.toInt())
        }
    }

    /** 畫在同軌道角色之上的前景部分（被子蓋住、浴缸前緣）。 */
    fun furnitureFront(c: Canvas, f: FurnitureView, t: Float) {
        val x = f.x; val w = f.width; val b = SceneMetrics.baseY(f.lane)
        when (f.art) {
            "bed" -> if (f.inUse) {
                rr(c, x - w / 2 + 34f, b - 46f, x + w / 2 - 4f, b - 10f, 12f, 0xFFF0B8A4.toInt())
                outline(1.4f, 0xFFE09C86.toInt(), 160)
                for (i in 1..3) c.drawLine(x - w / 2 + 34f + i * 26f, b - 44f, x - w / 2 + 30f + i * 26f, b - 12f, line)
            } else {
                rr(c, x - w / 2 + 50f, b - 40f, x + w / 2 - 4f, b - 12f, 10f, 0xFFF0B8A4.toInt())
            }
            "bathtub" -> {
                rr(c, x - w / 2, b - 52f, x + w / 2, b - 6f, 18f, 0xFFF8FAFB.toInt())
                rr(c, x - w / 2 + 14f, b - 6f, x - w / 2 + 24f, b, 3f, 0xFFD9B27C.toInt(), false)
                rr(c, x + w / 2 - 24f, b - 6f, x + w / 2 - 14f, b, 3f, 0xFFD9B27C.toInt(), false)
                if (f.inUse) {
                    fill.color = 0xFFFFFFFF.toInt()
                    for (i in 0..6) c.drawCircle(x - w / 2 + 20f + i * 18f, b - 52f + sin(t * 2f + i) * 2f, 9f + (i % 3) * 2f, fill)
                    outline(1.2f, 0xFFBFD8E6.toInt(), 200)
                    for (i in 0..6) c.drawCircle(x - w / 2 + 20f + i * 18f, b - 52f + sin(t * 2f + i) * 2f, 9f + (i % 3) * 2f, line)
                }
            }
        }
    }

    private fun window(c: Canvas, x: Float, w: Float, frame: SceneFrame, t: Float) {
        val top = 64f; val bot = 196f
        r.set(x - w / 2, top, x + w / 2, bot)
        val (skyTop, skyBot) = sky(frame.hourFloat, frame.weather)
        fill.shader = LinearGradient(0f, top, 0f, bot, skyTop, skyBot, Shader.TileMode.CLAMP)
        c.drawRect(r, fill); fill.shader = null
        val h = frame.hourFloat
        val rainy = frame.weather in setOf("DRIZZLE", "RAIN", "STORM")
        if (h in 6f..18.5f && frame.weather in setOf("SUNNY", "CLOUDY")) {
            val p = (h - 6f) / 12.5f
            fill.color = 0xFFFFE7A0.toInt(); c.drawCircle(x - w / 2 + 18f + p * (w - 36f), top + 40f - sin(p * PI.toFloat()) * 22f, 11f, fill)
        } else if (isNight(h) && !rainy) {
            fill.color = 0xFFF3F0DC.toInt(); c.drawCircle(x + w / 4, top + 30f, 9f, fill)
            fill.color = skyTop; c.drawCircle(x + w / 4 + 4f, top + 27f, 8f, fill)
            fill.color = 0xCCFFFFFF.toInt()
            for (i in 0..4) c.drawCircle(x - w / 2 + 12f + (i * 37 % 80), top + 18f + (i * 23 % 60), 1.4f, fill)
        }
        if (frame.weather != "SUNNY") {
            fill.color = if (rainy) 0xCCB9C1CB.toInt() else 0xE6FFFFFF.toInt()
            val drift = (t * 4f) % (w + 60f)
            for (i in 0..1) {
                val cx = x - w / 2 - 30f + (drift + i * (w / 2 + 30f)) % (w + 60f)
                c.save(); c.clipRect(r)
                c.drawCircle(cx, top + 30f + i * 22f, 13f, fill); c.drawCircle(cx + 14f, top + 26f + i * 22f, 16f, fill); c.drawCircle(cx + 30f, top + 32f + i * 22f, 11f, fill)
                c.restore()
            }
        }
        if (rainy) {
            outline(1.6f, 0xFF9DBBD3.toInt(), 220)
            val n = if (frame.weather == "DRIZZLE") 10 else 20
            c.save(); c.clipRect(r)
            for (i in 0 until n) {
                val px = x - w / 2 + (i * 53 % w.toInt())
                val py = top + ((t * 160f + i * 37f) % (bot - top))
                c.drawLine(px, py, px - 3f, py + 9f, line)
            }
            c.restore()
            if (frame.weather == "STORM" && (t % 7f) < 0.12f) { fill.color = 0x99FFFFFF.toInt(); c.drawRect(r, fill) }
        }
        // 窗框與窗台
        outline(5f, 0xFFFFFBF4.toInt(), 255); c.drawRect(r, line)
        c.drawLine(x, top, x, bot, line); c.drawLine(x - w / 2, (top + bot) / 2, x + w / 2, (top + bot) / 2, line)
        outline(1.6f); r.inset(-3f, -3f); c.drawRect(r, line)
        rr(c, x - w / 2 - 10f, bot, x + w / 2 + 10f, bot + 9f, 3f, 0xFFF8F1E6.toInt())
        // 窗簾
        fill.color = 0xFFEFC9B8.toInt()
        path.reset(); path.moveTo(x - w / 2 - 12f, top - 8f); path.lineTo(x - w / 2 + 14f, top - 8f)
        path.quadTo(x - w / 2 + 2f, (top + bot) / 2, x - w / 2 + 6f, bot + 6f); path.lineTo(x - w / 2 - 12f, bot + 6f); path.close()
        c.drawPath(path, fill)
        path.reset(); path.moveTo(x + w / 2 + 12f, top - 8f); path.lineTo(x + w / 2 - 14f, top - 8f)
        path.quadTo(x + w / 2 - 2f, (top + bot) / 2, x + w / 2 - 6f, bot + 6f); path.lineTo(x + w / 2 + 12f, bot + 6f); path.close()
        c.drawPath(path, fill)
        rr(c, x - w / 2 - 16f, top - 12f, x + w / 2 + 16f, top - 6f, 3f, 0xFFB98B66.toInt(), false)
    }

    // ───────────────────────────── 光影 ─────────────────────────────

    /** 白天的窗光（screen 疊加）。 */
    fun windowLight(c: Canvas, frame: SceneFrame, windows: List<FurnitureView>) {
        val h = frame.hourFloat
        if (h !in 7f..17.5f || frame.weather !in setOf("SUNNY", "CLOUDY")) return
        val strength = sin((h - 7f) / 10.5f * PI.toFloat()) * if (frame.weather == "SUNNY") 1f else 0.5f
        val skew = (h - 12f) * -9f
        for (w in windows) {
            path.reset()
            path.moveTo(w.x - w.width / 2, 196f); path.lineTo(w.x + w.width / 2, 196f)
            path.lineTo(w.x + w.width / 2 + 40f + skew, SceneMetrics.ROOM_HEIGHT - 10f)
            path.lineTo(w.x - w.width / 2 - 20f + skew, SceneMetrics.ROOM_HEIGHT - 10f); path.close()
            glow.shader = LinearGradient(0f, 196f, 0f, SceneMetrics.ROOM_HEIGHT, Color.argb((70 * strength).toInt(), 255, 236, 190), Color.argb(0, 255, 236, 190), Shader.TileMode.CLAMP)
            c.drawPath(path, glow)
        }
        glow.shader = null
    }

    /** 時段調色（multiply）＋夜間燈光（screen）。在世界座標中覆蓋整個可見範圍。 */
    fun ambient(c: Canvas, frame: SceneFrame, lamps: List<FurnitureView>) {
        // 只染房子本身：像一個被時間照亮的紙箱模型，外面的紙張背景維持介面色
        val x0 = frame.rooms.minOf { it.x0 }
        val x1 = frame.rooms.maxOf { it.x0 + it.width }
        path.reset()
        path.moveTo(x0 - 18f, 0f); path.lineTo(x0 + 40f, -SceneMetrics.ROOF_HEIGHT - 2f)
        path.lineTo(x1 - 40f, -SceneMetrics.ROOF_HEIGHT - 2f); path.lineTo(x1 + 18f, 0f)
        val g = SceneMetrics.ROOM_HEIGHT
        path.lineTo(x1 + 3f, 0f); path.lineTo(x1 + 3f, g); path.lineTo(x1 + 10f, g); path.lineTo(x1 + 10f, g + SceneMetrics.GROUND_HEIGHT)
        path.lineTo(x0 - 10f, g + SceneMetrics.GROUND_HEIGHT); path.lineTo(x0 - 10f, g); path.lineTo(x0 - 3f, g); path.lineTo(x0 - 3f, 0f); path.close()
        c.save()
        c.clipPath(path)
        val m = ambientColor(frame.hourFloat, frame.weather)
        if (m != Color.WHITE) { tint.color = m; c.drawPaint(tint) }
        if (isNight(frame.hourFloat)) {
            for (lamp in lamps) {
                val cx = lamp.x; val cy = SceneMetrics.baseY(lamp.lane) - 130f
                glow.shader = RadialGradient(cx, cy, 170f, Color.argb(110, 255, 210, 140), Color.argb(0, 255, 210, 140), Shader.TileMode.CLAMP)
                c.drawCircle(cx, cy, 170f, glow)
            }
            glow.shader = null
        }
        c.restore()
    }

    companion object {
        fun isNight(h: Float) = h >= 19f || h < 6f

        private val keys = floatArrayOf(0f, 4.5f, 6f, 7.5f, 12f, 16.5f, 18f, 19.5f, 22f, 24f)
        private val cols = intArrayOf(
            0xFF6F6BA0.toInt(), 0xFF7A78A8.toInt(), 0xFFC9C0DE.toInt(), 0xFFFFFFFF.toInt(), 0xFFFFFCF4.toInt(),
            0xFFFFF3E2.toInt(), 0xFFF4C4A4.toInt(), 0xFF9C93C2.toInt(), 0xFF7B77AA.toInt(), 0xFF6F6BA0.toInt(),
        )

        fun ambientColor(hour: Float, weather: String): Int {
            var i = 0
            while (i < keys.size - 2 && hour >= keys[i + 1]) i++
            val f = ((hour - keys[i]) / (keys[i + 1] - keys[i])).coerceIn(0f, 1f)
            var c = blend(cols[i], cols[i + 1], f)
            c = when (weather) {
                "OVERCAST", "DRIZZLE" -> blend(c, 0xFFC9CCD6.toInt(), 0.35f)
                "RAIN" -> blend(c, 0xFFB3B8C8.toInt(), 0.45f)
                "STORM" -> blend(c, 0xFF9DA2B8.toInt(), 0.55f)
                else -> c
            }
            return c
        }

        fun sky(hour: Float, weather: String): Pair<Int, Int> {
            val base = when {
                hour < 5f || hour >= 20f -> 0xFF2E3466.toInt() to 0xFF4B4F86.toInt()
                hour < 7f -> 0xFF8FA3D6.toInt() to 0xFFF6C9B8.toInt()
                hour < 17f -> 0xFF8CCBEF.toInt() to 0xFFCFEAF7.toInt()
                hour < 19f -> 0xFFF0A483.toInt() to 0xFFF8D7A8.toInt()
                else -> 0xFF5B5C98.toInt() to 0xFFC98FA6.toInt()
            }
            return if (weather in setOf("OVERCAST", "DRIZZLE", "RAIN", "STORM"))
                blend(base.first, 0xFF8E95A3.toInt(), 0.55f) to blend(base.second, 0xFFB4BAC4.toInt(), 0.55f)
            else base
        }

        fun blend(a: Int, b: Int, f: Float): Int {
            val k = f.coerceIn(0f, 1f)
            return Color.argb(
                (Color.alpha(a) + (Color.alpha(b) - Color.alpha(a)) * k).toInt(),
                (Color.red(a) + (Color.red(b) - Color.red(a)) * k).toInt(),
                (Color.green(a) + (Color.green(b) - Color.green(a)) * k).toInt(),
                (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k).toInt(),
            )
        }

        fun darken(c: Int, f: Float) = Color.argb(Color.alpha(c), (Color.red(c) * f).toInt(), (Color.green(c) * f).toInt(), (Color.blue(c) * f).toInt())
    }
}
