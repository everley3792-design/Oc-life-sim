package oc.core.sim

import oc.core.content.ContentRegistry
import oc.core.content.InteractionDef
import oc.core.content.TargetKind
import oc.core.model.CharacterProfile
import oc.core.model.CharacterState
import oc.core.model.Dim
import oc.core.model.Emotion
import oc.core.model.FurnitureInstance
import oc.core.model.GameTime
import oc.core.model.NeedKind
import oc.core.model.WorldState
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.sqrt

/** 一個候選行為及其分數拆解，「為什麼？」面板直接讀這份資料。 */
data class Candidate(
    val interaction: InteractionDef,
    val furniture: FurnitureInstance?,
    val slotIndex: Int,
    val score: Float,
    val factors: List<Pair<String, Float>>,
    val criticalFor: NeedKind? = null,
    /** 雙人互動的對象。 */
    val partner: oc.core.model.CharacterId? = null,
    val label: String = interaction.name,
) {
    fun explain(): String {
        val top = factors.sortedByDescending { abs(it.second - 1f) }.take(3)
            .joinToString("、") { (k, v) -> if (k.startsWith("+")) "${k.drop(1)} +${"%.2f".format(v)}" else "$k ×${"%.2f".format(v)}" }
        return "$label（${"%.2f".format(score)}）← $top"
    }
}

/** L2 效用選擇器（D.4）。只負責「現在最想做什麼」，不執行任何行為。 */
internal class UtilitySelector(
    private val world: WorldState,
    private val content: ContentRegistry,
    private val mood: MoodSystem,
) {
    private val rng = Rng(world, "ai")

    /** 標籤 → 人格維度權重。行為差異來自人格，而不是骰子。 */
    private val tagDims: Map<String, List<Pair<Dim, Float>>> = mapOf(
        "social" to listOf(Dim.SOCIABILITY to 0.4f),
        "social_alone" to listOf(Dim.DEPENDENCE to 0.35f, Dim.EMOTIONAL_DISPLAY to 0.15f),
        "quiet" to listOf(Dim.SOCIABILITY to -0.25f, Dim.PATIENCE to 0.2f),
        "creative" to listOf(Dim.CREATIVITY to 0.5f),
        "learning" to listOf(Dim.CURIOSITY to 0.4f),
        "reading" to listOf(Dim.CURIOSITY to 0.3f, Dim.PATIENCE to 0.2f),
        "explore" to listOf(Dim.CURIOSITY to 0.5f, Dim.ADVENTURE to 0.3f),
        "tidy" to listOf(Dim.ORDERLINESS to 0.6f, Dim.PERFECTIONISM to 0.3f),
        "active" to listOf(Dim.ADVENTURE to 0.3f, Dim.IMPULSIVITY to 0.2f),
        "play" to listOf(Dim.IMPULSIVITY to 0.25f, Dim.HUMOR to 0.15f),
        "silly" to listOf(Dim.HUMOR to 0.4f, Dim.IMPULSIVITY to 0.3f),
        "rest" to listOf(Dim.ADVENTURE to -0.15f),
        "cozy" to listOf(Dim.SENSITIVITY to 0.2f),
        "music" to listOf(Dim.EXPRESSIVENESS to 0.3f),
        "cooking" to listOf(Dim.CREATIVITY to 0.3f, Dim.RESPONSIBILITY to 0.2f),
        "collection" to listOf(Dim.PERFECTIONISM to 0.3f, Dim.PATIENCE to 0.2f),
        "noisy" to listOf(Dim.SENSITIVITY to -0.25f),
    )

    private val moodTags: Map<Emotion, Map<String, Float>> = mapOf(
        Emotion.BORED to mapOf("fun" to 1.3f, "play" to 1.3f, "explore" to 1.3f),
        Emotion.IRRITATED to mapOf("quiet" to 1.2f, "cozy" to 1.2f, "noisy" to 0.7f),
        Emotion.SAD to mapOf("cozy" to 1.3f, "sweets" to 1.3f),
        Emotion.LONELY to mapOf("social_alone" to 1.6f, "social" to 1.5f),
        Emotion.HAPPY to mapOf("play" to 1.15f, "music" to 1.15f),
        Emotion.ANXIOUS to mapOf("cozy" to 1.3f, "quiet" to 1.3f, "noisy" to 0.6f),
    )

    fun candidates(profile: CharacterProfile, state: CharacterState): List<Candidate> {
        val out = ArrayList<Candidate>()
        val critical = criticalNeed(state)
        for (f in world.furniture) {
            val fdef = content.furniture(f.defId)
            for (raw in fdef.interactions) {
                val def = content.interaction(oc.core.model.ContentId(raw))
                if (!available(profile, state, def)) continue
                if (def.ownerOnly && f.owner != null && f.owner != profile.id) continue
                val slot = fdef.slots.indices.firstOrNull { it !in f.reservations } ?: continue
                out += score(profile, state, def, f, slot, critical)
            }
        }
        for (def in content.selfInteractions) {
            if (!available(profile, state, def)) continue
            out += score(profile, state, def, null, -1, critical)
        }
        for (other in world.characters) {
            if (other.id == state.id || !socialTargetAvailable(other)) continue
            state.blocked["social:${other.id}"]?.let { if (world.gameMs < it) continue }
            val rel = world.relation(state.id, other.id) ?: continue
            val otherProfile = world.profile(other.id)
            for (def in content.socialInteractions) {
                if (!available(profile, state, def)) continue
                if (def.requiresBody.any { it !in otherProfile.bodyTags }) continue
                if (rel[oc.core.model.RelAxis.FAMILIARITY] < def.minFamiliarity) continue
                val needsComfort = mood.dominant(other).first in setOf(Emotion.SAD, Emotion.LONELY, Emotion.ANXIOUS)
                if ("comfort" in def.tags && !needsComfort) continue
                out += socialScore(profile, state, def, other, rel, critical, needsComfort)
            }
        }
        if (critical != null) {
            val addressing = out.filter { (it.interaction.needGain[critical] ?: 0f) > 0f }
            if (addressing.isNotEmpty()) return addressing.map { it.copy(criticalFor = critical) }.sortedByDescending { it.score }
        }
        return out.sortedByDescending { it.score }
    }

    fun choose(profile: CharacterProfile, state: CharacterState): Pair<Candidate?, List<Candidate>> {
        val ranked = candidates(profile, state)
        if (ranked.isEmpty()) return null to ranked
        val top = ranked.take(SimConfig.TOP_K)
        // 衝動程度決定 softmax 溫度：守序角色幾乎總選最高分，衝動角色常選次佳。
        val t = 0.08f + 0.32f * (profile.personality[Dim.IMPULSIVITY] / 100f)
        val best = top.first().score
        val weights = top.map { exp(((it.score - best) / (t * max(best, 0.05f))).toDouble()).toFloat() }
        var r = rng.nextFloat() * weights.sum()
        for (i in top.indices) { r -= weights[i]; if (r <= 0f) return top[i] to ranked }
        return top.last() to ranked
    }

    /** 對方正在睡覺、處於危急狀態、已經在跟別人互動或有承諾時，不會被邀請。 */
    fun socialTargetAvailable(other: CharacterState): Boolean {
        val a = other.activity ?: return true
        if (a.partnerId != null) return false
        if (a.pose == "sleep" && a.phase == oc.core.model.Phase.LOOP) return false
        return a.band.rank > oc.core.model.Band.COMMITMENT.rank
    }

    private fun socialScore(
        profile: CharacterProfile, state: CharacterState, def: InteractionDef, other: CharacterState,
        rel: oc.core.model.Relationship, critical: NeedKind?, needsComfort: Boolean,
    ): Candidate {
        val base = score(profile, state, def, null, -1, critical)
        val factors = base.factors.toMutableList()
        var s = base.score
        fun mul(label: String, m: Float) { if (m != 1f) { s *= m; factors += label to m } }
        val aff = rel[oc.core.model.RelAxis.AFFINITY]
        val res = rel[oc.core.model.RelAxis.RESENTMENT]
        mul("關係", (1f + 0.6f * aff / 100f - 0.8f * res / 100f).coerceIn(0.2f, 1.8f))
        mul("主動性", 0.7f + 0.6f * profile.personality[Dim.INITIATIVE] / 100f)
        val fam = rel[oc.core.model.RelAxis.FAMILIARITY]
        if ("greet" in def.tags) mul(if (fam < 10f) "還不熟" else "已經熟了", if (fam < 10f) 2.2f else 0.15f)
        if (needsComfort && "comfort" in def.tags) mul("對方心情不好", 2f + profile.personality.norm(Dim.EMPATHY))
        mul("距離", 1f / (1f + abs(other.x - state.x) / 900f))
        val socialToday = state.recent.count {
            world.gameMs - it.endedGameMs < GameTime.MS_PER_DAY && content.interactions[it.interactionId]?.target == oc.core.content.TargetKind.CHARACTER
        }
        if (socialToday > 0) mul("今天已社交 $socialToday 次", 1f / (1f + 0.22f * socialToday))
        if (state.needs.getValue(NeedKind.SOCIAL) > 80f) mul("社交需求已滿", 0.6f)
        state.recent.lastOrNull { it.interactionId.value == def.id }?.let {
            val since = (world.gameMs - it.endedGameMs).toFloat()
            if (since < SimConfig.NOVELTY_WINDOW_GAME_MS) mul("剛和人互動過", 0.4f + 0.6f * since / SimConfig.NOVELTY_WINDOW_GAME_MS)
        }
        val name = world.profile(other.id).displayName
        return Candidate(def, null, -1, s, factors, partner = other.id, label = "和${name}${def.verb}")
    }

    fun criticalNeed(state: CharacterState): NeedKind? =
        NeedKind.entries.filter { state.needs.getValue(it) < content.need(it).criticalBelow }
            .minByOrNull { state.needs.getValue(it) }

    private fun available(profile: CharacterProfile, state: CharacterState, def: InteractionDef): Boolean {
        if (def.requiresBody.any { it !in profile.bodyTags }) return false
        def.hours?.let { (from, to) -> if (!GameTime.hourInWindow(GameTime.hourFloat(world.gameMs), from, to)) return false }
        def.weather?.let { if (world.weather !in it) return false }
        state.blocked[def.id]?.let { if (world.gameMs < it) return false }
        return true
    }

    /** urgency：S 形曲線，60 與 30 的差距遠小於 30 與 10 的差距（D.5）。 */
    private fun urgency(v: Float): Float = 1f / (1f + exp((v - 35f) / 9f)) + 0.06f

    private fun score(
        profile: CharacterProfile, state: CharacterState, def: InteractionDef,
        f: FurnitureInstance?, slot: Int, critical: NeedKind?,
    ): Candidate {
        val factors = ArrayList<Pair<String, Float>>()
        val avgHours = (def.minMinutes + def.maxMinutes) / 2f / 60f

        var needPart = 0f
        for ((kind, perHour) in def.needGain) {
            val v = state.needs.getValue(kind)
            val total = perHour * avgHours
            if (total > 0) {
                val effective = minOf(total, 100f - v)
                val part = urgency(v) * effective / 10f
                needPart += part
                if (part > 0.05f) factors += "+${kind.label}需求" to part
            } else {
                needPart -= (1f - v / 100f) * abs(total) / 20f
            }
        }
        val base = if (def.band == oc.core.model.Band.IDLE) 0.08f else 0.15f
        var s = max(0.01f, base + needPart)

        fun mul(label: String, m: Float) { if (m != 1f) { s *= m; factors += label to m } }

        // 特質
        for (tid in profile.traits) {
            val trait = content.traits[tid] ?: continue
            val m = def.tags.fold(1f) { acc, tag -> acc * (trait.tagAffinity[tag] ?: 1f) }
            mul(trait.name, m)
        }
        // 人格維度
        var p = 1f
        for (tag in def.tags) tagDims[tag]?.forEach { (dim, w) -> p += w * profile.personality.norm(dim) }
        mul("人格傾向", p.coerceIn(0.3f, 2f))
        // 喜好
        if (def.tags.any { it in profile.likes }) mul("喜歡", 1.5f)
        if (def.tags.any { it in profile.dislikes }) mul("不喜歡", 0.35f)
        // 心情
        val (dominant, strength) = mood.dominant(state)
        if (strength > 0f) moodTags[dominant]?.let { table ->
            val m = def.tags.fold(1f) { acc, tag -> acc * (table[tag] ?: 1f) }
            mul("心情：${dominant.label}", m)
        }
        // 作息
        val hour = GameTime.hourFloat(world.gameMs)
        val asleepWindow = GameTime.hourInWindow(hour, profile.chronotype.sleepHour, profile.chronotype.wakeHour)
        val energy = state.needs.getValue(NeedKind.ENERGY)
        if ("sleep" in def.tags) {
            mul("作息", if (asleepWindow) 3.5f else if (energy < 20f) 1f else 0.04f)
        } else if (asleepWindow && critical == null && def.band != oc.core.model.Band.IDLE) {
            mul("該睡了", 0.35f)
        }
        if ("night" in def.tags) mul("夜晚", if (hour >= 19f || hour < 2f) 1.3f else 0.8f)
        if ("morning" in def.tags) mul("早晨", if (hour in 6f..10f) 1.4f else 0.6f)
        // 新鮮感：剛做過的事降權、今天重複越多次越不想做；好奇心越高越想做今天還沒做過的事。
        val sameToday = state.recent.filter { it.interactionId.value == def.id && world.gameMs - it.endedGameMs < GameTime.MS_PER_DAY }
        val lastSame = sameToday.maxByOrNull { it.endedGameMs }
        if (lastSame != null) {
            val since = (world.gameMs - lastSame.endedGameMs).toFloat()
            if (since < SimConfig.NOVELTY_WINDOW_GAME_MS) mul("剛做過", 0.25f + 0.75f * since / SimConfig.NOVELTY_WINDOW_GAME_MS)
            if (sameToday.size >= 2 && "sleep" !in def.tags) mul("今天做了 ${sameToday.size} 次", 1f / (1f + 0.45f * (sameToday.size - 1)))
        } else if (def.band != oc.core.model.Band.IDLE && "sleep" !in def.tags) {
            mul("今天還沒做過", 1.15f + 0.35f * max(0f, profile.personality.norm(Dim.CURIOSITY)))
        }
        // 距離
        if (f != null) {
            val fdef = content.furniture(f.defId)
            val dist = abs(f.x + fdef.slots[slot].dx - state.x)
            mul("距離", 1f / (1f + dist / 900f))
        }
        return Candidate(def, f, slot, s, factors)
    }

    fun walkScale(speedFactor: Long): Float = max(1f, sqrt(speedFactor / 60f))
}
