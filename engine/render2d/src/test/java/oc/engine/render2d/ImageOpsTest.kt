package oc.engine.render2d

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ImageOpsTest {
    private val white = 0xFFFFFFFF.toInt()
    private val orange = 0xFFE08A4A.toInt()

    /** 白底上畫一個橘色圓，圓的中央有一塊白色（不能被去背吃掉）。 */
    private fun sample(w: Int = 120, h: Int = 100): IntArray = IntArray(w * h) { i ->
        val x = i % w; val y = i / w
        val dx = x - 60; val dy = y - 50
        val d2 = dx * dx + dy * dy
        when { d2 < 64 -> white; d2 < 1600 -> orange; else -> white }
    }

    @Test
    fun removesOnlyConnectedBackground() {
        val px = sample()
        assertTrue(ImageOps.borderTransparency(px, 120, 100) < 0.01f)
        val out = ImageOps.removeBackground(px, 120, 100)
        assertEquals("角落應變透明", 0, out[0] ushr 24)
        assertEquals("角色內部的白色要保留", 255, out[50 * 120 + 60] ushr 24)
        assertEquals("角色本體保留", 255, out[50 * 120 + 80] ushr 24)
        assertTrue(ImageOps.borderTransparency(out, 120, 100) > 0.99f)
    }

    @Test
    fun trimsAndFindsAnchors() {
        val out = ImageOps.removeBackground(sample(), 120, 100)
        val b = ImageOps.opaqueBounds(out, 120, 100, pad = 0)!!
        assertTrue(b.left in 19..21 && b.right in 99..101 && b.top in 9..11 && b.bottom in 89..91)
        val a = ImageOps.autoAnchors(out, 120, 100)
        assertEquals(60f, a.feetX, 2f); assertEquals(89f, a.feetY, 1.5f)
        assertEquals(60f, a.headX, 2f); assertEquals(10f, a.headY, 1.5f)
    }
}
