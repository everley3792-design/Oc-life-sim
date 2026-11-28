package oc.engine.render2d

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 截圖測試：在沒有模擬器的環境中實際渲染場景，輸出 PNG 供人工檢視與回歸比對。 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w400dp-h820dp-hdpi")
class SceneSnapshotTest {
    private val assets = File("../../app/src/main/assets")
    private val out = File("build/snapshots").apply { mkdirs() }

    private val rooms = listOf(
        RoomView("bedroom", 0f, 360f, "peach", "wood_light"),
        RoomView("living", 360f, 360f, "cream", "wood_warm"),
        RoomView("kitchen", 720f, 360f, "mint", "tile_cream"),
        RoomView("bath", 1080f, 360f, "sky", "tile_blue"),
    )

    private fun furniture(inUse: Set<String> = emptySet()) = listOf(
        FurnitureView("bed", "bed", 95f, 150f, LaneView.BACK, "bed" in inUse),
        FurnitureView("win", "window", 200f, 110f, LaneView.BACK, false),
        FurnitureView("desk", "desk", 295f, 96f, LaneView.BACK, "desk" in inUse),
        FurnitureView("lamp", "lamp", 22f, 36f, LaneView.BACK, false),
        FurnitureView("rug", "rug", 190f, 130f, LaneView.FRONT, false),
        FurnitureView("plant", "plant", 338f, 44f, LaneView.BACK, false),
        FurnitureView("shelf", "bookshelf", 400f, 72f, LaneView.BACK, false),
        FurnitureView("win2", "window", 505f, 110f, LaneView.BACK, false),
        FurnitureView("sofa", "sofa", 505f, 150f, LaneView.BACK, false),
        FurnitureView("radio", "radio", 610f, 44f, LaneView.BACK, false),
        FurnitureView("clock", "clock", 615f, 40f, LaneView.BACK, false),
        FurnitureView("tv", "tv", 670f, 96f, LaneView.BACK, "tv" in inUse),
        FurnitureView("toys", "toybasket", 440f, 54f, LaneView.FRONT, false),
        FurnitureView("fridge", "fridge", 760f, 64f, LaneView.BACK, false),
        FurnitureView("stove", "stove", 860f, 90f, LaneView.BACK, "stove" in inUse),
        FurnitureView("table", "table", 990f, 110f, LaneView.MID, false),
        FurnitureView("sink", "sink", 1130f, 64f, LaneView.BACK, false),
        FurnitureView("tub", "bathtub", 1290f, 150f, LaneView.BACK, false),
    )

    private fun render(name: String, frame: SceneFrame, follow: String = "c", t: Float = 1.3f): File {
        val ctx = RuntimeEnvironment.getApplication()
        val v = SceneView(ctx)
        v.library = AppearanceLibrary { path -> File(assets, path).inputStream() }
        v.followId = follow
        v.fixedTimeSec = t
        val dm = ctx.resources.displayMetrics
        val w = (400 * dm.density).toInt(); val h = (820 * dm.density).toInt()
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
        v.layout(0, 0, w, h)
        v.submit(frame)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        v.draw(Canvas(bmp))
        val f = File(out, "$name.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return f
    }

    private fun ch(x: Float, lane: LaneView = LaneView.MID, pose: String = "idle", facing: Int = -1, lift: Float = 0f,
                   reaction: ReactionView = ReactionView.NONE, bubble: BubbleIcon? = null, moving: Boolean = false) =
        CharacterView("c", "cinnamon_roll", x, lane, facing, pose, moving, lift, reaction, bubble, false)

    @Test
    fun morningIdleWithBubble() {
        val f = render("01_morning_idle", SceneFrame(9.5f, 570, "SUNNY", rooms, furniture(), listOf(ch(190f, bubble = BubbleIcon.SUN))))
        assertTrue(f.length() > 10_000)
    }

    @Test
    fun nightSleepingInBed() {
        render("02_night_sleep", SceneFrame(23.2f, 1392, "SUNNY", rooms, furniture(setOf("bed")),
            listOf(ch(85f, LaneView.BACK, "sleep", lift = 30f))))
    }

    @Test
    fun rainyEveningPettedFacingRight() {
        render("03_rain_petted", SceneFrame(18.2f, 1092, "RAIN", rooms, furniture(setOf("tv")),
            listOf(ch(592f, LaneView.FRONT, "sit", facing = 1, reaction = ReactionView.HAPPY))))
    }

    @Test
    fun cookingInKitchen() {
        render("04_cooking", SceneFrame(12.1f, 726, "CLOUDY", rooms, furniture(setOf("stove")),
            listOf(ch(860f, LaneView.MID, "cook", bubble = BubbleIcon.BOWL))))
    }
}
