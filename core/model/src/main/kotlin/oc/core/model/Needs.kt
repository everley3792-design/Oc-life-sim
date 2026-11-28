package oc.core.model

/** 基本需求（規格 §7.1）。數值 0–100，100 表示完全滿足。 */
enum class NeedKind(val label: String) {
    HUNGER("飽足"),
    THIRST("解渴"),
    ENERGY("精力"),
    HYGIENE("清潔"),
    COMFORT("舒適"),
    SAFETY("安全感"),
    FUN("娛樂"),
    SOCIAL("社交"),
    SOLITUDE("獨處"),
}

/** 12 個情緒通道（D.5）。 */
enum class Emotion(val label: String) {
    HAPPY("開心"), CALM("平靜"), EXCITED("興奮"), SHY("害羞"), PROUD("驕傲"), BORED("無聊"),
    IRRITATED("煩躁"), SAD("難過"), ANXIOUS("焦慮"), ANGRY("生氣"), LONELY("孤單"), MOVED("感動"),
}

/** 行為優先頻帶（D.4，對應規格 §6.2）。數字越小越優先。 */
enum class Band(val rank: Int, val label: String) {
    CRITICAL(0, "危急"),
    STRONG_NEED(1, "強烈需求"),
    COMMITMENT(2, "承諾"),
    SOCIAL_INVITE(3, "社交邀請"),
    GOAL(4, "目標"),
    HABIT(5, "習慣"),
    LEISURE(6, "娛樂"),
    IDLE(7, "小動作"),
}

/** 房間內的深度軌道（C.8）。 */
enum class Lane(val label: String) { BACK("後排"), MID("走道"), FRONT("前景") }
