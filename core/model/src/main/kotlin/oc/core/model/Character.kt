package oc.core.model

import kotlinx.serialization.Serializable

/** 年齡階段。未成年階段在核心層被強制排除於任何戀愛與親密互動之外（K6）。 */
enum class AgeStage(val label: String, val isMinor: Boolean) {
    CHILD("兒童", true),
    TEEN("少年", true),
    YOUNG_ADULT("青年", false),
    ADULT("成年", false),
    ELDER("年長", false),
    /** 無固定年齡的存在（神明、精靈…）。預設不允許戀愛，需玩家明確設定為成年階段。 */
    AGELESS("無年齡", true),
}

object AgeGate {
    /** 戀愛與親密互動的唯一判斷入口。任何內容包或設定都不可繞過。 */
    fun romanceAllowed(a: CharacterProfile, b: CharacterProfile): Boolean =
        !a.ageStage.isMinor && !b.ageStage.isMinor && a.id != b.id
}

@Serializable
data class Chronotype(val wakeHour: Int = 7, val sleepHour: Int = 23) {
    init {
        require(wakeHour in 0..23 && sleepHour in 0..23 && wakeHour != sleepHour)
    }
}

/** 說話風格（規格 §5.5）。數值 0–100。 */
@Serializable
data class SpeechStyle(
    val politeness: Int = 50,
    val directness: Int = 50,
    val verbosity: Int = 50,
    val catchphrases: List<String> = emptyList(),
    /** 口頭禪出現率上限（每 10 句最多幾句）。 */
    val catchphraseRate: Int = 2,
    val selfReference: String = "我",
    val playerCallName: String = "你",
)

/** 外觀素材引用：與人格資料分離，可替換而不影響人生紀錄（規格 §1.3）。 */
@Serializable
data class AppearanceRef(val assetId: String)

/** 角色的「人」：身份、人格、喜好。可被玩家編輯，不含任何即時狀態。 */
@Serializable
data class CharacterProfile(
    val id: CharacterId,
    val name: String,
    val nickname: String = "",
    val pronoun: String = "TA",
    val ageStage: AgeStage = AgeStage.YOUNG_ADULT,
    val species: List<String> = emptyList(),
    /** 身體結構標籤：quadruped、tail、wings…，決定可用的動作與互動。 */
    val bodyTags: Set<String> = emptySet(),
    val identity: List<String> = emptyList(),
    val backstory: String = "",
    val personality: Personality = Personality(),
    val traits: List<ContentId> = emptyList(),
    /** 喜好與厭惡以互動標籤表示，例如 sweets、sunlight、bath。 */
    val likes: Set<String> = emptySet(),
    val dislikes: Set<String> = emptySet(),
    val chronotype: Chronotype = Chronotype(),
    val speech: SpeechStyle = SpeechStyle(),
    val appearance: AppearanceRef,
) {
    val displayName: String get() = nickname.ifBlank { name }
}
