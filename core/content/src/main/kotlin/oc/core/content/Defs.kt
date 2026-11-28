package oc.core.content

import kotlinx.serialization.Serializable
import oc.core.model.Band
import oc.core.model.ContentId
import oc.core.model.Emotion
import oc.core.model.Lane
import oc.core.model.NeedKind
import oc.core.model.RelAxis
import oc.core.model.Weather

@Serializable
data class NeedDef(
    val kind: NeedKind,
    /** 每遊戲小時下降量；負值代表會自然回升。 */
    val decayPerHour: Float,
    /** 低於此值進入「危急」頻帶。 */
    val criticalBelow: Float = 0f,
    /** 低於此值進入「強烈需求」頻帶並掛上提示心情小卡。 */
    val lowBelow: Float = 25f,
    val lowMoodlet: String? = null,
)

@Serializable
data class TraitDef(
    val id: String,
    val name: String,
    val description: String,
    /** 需求衰減倍率。 */
    val needDecay: Map<NeedKind, Float> = emptyMap(),
    /** 互動標籤 → 效用倍率。 */
    val tagAffinity: Map<String, Float> = emptyMap(),
    /** 被撫摸時的反應傾向：正值偏開心，負值偏害羞或不耐。 */
    val petAffinity: Float = 0f,
    val excludes: List<String> = emptyList(),
) {
    val effectCount: Int get() = needDecay.size + tagAffinity.size + (if (petAffinity != 0f) 1 else 0)
}

@Serializable
enum class Stacking { REFRESH, STACK }

@Serializable
data class MoodletDef(
    val id: String,
    val name: String,
    val description: String,
    val emotions: Map<Emotion, Float>,
    val durationMin: Int,
    val stacking: Stacking = Stacking.REFRESH,
    val maxStacks: Int = 1,
)

@Serializable
data class SlotDef(
    /** 相對家具中心的 x 偏移（dp）。 */
    val dx: Float,
    val lane: Lane,
    /** -1 面向左、1 面向右、0 保持原方向。 */
    val facing: Int = 0,
)

@Serializable
data class FurnitureDef(
    val id: String,
    val name: String,
    val category: String,
    val width: Float,
    val lane: Lane = Lane.BACK,
    /** 程式繪製美術的鍵；工坊素材上線後改為素材引用。 */
    val art: String,
    val slots: List<SlotDef> = emptyList(),
    val interactions: List<String> = emptyList(),
    val ownable: Boolean = false,
    val price: Int = 0,
)

@Serializable
enum class TargetKind { SELF, FURNITURE, CHARACTER }

@Serializable
data class InteractionDef(
    val id: String,
    val name: String,
    /** 用於日誌與泡泡，例如「看書」。 */
    val verb: String,
    val target: TargetKind,
    val pose: String,
    val tags: List<String> = emptyList(),
    val minMinutes: Int,
    val maxMinutes: Int,
    /** 每遊戲小時的需求變化。 */
    val needGain: Map<NeedKind, Float> = emptyMap(),
    val band: Band = Band.LEISURE,
    val finishMoodlet: String? = null,
    val requiresBody: List<String> = emptyList(),
    /** 可進行的時段 [from, to)，可跨午夜；null 為不限。 */
    val hours: List<Int>? = null,
    val weather: List<Weather>? = null,
    val ownerOnly: Boolean = false,
    /** 角色自己決定的閒晃類互動會在房間內隨機挑位置。 */
    val roam: Boolean = false,
    /** 觀察日誌模板；可用 {name} {verb} {furniture} {room} {duration} {item}；雙人互動用 {a} {b} {topic}。 */
    val journal: List<String> = emptyList(),
    /** 雙人互動完成時的關係變化（融洽 ×1.5、尷尬時大幅打折）。 */
    val relationGain: Map<RelAxis, Float> = emptyMap(),
    /** 發起者對對象的熟悉度至少要多少才會考慮這個互動。 */
    val minFamiliarity: Float = 0f,
    /** 邀約時的說法，例如「聊聊天」。 */
    val inviteVerb: String? = null,
    /** false：只由玩家或事件觸發，角色不會自己選。 */
    val autonomous: Boolean = true,
)

@Serializable
enum class ItemCategory(val label: String) { FOOD("食物"), DRINK("飲料"), GIFT("禮物"), TOY("玩具") }

@Serializable
data class ItemDef(
    val id: String,
    val name: String,
    val description: String,
    val category: ItemCategory,
    /** 程式繪製圖示的鍵。 */
    val art: String,
    val tags: List<String> = emptyList(),
    /** 吃完、喝完時一次給予的需求變化。 */
    val needGain: Map<NeedKind, Float> = emptyMap(),
    /** 新世界背包裡的初始數量。 */
    val starter: Int = 0,
    /** 每天早上 6 點補給的數量。 */
    val dailyRefill: Int = 0,
)

@Serializable
data class ContentPack(
    val id: String,
    val version: Int,
    val needs: List<NeedDef> = emptyList(),
    val traits: List<TraitDef> = emptyList(),
    val moodlets: List<MoodletDef> = emptyList(),
    val furniture: List<FurnitureDef> = emptyList(),
    val interactions: List<InteractionDef> = emptyList(),
    val items: List<ItemDef> = emptyList(),
)

fun cid(raw: String) = ContentId(raw)
