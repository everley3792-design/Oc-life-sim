package oc.core.model

import kotlinx.serialization.Serializable

/** 原創 24 維人格模型（規格 §5.2）。數值 0–100，50 為中性。 */
enum class Dim(val label: String) {
    SOCIABILITY("社交活躍度"),
    INITIATIVE("社交主動性"),
    SENSITIVITY("情緒敏感度"),
    STABILITY("情緒穩定度"),
    CURIOSITY("好奇心"),
    ADVENTURE("冒險傾向"),
    CREATIVITY("創造力"),
    RESPONSIBILITY("責任感"),
    EMPATHY("同理心"),
    COMPETITIVENESS("競爭心"),
    CONFIDENCE("自信程度"),
    EXPRESSIVENESS("表達欲"),
    CONFLICT("衝突傾向"),
    INDEPENDENCE("獨立程度"),
    DEPENDENCE("依賴傾向"),
    HUMOR("幽默感"),
    ROMANCE("浪漫程度"),
    PERFECTIONISM("完美主義"),
    IMPULSIVITY("衝動程度"),
    PATIENCE("耐心"),
    ORDERLINESS("守序程度"),
    EMOTIONAL_DISPLAY("情感表達程度"),
    ADAPTABILITY("新環境適應力"),
    RISK_TOLERANCE("風險承受能力"),
}

@Serializable
data class Personality(val values: Map<Dim, Int> = emptyMap()) {
    init {
        values.forEach { (d, v) -> require(v in 0..100) { "人格維度 ${d.label} 超出 0–100：$v" } }
    }

    operator fun get(dim: Dim): Int = values[dim] ?: 50

    /** 正規化到 -1..1，0 為中性。 */
    fun norm(dim: Dim): Float = (get(dim) - 50) / 50f

    fun with(dim: Dim, value: Int) = Personality(values + (dim to value.coerceIn(0, 100)))
}
