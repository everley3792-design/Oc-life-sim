package oc.core.model

import kotlinx.serialization.Serializable

/** 關係的 8 個軸（MVP；Alpha 擴充至 14 軸）。全部 0–100。 */
enum class RelAxis(val label: String) {
    AFFINITY("好感"),
    TRUST("信任"),
    FAMILIARITY("熟悉"),
    CLOSENESS("親密"),
    EASE("自在"),
    RESPECT("尊重"),
    RESENTMENT("不滿"),
    RAPPORT("默契"),
}

/** 有向關係：A 對 B 的感覺不必等於 B 對 A。 */
@Serializable
class Relationship(
    val from: CharacterId,
    val to: CharacterId,
    val axes: MutableMap<RelAxis, Float> = mutableMapOf(),
    var firstMetGameMs: Long = -1,
    var lastInteractionGameMs: Long = -1,
    var interactions: Int = 0,
    /** 玩家自訂標籤；有值時顯示它而不是自動判定的類型。 */
    var customLabel: String? = null,
) {
    operator fun get(axis: RelAxis): Float = axes[axis] ?: 0f

    fun add(axis: RelAxis, delta: Float) {
        axes[axis] = (get(axis) + delta).coerceIn(0f, 100f)
    }

    /** 由數值推導的關係類型（§8.2，MVP 不含戀愛類型）。 */
    val type: String
        get() {
            customLabel?.let { return it }
            val fam = get(RelAxis.FAMILIARITY)
            val aff = get(RelAxis.AFFINITY)
            return when {
                fam < 3f -> "陌生人"
                get(RelAxis.RESENTMENT) >= 50f && get(RelAxis.RESENTMENT) > aff -> "關係緊張"
                fam < 15f -> "初識"
                aff < 30f -> "熟人"
                aff < 55f -> "普通朋友"
                aff < 78f || get(RelAxis.TRUST) < 60f -> "好朋友"
                else -> "摯友"
            }
        }
}
