package oc.core.model

import kotlinx.serialization.Serializable

/** 實例資料的 ID（世界中實際存在的東西）。 */
@Serializable
@JvmInline
value class CharacterId(val value: String) {
    override fun toString() = value
}

@Serializable
@JvmInline
value class FurnitureId(val value: String) {
    override fun toString() = value
}

@Serializable
@JvmInline
value class RoomId(val value: String) {
    override fun toString() = value
}

/**
 * 內容資料的 ID：`命名空間:類型/名稱`，例如 `core:furniture/bookshelf_oak`。
 * 內容由內容包定義，實例永遠只以 ContentId 引用內容。
 */
@Serializable
@JvmInline
value class ContentId(val value: String) {
    val namespace: String get() = value.substringBefore(':')
    val kind: String get() = value.substringAfter(':').substringBefore('/')
    val name: String get() = value.substringAfter('/')

    override fun toString() = value

    companion object {
        val PATTERN = Regex("^[a-z0-9_]+:[a-z_]+/[a-z0-9_]+$")
        fun isValid(raw: String) = PATTERN.matches(raw)
    }
}
