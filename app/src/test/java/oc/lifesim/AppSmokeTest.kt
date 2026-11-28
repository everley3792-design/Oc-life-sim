package oc.lifesim

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import kotlinx.coroutines.runBlocking
import oc.engine.render2d.AppearanceLibrary
import oc.engine.render2d.AppearanceSpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 端到端：啟動 App → 匯入 OC（白底、自動去背）→ 建立雙人世界 → 模擬 → 送禮 → 截圖。 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w400dp-h820dp-hdpi")
class AppSmokeTest {
    private val out = File("build/snapshots").apply { mkdirs() }

    private fun pump(ms: Long = 1500, until: () -> Boolean = { false }) {
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end && !until()) { Thread.sleep(30); shadowOf(Looper.getMainLooper()).idle() }
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun shot(activity: android.app.Activity, name: String) {
        val root = activity.window.decorView
        val bmp = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        root.draw(Canvas(bmp))
        File(out, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    fun importCreateWorldGiftAndRender() {
        val controller = Robolectric.buildActivity(MainActivity::class.java).setup()
        val activity = controller.get()
        val host = (activity.application as OcApp).host
        host.onForeground(); pump(800)
        shot(activity, "app_worlds_empty")

        // 1. 模擬玩家匯入一張白底 JPEG 風格的圖
        val original = File("src/main/assets/characters/cinnamon_roll/full.webp").inputStream().use { BitmapFactory.decodeStream(it) }
        val onWhite = Bitmap.createBitmap(original.width + 80, original.height + 80, Bitmap.Config.ARGB_8888)
        Canvas(onWhite).apply { drawColor(Color.WHITE); drawBitmap(original, 40f, 40f, null) }
        val draft = Importer.prepare(onWhite)
        assertTrue("白底圖應被判定需要去背", draft.removeBackground)
        val corner = draft.image.getPixel(2, 2) ushr 24
        assertEquals("去背後角落應透明", 0, corner)
        val id = "oc_test_import"
        val profile = oc.lifesim.ui.ProfileDraft(id = id, appearanceId = id, name = "小捲", bodyTags = setOf("tail", "fur"),
            likes = setOf("music")).toProfile()
        val withMarks = draft.copy(eyes = listOf(53f to 311f), tail = 450f to 400f, facing = -1)
        host.library.saveImported(profile, withMarks.image, Importer.appearanceJson(id, withMarks))
        assertTrue(host.library.list().any { it.profile.name == "小捲" })
        val spec = AppearanceSpec.parse(host.library.open("characters/$id/appearance.json").reader().readText())
        assertEquals(1, spec.sway.size)
        assertNotNull("匯入的外觀要能被引擎載入", AppearanceLibrary { host.library.open(it) }.get(id))

        // 2. 建立雙人世界並開啟
        host.create("測試之家", "", listOf("char_cinnamon_roll", id))
        pump(4000) { host.state.value?.characters?.size == 2 }
        val st = host.state.value
        assertNotNull(st)
        assertEquals(2, st!!.characters.size)
        assertEquals("第二位居民應觸發加蓋", 5, st.frame.rooms.size)
        assertTrue(st.relations.size == 2)

        // 3. 送禮
        val msg = runBlocking { host.give("core:item/cookie", "char_cinnamon_roll") }
        assertNotNull(msg)
        println("送禮結果：${msg!!.message}")
        pump(2500)
        shot(activity, "app_home_two")
        // 以匯入的角色為焦點再渲染一次（同一個世界、同一套渲染器）
        val v = oc.engine.render2d.SceneView(activity)
        v.library = AppearanceLibrary { host.library.open(it) }
        v.followId = id; v.fixedTimeSec = 2.1f
        val w = activity.window.decorView.width; val h = activity.window.decorView.height
        v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY))
        v.layout(0, 0, w, h)
        v.submit(host.state.value!!.frame)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        v.draw(Canvas(bmp))
        File(out, "app_imported_char.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        host.onBackground(); pump(300)
    }
}
