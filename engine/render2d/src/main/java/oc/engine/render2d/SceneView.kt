package oc.engine.render2d

import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.os.SystemClock
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sign

/**
 * 2D 場景 View（硬體加速 Canvas）。遊戲畫面與之後的桌寵懸浮窗共用同一套繪製（K1）。
 * 只負責畫與收手勢；所有決策都在模擬核心。
 */
class SceneView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {

    interface Listener {
        fun onTapCharacter(id: String) {}
        fun onPetCharacter(id: String) {}
        fun onTapEmpty() {}
    }

    var listener: Listener? = null
    var library: AppearanceLibrary? = null
    /** 鏡頭跟隨的角色。 */
    var followId: String? = null
    /** 測試用：固定動畫時間。 */
    var fixedTimeSec: Float? = null
    var backgroundColorInt: Int = 0xFFF5F1EA.toInt()
    /** 底部面板展開時把場景往上推，讓被選中的角色不被遮住（C.1 規則 2）。 */
    var liftScenePx: Float = 0f
        set(value) { field = value; invalidate() }

    /** 拖曳物品時，手指下方的角色會被高亮（有效投放區域，§13.3）。 */
    var highlightId: String? = null
        set(value) { if (field != value) { field = value; invalidate() } }

    private var frame: SceneFrame? = null
    private val glowPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val painter = RoomPainter()
    private val puppet = PuppetRenderer()
    private val density = resources.displayMetrics.density

    private var camX = Float.NaN
    private var zoom = 1f
    private var lastPanAt = 0L
    private var lastDrawAt = 0L
    private val shownX = HashMap<String, Float>()
    private val shownY = HashMap<String, Float>()
    private val bounds = HashMap<String, RectF>()
    private val head = FloatArray(2)

    fun submit(f: SceneFrame) {
        frame = f
        if (camX.isNaN()) followId?.let { id -> f.characters.firstOrNull { it.id == id } }?.let { camX = it.x - viewWidthDp() / 2 }
        if (!isAnimating()) invalidate()
    }

    private fun isAnimating() = isAttachedToWindow && windowVisibility == VISIBLE

    private fun fitScale(): Float = width / (ROOM_FIT * density)
    private fun pxPerDp(): Float = density * fitScale() * zoom
    private fun viewWidthDp(): Float = if (width == 0) ROOM_FIT else width / pxPerDp()
    private fun sceneTopPx(): Float {
        val total = (SceneMetrics.ROOF_HEIGHT + SceneMetrics.ROOM_HEIGHT + SceneMetrics.GROUND_HEIGHT) * pxPerDp()
        return (height - total) / 2f + SceneMetrics.ROOF_HEIGHT * pxPerDp() - liftScenePx
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(backgroundColorInt)
        val f = frame ?: return
        val now = SystemClock.uptimeMillis()
        val t = fixedTimeSec ?: (now % 3_600_000L) / 1000f
        val dt = if (lastDrawAt == 0L) 0.016f else ((now - lastDrawAt) / 1000f).coerceIn(0f, 0.1f)
        lastDrawAt = now

        val worldW = f.rooms.maxOf { it.x0 + it.width }
        val vw = viewWidthDp()
        // 鏡頭：玩家剛平移過就不自動跟隨
        val target = followId?.let { id -> shownX[id] ?: f.characters.firstOrNull { it.id == id }?.x }
        if (camX.isNaN()) camX = (target ?: (worldW / 2)) - vw / 2
        if (target != null && now - lastPanAt > 4000L) camX += (target - vw / 2 - camX) * (1 - exp(-dt * 2.5f))
        camX = camX.coerceIn(-40f, maxOf(-40f, worldW - vw + 40f))

        val k = pxPerDp()
        canvas.save()
        canvas.translate(0f, sceneTopPx())
        canvas.scale(k, k)
        canvas.translate(-camX, 0f)

        painter.house(canvas, f.rooms, t)
        f.furniture.filter { painter.isFloorDecal(it.art) }.forEach { painter.furniture(canvas, it, f, t) }
        painter.windowLight(canvas, f, f.furniture.filter { it.art == "window" })

        for (lane in LaneView.entries) {
            f.furniture.filter { it.lane == lane && !painter.isFloorDecal(it.art) }.forEach { painter.furniture(canvas, it, f, t) }
            f.characters.filter { it.lane == lane }.sortedBy { it.liftDp }.forEach { drawCharacter(canvas, it, t, dt) }
            f.furniture.filter { it.lane == lane }.forEach { painter.furnitureFront(canvas, it, t) }
        }
        painter.ambient(canvas, f, f.furniture.filter { it.art == "lamp" })
        f.characters.forEach { drawOverlays(canvas, it, t) }
        canvas.restore()

        if (isAnimating()) postInvalidateOnAnimation()
    }

    private fun drawCharacter(c: Canvas, v: CharacterView, t: Float, dt: Float) {
        val asset = library?.get(v.appearanceId) ?: return
        val targetY = SceneMetrics.footY(v.lane)
        val sx = shownX[v.id]
        val x = if (sx == null || abs(sx - v.x) > 220f) v.x else sx + (v.x - sx) * (1 - exp(-dt * 12f))
        val sy = shownY[v.id] ?: targetY
        val y = sy + (targetY - sy) * (1 - exp(-dt * 8f))
        shownX[v.id] = x; shownY[v.id] = y
        val b = bounds.getOrPut(v.id) { RectF() }
        if (highlightId == v.id) {
            glowPaint.color = 0x55F2B84B
            val r = RectF(x - 70f, y - 12f, x + 70f, y + 12f)
            c.drawOval(r, glowPaint)
        }
        puppet.draw(c, asset, v, t, x, y, b)
    }

    private fun drawOverlays(c: Canvas, v: CharacterView, t: Float) {
        val asset = library?.get(v.appearanceId) ?: return
        val x = shownX[v.id] ?: v.x
        val y = shownY[v.id] ?: SceneMetrics.footY(v.lane)
        puppet.headPoint(asset, v, x, y, head)
        val hx = head[0]; val hy = head[1]
        // 撫摸時飄出的愛心
        if (v.reaction == ReactionView.HAPPY || v.reaction == ReactionView.SLEEPY) {
            for (i in 0..2) {
                val ph = ((t * 0.9f) + i / 3f) % 1f
                Glyphs.heart(c, hx + (i - 1) * 16f + kotlin.math.sin(ph * 6f + i) * 5f, hy - 6f - ph * 46f, 12f, alpha = ((1 - ph) * 255).toInt())
            }
        }
        if (v.reaction == ReactionView.ANNOYED) Glyphs.anger(c, hx + 26f, hy + 6f, 11f)
        if (v.pose == "sleep" && !v.moving && v.reaction == ReactionView.NONE) {
            val ph = (t * 0.35f) % 1f
            c.save(); c.translate(hx + 18f + ph * 14f, hy - ph * 30f)
            Glyphs.icon(c, BubbleIcon.ZZZ, 0f, 0f, 18f + ph * 6f, t)
            c.restore()
        }
        val icon = v.bubble ?: return
        if (v.reaction != ReactionView.NONE) return
        val bob = kotlin.math.sin(t * 2f) * 1.5f
        val bx = hx + 22f
        val by = hy - 30f + bob
        Glyphs.bubble(c, bx, by, 17f, hx + 6f, hy - 6f)
        Glyphs.icon(c, icon, bx, by, 22f, t)
    }

    // ───────────────────────────── 手勢（H.4 手勢判定矩陣） ─────────────────────────────

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val scaleDetector = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(d: ScaleGestureDetector): Boolean {
            val before = pxPerDp()
            val focusWorld = camX + d.focusX / before
            zoom = (zoom * d.scaleFactor).coerceIn(1f, 2.2f)
            camX = focusWorld - d.focusX / pxPerDp()
            lastPanAt = SystemClock.uptimeMillis()
            invalidate()
            return true
        }
    })
    private var downX = 0f; private var downY = 0f; private var lastX = 0f; private var lastY = 0f
    private var downAt = 0L
    private var hitId: String? = null
    private var moved = false
    private var multi = false
    private var strokeSign = 0f
    private var strokeTravel = 0f
    private var reversals = 0

    /** 以 View 座標查詢角色（拖放投放用）。 */
    fun characterAtScreen(px: Float, py: Float): String? = characterAt(px, py)

    private fun characterAt(px: Float, py: Float): String? {
        val k = pxPerDp()
        val wx = camX + px / k
        val wy = (py - sceneTopPx()) / k
        return bounds.entries.filter { (id, r) -> frame?.characters?.any { it.id == id } == true && r.contains(wx, wy) }
            .minByOrNull { (_, r) -> abs(r.centerX() - wx) }?.key
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        scaleDetector.onTouchEvent(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = e.x; downY = e.y; lastX = e.x; lastY = e.y; downAt = e.eventTime
                hitId = characterAt(e.x, e.y); moved = false; multi = false
                strokeSign = 0f; strokeTravel = 0f; reversals = 0
                parent?.requestDisallowInterceptTouchEvent(true)
            }
            MotionEvent.ACTION_POINTER_DOWN -> multi = true
            MotionEvent.ACTION_MOVE -> {
                if (multi || e.pointerCount > 1) { lastX = e.x; lastY = e.y; return true }
                val dx = e.x - lastX; val dy = e.y - lastY
                if (abs(e.x - downX) > touchSlop || abs(e.y - downY) > touchSlop) moved = true
                val id = hitId
                if (id != null) {
                    // 在角色身上：短距離來回或連續滑動＝撫摸，不平移場景
                    val d = if (abs(dx) >= abs(dy)) dx else dy
                    if (d != 0f) {
                        val sgn = sign(d)
                        if (strokeSign != 0f && sgn != strokeSign && strokeTravel > 10f * density) { reversals++; strokeTravel = 0f }
                        strokeSign = sgn
                        strokeTravel += abs(d)
                        if (reversals >= 2 || strokeTravel > 70f * density) {
                            listener?.onPetCharacter(id); reversals = 0; strokeTravel = 0f
                        }
                    }
                } else if (moved) {
                    camX -= dx / pxPerDp()
                    lastPanAt = SystemClock.uptimeMillis()
                    invalidate()
                }
                lastX = e.x; lastY = e.y
            }
            MotionEvent.ACTION_UP -> {
                if (!moved && !multi && e.eventTime - downAt < 450) {
                    val id = hitId
                    if (id != null) listener?.onTapCharacter(id) else listener?.onTapEmpty()
                    performClick()
                }
                hitId = null
            }
            MotionEvent.ACTION_CANCEL -> hitId = null
        }
        return true
    }

    override fun performClick(): Boolean { super.performClick(); return true }

    companion object {
        /** 預設縮放：一個房間的寬度剛好填滿螢幕寬。 */
        const val ROOM_FIT = 360f
    }
}
