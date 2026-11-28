package oc.lifesim

import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Looper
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

/** 冒煙測試：真的啟動 App、讓模擬跑起來、渲染含介面的完整畫面。 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w400dp-h820dp-hdpi")
class AppSmokeTest {
    @Test
    fun launchesSimulatesAndRenders() {
        val controller = Robolectric.buildActivity(MainActivity::class.java).setup()
        val activity = controller.get()
        val host = (activity.application as OcApp).host
        host.start()
        repeat(40) { Thread.sleep(50); shadowOf(Looper.getMainLooper()).idle() }
        val state = host.state.value
        assertNotNull("模擬應該已經發布狀態", state)
        assertTrue(state!!.characters.any { it.name == "肉桂捲" })
        assertTrue(state.frame.furniture.size >= 18)

        val root = activity.window.decorView
        val bmp = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        root.draw(Canvas(bmp))
        val out = File("build/snapshots").apply { mkdirs() }
        File(out, "app_home.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        host.stop()
        Thread.sleep(200)
    }
}
