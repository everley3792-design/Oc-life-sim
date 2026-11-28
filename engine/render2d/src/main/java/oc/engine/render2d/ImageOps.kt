package oc.engine.render2d

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * OC 匯入用的影像處理（F14）。只操作 ARGB IntArray，不依賴 Android，可在 JVM 測試。
 */
object ImageOps {
    data class Bounds(val left: Int, val top: Int, val right: Int, val bottom: Int) {
        val width get() = right - left
        val height get() = bottom - top
    }

    data class Anchors(val feetX: Float, val feetY: Float, val headX: Float, val headY: Float)

    private fun a(c: Int) = c ushr 24
    private fun r(c: Int) = (c shr 16) and 0xFF
    private fun g(c: Int) = (c shr 8) and 0xFF
    private fun b(c: Int) = c and 0xFF

    private fun dist(c1: Int, c2: Int) = max(abs(r(c1) - r(c2)), max(abs(g(c1) - g(c2)), abs(b(c1) - b(c2))))

    /** 外框上有多少比例是透明的：高於一半代表已經去背。 */
    fun borderTransparency(px: IntArray, w: Int, h: Int): Float {
        var t = 0; var n = 0
        fun check(i: Int) { n++; if (a(px[i]) < 16) t++ }
        for (x in 0 until w) { check(x); check((h - 1) * w + x) }
        for (y in 0 until h) { check(y * w); check(y * w + w - 1) }
        return t.toFloat() / n
    }

    /** 外框最常見的顏色（量化到 16 階），視為背景色。 */
    fun dominantBorderColor(px: IntArray, w: Int, h: Int): Int {
        val counts = HashMap<Int, Int>()
        fun add(c: Int) { val k = (r(c) shr 4 shl 8) or (g(c) shr 4 shl 4) or (b(c) shr 4); counts[k] = (counts[k] ?: 0) + 1 }
        for (x in 0 until w) { add(px[x]); add(px[(h - 1) * w + x]) }
        for (y in 0 until h) { add(px[y * w]); add(px[y * w + w - 1]) }
        val k = counts.maxByOrNull { it.value }!!.key
        return (0xFF shl 24) or (((k shr 8) and 0xF) * 17 shl 16) or (((k shr 4) and 0xF) * 17 shl 8) or ((k and 0xF) * 17)
    }

    /**
     * 去背：從外框開始填充與背景色相近、且彼此相連的像素（不會吃掉角色內部的白色），
     * 邊緣一圈做半透明羽化，避免鋸齒。
     */
    fun removeBackground(px: IntArray, w: Int, h: Int, tolerance: Int = 28): IntArray {
        val bg = dominantBorderColor(px, w, h)
        val out = px.copyOf()
        val visited = BooleanArray(w * h)
        val queue = IntArray(w * h)
        var head = 0; var tail = 0
        fun seed(i: Int) { if (!visited[i] && dist(px[i], bg) <= tolerance) { visited[i] = true; queue[tail++] = i } }
        for (x in 0 until w) { seed(x); seed((h - 1) * w + x) }
        for (y in 0 until h) { seed(y * w); seed(y * w + w - 1) }
        while (head < tail) {
            val i = queue[head++]
            out[i] = 0
            val x = i % w; val y = i / w
            if (x > 0) seed(i - 1)
            if (x < w - 1) seed(i + 1)
            if (y > 0) seed(i - w)
            if (y < h - 1) seed(i + w)
        }
        // 羽化：緊鄰背景、顏色仍偏向背景的像素給半透明
        for (i in 0 until w * h) {
            if (visited[i]) continue
            val x = i % w; val y = i / w
            val nearBg = (x > 0 && visited[i - 1]) || (x < w - 1 && visited[i + 1]) || (y > 0 && visited[i - w]) || (y < h - 1 && visited[i + w])
            if (!nearBg) continue
            val d = dist(px[i], bg)
            if (d < tolerance * 3) {
                val alpha = (a(px[i]) * (d.toFloat() / (tolerance * 3))).toInt().coerceIn(40, 255)
                out[i] = (alpha shl 24) or (px[i] and 0xFFFFFF)
            }
        }
        return out
    }

    fun opaqueBounds(px: IntArray, w: Int, h: Int, threshold: Int = 12, pad: Int = 4): Bounds? {
        var l = w; var t = h; var rr = -1; var bb = -1
        for (y in 0 until h) for (x in 0 until w) {
            if (a(px[y * w + x]) > threshold) { l = min(l, x); t = min(t, y); rr = max(rr, x); bb = max(bb, y) }
        }
        if (rr < 0) return null
        return Bounds(max(0, l - pad), max(0, t - pad), min(w, rr + 1 + pad), min(h, bb + 1 + pad))
    }

    fun crop(px: IntArray, w: Int, b: Bounds): IntArray {
        val out = IntArray(b.width * b.height)
        for (y in 0 until b.height) System.arraycopy(px, (b.top + y) * w + b.left, out, y * b.width, b.width)
        return out
    }

    /** 自動錨點：最低的實心列＝腳底，最高的實心列＝頭頂。 */
    fun autoAnchors(px: IntArray, w: Int, h: Int, threshold: Int = 60): Anchors {
        val rows = (0 until h).filter { y -> (0 until w).any { x -> a(px[y * w + x]) > threshold } }
        if (rows.isEmpty()) return Anchors(w / 2f, h.toFloat(), w / 2f, 0f)
        val top = rows.first(); val bottom = rows.last()
        val band = max(2, (bottom - top) / 25)
        fun meanX(from: Int, to: Int): Float {
            var sum = 0L; var n = 0
            for (y in from..to) for (x in 0 until w) if (a(px[y * w + x]) > threshold) { sum += x; n++ }
            return if (n == 0) w / 2f else sum.toFloat() / n
        }
        return Anchors(meanX(bottom - band, bottom), bottom.toFloat(), meanX(top, top + band), top.toFloat())
    }
}
