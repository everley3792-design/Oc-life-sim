package oc.lifesim

import oc.core.content.ContentRegistry
import oc.core.model.Emotion
import oc.core.model.GameTime
import oc.core.model.Lane
import oc.core.model.NeedKind
import oc.core.model.Phase
import oc.core.model.ReactionKind
import oc.core.model.TimeSpeed
import oc.core.sim.Simulation
import oc.core.text.JournalLine
import oc.engine.render2d.BubbleIcon
import oc.engine.render2d.CharacterView
import oc.engine.render2d.FurnitureView
import oc.engine.render2d.LaneView
import oc.engine.render2d.ReactionView
import oc.engine.render2d.RoomView
import oc.engine.render2d.SceneFrame

data class NeedRow(val label: String, val value: Float)

data class CharacterCard(
    val id: String,
    val name: String,
    val activity: String,
    val mood: String,
    val moodlets: List<String>,
    val needs: List<NeedRow>,
    val traits: List<String>,
    val trust: Int,
)

data class HostState(
    val frame: SceneFrame,
    val time: String,
    val day: String,
    val weather: String,
    val speed: TimeSpeed,
    val characters: List<CharacterCard>,
    val journal: List<JournalLine>,
)

/** 把模擬狀態轉成渲染器與介面需要的不可變資料。只在模擬執行緒上呼叫。 */
object SceneMapper {

    fun map(sim: Simulation, content: ContentRegistry, realMs: Long, journal: List<JournalLine>): HostState {
        val w = sim.world
        val inUse = w.characters.mapNotNull { s -> s.activity?.takeIf { it.phase != Phase.APPROACH }?.furnitureId }.toSet()
        val furniture = w.furniture.map { f ->
            val def = content.furniture(f.defId)
            FurnitureView(f.id.value, def.art, f.x, def.width, lane(def.lane), f.id in inUse)
        }
        val characters = w.characters.map { s ->
            val p = w.profile(s.id)
            val act = s.activity
            val moving = act != null && act.phase == Phase.APPROACH
            val pose = act?.pose ?: "idle"
            val art = act?.furnitureId?.let { fid -> content.furniture(w.furniture(fid).defId).art }
            val lift = if (act == null || moving) 0f else when {
                art == "bed" && pose == "sleep" -> 30f
                art == "sofa" && (pose == "sit" || pose == "sleep") -> 24f
                art == "bathtub" -> 10f
                else -> 0f
            }
            val (emotion, _) = sim.dominantEmotion(s.id)
            CharacterView(
                id = s.id.value, appearanceId = p.appearance.assetId, x = s.x, lane = lane(s.lane), facing = s.facing,
                pose = pose, moving = moving, liftDp = lift,
                reaction = when (s.reaction?.kind) {
                    ReactionKind.HAPPY -> ReactionView.HAPPY; ReactionKind.SHY -> ReactionView.SHY
                    ReactionKind.ANNOYED -> ReactionView.ANNOYED; ReactionKind.SLEEPY -> ReactionView.SLEEPY
                    null -> ReactionView.NONE
                },
                bubble = bubble(sim, content, s.id.value, realMs),
                blush = emotion == Emotion.SHY,
            )
        }
        val frame = SceneFrame(
            hourFloat = GameTime.hourFloat(w.gameMs), minuteOfDay = GameTime.minuteOfDay(w.gameMs), weather = w.weather.name,
            rooms = w.rooms.map { RoomView(it.id.value, it.x0, it.width, it.wallpaper, it.floor) },
            furniture = furniture, characters = characters,
        )
        val cards = w.characters.map { s ->
            val p = w.profile(s.id)
            val act = s.activity
            val room = w.roomAt(act?.targetX ?: s.x).name
            val activity = when {
                act == null -> "正在想接下來要做什麼"
                act.phase == Phase.APPROACH -> "正走去$room${content.interaction(act.interactionId).verb}"
                else -> "在$room${content.interaction(act.interactionId).verb}"
            }
            val (emotion, strength) = sim.dominantEmotion(s.id)
            CharacterCard(
                id = s.id.value, name = p.displayName, activity = activity,
                mood = if (strength > 0f) emotion.label else "平靜",
                moodlets = s.moodlets.sortedByDescending { it.remainingGameMs }.map { m ->
                    val d = content.moodlet(m.id); if (m.stacks > 1) "${d.name} ×${m.stacks}" else d.name
                },
                needs = NeedKind.entries.map { NeedRow(it.label, s.needs.getValue(it)) },
                traits = p.traits.mapNotNull { content.traits[it]?.name },
                trust = s.playerTrust.toInt(),
            )
        }
        return HostState(
            frame = frame,
            time = GameTime.format(w.gameMs),
            day = "${GameTime.season(w.gameMs).label} · 第 ${GameTime.dayNumber(w.gameMs)} 天",
            weather = w.weather.label,
            speed = w.speed,
            characters = cards,
            journal = journal,
        )
    }

    private fun lane(l: Lane) = when (l) { Lane.BACK -> LaneView.BACK; Lane.MID -> LaneView.MID; Lane.FRONT -> LaneView.FRONT }

    /**
     * 頭頂泡泡（C.5：情境內唯一常駐的提示）。每 11 秒出現約 4 秒，避免畫面一直有東西閃。
     * 優先顯示低落的需求，其次是正在做的事，最後是心情。
     */
    private fun bubble(sim: Simulation, content: ContentRegistry, id: String, realMs: Long): BubbleIcon? {
        val offset = (id.hashCode() and 0xFFF).toLong()
        if ((realMs + offset * 7) % 11_000 > 4_000) return null
        val s = sim.world.characters.first { it.id.value == id }
        val act = s.activity
        if (act != null && act.pose == "sleep" && act.phase == Phase.LOOP) return null
        val low = NeedKind.entries.filter { s.needs.getValue(it) < content.need(it).lowBelow }.minByOrNull { s.needs.getValue(it) }
        if (low != null) return when (low) {
            NeedKind.HUNGER -> BubbleIcon.BOWL
            NeedKind.THIRST -> BubbleIcon.DROP
            NeedKind.ENERGY -> BubbleIcon.ZZZ
            NeedKind.HYGIENE -> BubbleIcon.BATH
            NeedKind.SOCIAL -> BubbleIcon.LONELY
            NeedKind.FUN -> BubbleIcon.QUESTION
            NeedKind.COMFORT, NeedKind.SAFETY, NeedKind.SOLITUDE -> BubbleIcon.SWEAT
        }
        if (act != null && act.phase != Phase.APPROACH) {
            val tags = content.interaction(act.interactionId).tags
            when {
                "reading" in tags -> return BubbleIcon.BOOK
                "music" in tags -> return BubbleIcon.NOTE
                "sunlight" in tags -> return BubbleIcon.SUN
                "rain" in tags -> return BubbleIcon.RAIN
                "sweets" in tags || "food" in tags -> return BubbleIcon.BOWL
                "drink" in tags -> return BubbleIcon.CUP
                "play" in tags -> return BubbleIcon.STAR
                "bath" in tags || "hygiene" in tags -> return BubbleIcon.BATH
                "social_alone" in tags || "cozy" in tags -> return BubbleIcon.HEART
            }
        }
        val (emotion, strength) = sim.dominantEmotion(s.id)
        return when {
            strength <= 0f -> null
            emotion == Emotion.HAPPY || emotion == Emotion.EXCITED || emotion == Emotion.PROUD -> BubbleIcon.SPARKLE
            emotion == Emotion.LONELY -> BubbleIcon.LONELY
            emotion == Emotion.IRRITATED || emotion == Emotion.ANGRY -> BubbleIcon.ANGER
            emotion == Emotion.BORED -> BubbleIcon.QUESTION
            else -> null
        }
    }
}
