package oc.engine.render2d

/**
 * 渲染器自己的視圖模型。渲染層不依賴模擬核心（D.2），
 * 由 App 把模擬快照轉成 SceneFrame 再交給渲染器。
 */
data class SceneFrame(
    val hourFloat: Float,
    val minuteOfDay: Int,
    val weather: String,
    val rooms: List<RoomView>,
    val furniture: List<FurnitureView>,
    val characters: List<CharacterView>,
)

data class RoomView(val id: String, val x0: Float, val width: Float, val wallpaper: String, val floor: String)

enum class LaneView { BACK, MID, FRONT }

data class FurnitureView(
    val id: String,
    val art: String,
    val x: Float,
    val width: Float,
    val lane: LaneView,
    /** 正在被使用（電視開著、爐火點著…）。 */
    val inUse: Boolean,
)

enum class BubbleIcon { HEART, ZZZ, NOTE, DROP, BOWL, SPARKLE, ANGER, SWEAT, BOOK, SUN, RAIN, LONELY, CUP, QUESTION, STAR, BATH }

enum class ReactionView { NONE, HAPPY, SHY, ANNOYED, SLEEPY }

data class CharacterView(
    val id: String,
    val appearanceId: String,
    val x: Float,
    val lane: LaneView,
    val facing: Int,
    /** idle / walk / sit / sleep / lie / eat / drink / read / work / cook / play / dance / talk / stretch */
    val pose: String,
    val moving: Boolean,
    /** 坐在沙發、躺在床上時往上抬的高度（dp）。 */
    val liftDp: Float,
    val reaction: ReactionView,
    val bubble: BubbleIcon?,
    val blush: Boolean,
)

object SceneMetrics {
    const val ROOM_HEIGHT = 440f
    const val FLOOR_TOP = 300f
    const val ROOF_HEIGHT = 64f
    const val GROUND_HEIGHT = 26f

    fun footY(lane: LaneView) = when (lane) { LaneView.BACK -> 332f; LaneView.MID -> 374f; LaneView.FRONT -> 416f }
    fun baseY(lane: LaneView) = when (lane) { LaneView.BACK -> 328f; LaneView.MID -> 370f; LaneView.FRONT -> 412f }
    fun laneScale(lane: LaneView) = when (lane) { LaneView.BACK -> 0.92f; LaneView.MID -> 0.96f; LaneView.FRONT -> 1f }
}
