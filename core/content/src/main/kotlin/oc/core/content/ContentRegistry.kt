package oc.core.content

import kotlinx.serialization.json.Json
import oc.core.model.ContentId
import oc.core.model.NeedKind

class ContentValidationException(val errors: List<String>) :
    IllegalArgumentException("內容驗證失敗（${errors.size} 項）：\n" + errors.joinToString("\n") { "• $it" })

/** 合併後、已驗證的內容。模擬只透過這裡讀取內容定義。 */
class ContentRegistry private constructor(
    val needs: Map<NeedKind, NeedDef>,
    val traits: Map<ContentId, TraitDef>,
    val moodlets: Map<ContentId, MoodletDef>,
    val furniture: Map<ContentId, FurnitureDef>,
    val interactions: Map<ContentId, InteractionDef>,
    val items: Map<ContentId, ItemDef>,
) {
    fun need(kind: NeedKind) = needs.getValue(kind)
    fun trait(id: ContentId) = traits.getValue(id)
    fun moodlet(id: ContentId) = moodlets.getValue(id)
    fun furniture(id: ContentId) = furniture.getValue(id)
    fun interaction(id: ContentId) = interactions.getValue(id)
    fun item(id: ContentId) = items.getValue(id)

    val selfInteractions: List<InteractionDef> by lazy { interactions.values.filter { it.target == TargetKind.SELF && it.autonomous } }
    val socialInteractions: List<InteractionDef> by lazy { interactions.values.filter { it.target == TargetKind.CHARACTER && it.autonomous } }

    companion object {
        val json = Json { ignoreUnknownKeys = false; isLenient = false }

        fun parse(text: String): ContentPack = json.decodeFromString(ContentPack.serializer(), text)

        fun build(packs: List<ContentPack>): ContentRegistry {
            val errors = mutableListOf<String>()
            fun <T> collect(kind: String, items: List<T>, idOf: (T) -> String): Map<ContentId, T> {
                val out = LinkedHashMap<ContentId, T>()
                items.forEach { item ->
                    val raw = idOf(item)
                    if (!ContentId.isValid(raw)) { errors += "$kind ID 格式錯誤：$raw"; return@forEach }
                    val id = ContentId(raw)
                    if (id.kind != kind) errors += "$raw 的類型應為 $kind"
                    if (out.put(id, item) != null) errors += "重複 ID：$raw"
                }
                return out
            }

            val needs = packs.flatMap { it.needs }.associateBy { it.kind }
            NeedKind.entries.filter { it !in needs }.forEach { errors += "缺少需求定義：${it.label}" }
            val traits = collect("trait", packs.flatMap { it.traits }) { it.id }
            val moodlets = collect("moodlet", packs.flatMap { it.moodlets }) { it.id }
            val furniture = collect("furniture", packs.flatMap { it.furniture }) { it.id }
            val interactions = collect("interaction", packs.flatMap { it.interactions }) { it.id }
            val items = collect("item", packs.flatMap { it.items }) { it.id }
            items.forEach { (id, item) ->
                if (item.starter !in 0..99 || item.dailyRefill !in 0..9) errors += "物品 $id 數量設定超出範圍"
                item.needGain.values.forEach { if (!it.isFinite() || it !in -100f..100f) errors += "物品 $id 需求變化超出 ±100" }
            }

            fun checkMoodlet(owner: String, raw: String?) {
                if (raw != null && ContentId(raw) !in moodlets) errors += "$owner 引用不存在的心情小卡 $raw"
            }

            needs.values.forEach { n ->
                checkMoodlet("需求 ${n.kind.label}", n.lowMoodlet)
                if (!n.decayPerHour.isFinite()) errors += "需求 ${n.kind.label} 衰減值非有限數"
                if (n.criticalBelow > n.lowBelow) errors += "需求 ${n.kind.label} 的危急門檻高於低落門檻"
            }

            traits.forEach { (id, t) ->
                if (t.effectCount < 2) errors += "特質 $id 至少需要 2 項實際效果（目前 ${t.effectCount}）"
                t.excludes.forEach { ex ->
                    val exId = ContentId(ex)
                    val other = traits[exId]
                    if (other == null) errors += "特質 $id 的互斥對象 $ex 不存在"
                    else if (id.value !in other.excludes) errors += "特質互斥必須雙向：$id ↔ $ex"
                }
                (t.needDecay.values + t.tagAffinity.values).forEach {
                    if (!it.isFinite() || it < 0f || it > 5f) errors += "特質 $id 的倍率超出 0–5：$it"
                }
            }

            moodlets.forEach { (id, m) ->
                if (m.durationMin <= 0) errors += "心情小卡 $id 持續時間必須 > 0"
                if (m.emotions.isEmpty()) errors += "心情小卡 $id 沒有任何情緒貢獻"
                if (m.maxStacks < 1) errors += "心情小卡 $id 的 maxStacks 必須 ≥ 1"
            }

            val advertised = mutableSetOf<ContentId>()
            furniture.forEach { (id, f) ->
                if (f.width <= 0f) errors += "家具 $id 寬度必須 > 0"
                f.interactions.forEach { raw ->
                    val iid = ContentId(raw)
                    val def = interactions[iid]
                    when {
                        def == null -> errors += "家具 $id 提供不存在的互動 $raw"
                        def.target != TargetKind.FURNITURE -> errors += "家具 $id 不能提供非家具互動 $raw"
                        else -> advertised += iid
                    }
                }
                if (f.interactions.isNotEmpty() && f.slots.isEmpty()) errors += "家具 $id 有互動但沒有使用位"
                if (f.category != "decor" && f.interactions.size < 2) errors += "家具 $id 至少需要 2 種互動（規格 §12）"
            }

            interactions.forEach { (id, i) ->
                if (i.minMinutes <= 0 || i.maxMinutes < i.minMinutes) errors += "互動 $id 持續時間不合法"
                if (i.target == TargetKind.FURNITURE && id !in advertised) errors += "互動 $id 沒有任何家具提供"
                if (i.target == TargetKind.CHARACTER && i.relationGain.isEmpty()) errors += "雙人互動 $id 沒有任何關係變化"
                if (i.target != TargetKind.CHARACTER && i.relationGain.isNotEmpty()) errors += "互動 $id 不是雙人互動，不能有關係變化"
                i.relationGain.values.forEach { if (!it.isFinite() || it !in -20f..20f) errors += "互動 $id 單次關係變化超出 ±20" }
                i.needGain.forEach { (need, perHour) ->
                    val total = perHour * i.maxMinutes / 60f
                    when {
                        !perHour.isFinite() || perHour !in -1200f..1200f -> errors += "互動 $id 的 ${need.label} 變化超出 ±1200/小時"
                        total !in -100f..100f && i.target == TargetKind.SELF || total !in -100f..200f ->
                            errors += "互動 $id 單次完成的 ${need.label} 總變化 ${total.toInt()} 超出上限"
                    }
                }
                i.hours?.let { if (it.size != 2 || it.any { h -> h !in 0..24 }) errors += "互動 $id 的時段格式應為 [from, to]" }
                checkMoodlet("互動 $id", i.finishMoodlet)
                if (i.journal.isEmpty()) errors += "互動 $id 缺少觀察日誌模板"
            }

            if (errors.isNotEmpty()) throw ContentValidationException(errors)
            return ContentRegistry(needs, traits, moodlets, furniture, interactions, items)
        }

        /** 載入內建內容包（classpath: /content/core.json）。 */
        fun builtin(): ContentRegistry {
            val text = ContentRegistry::class.java.getResourceAsStream("/content/core.json")
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                ?: error("找不到內建內容包 /content/core.json")
            return build(listOf(parse(text)))
        }
    }
}
