package oc.core.sim

import oc.core.content.ContentRegistry
import oc.core.content.TargetKind
import oc.core.model.Activity
import oc.core.model.Band
import oc.core.model.CharacterId
import oc.core.model.CharacterProfile
import oc.core.model.CharacterState
import oc.core.model.ContentId
import oc.core.model.Emotion
import oc.core.model.FurnitureId
import oc.core.model.GameTime
import oc.core.model.Lane
import oc.core.model.LogEntry
import oc.core.model.LogKind
import oc.core.model.Memory
import oc.core.model.NeedKind
import oc.core.model.PendingResume
import oc.core.model.Phase
import oc.core.model.Reaction
import oc.core.model.ReactionKind
import oc.core.model.RecentUse
import oc.core.model.RoomId
import oc.core.model.TimeSpeed
import oc.core.model.WorldState
import oc.core.model.RelAxis
import oc.core.model.Relationship
import oc.core.model.Room
import oc.core.model.SocialOutcome
import oc.core.model.Treasure
import oc.core.model.Dim
import kotlin.math.abs
import kotlin.math.sign

data class CatchUpResult(val fromSeq: Long, val toSeq: Long, val advancedGameMs: Long)

/**
 * 模擬的唯一入口。所有狀態寫入只透過這個類別，在單一執行緒上發生（D.3）。
 * 不依賴 Android，可在 JVM 無頭執行與測試。
 */
class Simulation(val world: WorldState, val content: ContentRegistry) {
    internal val mood = MoodSystem(content)
    private val needs = NeedSystem(world, content)
    internal val selector = UtilitySelector(world, content, mood)
    private val weather = WeatherSystem(world, this)
    private val rng = Rng(world, "runner")
    private val petRng = Rng(world, "pet")

    /** 離線補算時為 true：移動瞬移、進出場動畫略過。 */
    private var teleport = false

    // ───────────────────────────── 主迴圈 ─────────────────────────────

    fun step(realDtMs: Long) {
        tickReactions(realDtMs)
        val gameDt = realDtMs * world.speed.gameMsPerRealMs
        if (gameDt <= 0) return
        stepCore(realDtMs, gameDt)
    }

    private fun stepCore(realDtMs: Long, gameDtMs: Long) {
        world.gameMs += gameDtMs
        weather.update()
        dailyRefill()
        for (state in world.characters.toList()) {
            val profile = world.profile(state.id)
            needs.update(profile, state, gameDtMs)
            mood.tick(state, gameDtMs)
            updateActivity(profile, state, realDtMs, gameDtMs)
            if (state.activity == null) decide(profile, state)
        }
        reconcileSocial()
        sweepOrphanReservations()
        if (world.log.size > WorldState.LOG_CAP) world.log.subList(0, 500).clear()
    }

    /** 離線補算（D.3）：以 1 遊戲分鐘為步長、移動瞬移，上限 7 遊戲日。 */
    fun catchUp(gameMs: Long): CatchUpResult {
        val target = gameMs.coerceIn(0, SimConfig.MAX_OFFLINE_GAME_MS)
        val fromSeq = world.nextSeq
        teleport = true
        try {
            var left = target
            while (left > 0) {
                val dt = minOf(GameTime.MS_PER_MINUTE, left)
                stepCore(1_000, dt)
                left -= dt
            }
        } finally {
            teleport = false
        }
        return CatchUpResult(fromSeq, world.nextSeq - 1, target)
    }

    fun setSpeed(speed: TimeSpeed) { world.speed = speed }

    // ───────────────────────────── 決策 ─────────────────────────────

    private fun decide(profile: CharacterProfile, state: CharacterState) {
        // 規則 4：先嘗試接回被打斷的事。
        state.resumeStack.removeAll { world.gameMs - it.createdGameMs > SimConfig.RESUME_MAX_AGE_GAME_MS }
        state.resumeStack.lastOrNull()?.let { pending ->
            state.resumeStack.removeAt(state.resumeStack.lastIndex)
            val match = selector.candidates(profile, state).firstOrNull {
                it.interaction.id == pending.interactionId.value && it.furniture?.id == pending.furnitureId
            }
            if (match != null && selector.criticalNeed(state) == null) {
                start(profile, state, match, pending.remainingGameMs, "接著做剛才被打斷的事")
                log(LogKind.RESUME, state.id, pending.interactionId, pending.furnitureId)
                return
            }
        }
        val (chosen, ranked) = selector.choose(profile, state)
        if (chosen != null) start(profile, state, chosen, null, chosen.explain(), ranked)
    }

    /** 「為什麼？」面板：目前的候選排名（不改變任何狀態）。 */
    fun why(id: CharacterId): List<Candidate> = selector.candidates(world.profile(id), world.state(id))

    private fun start(
        profile: CharacterProfile, state: CharacterState, c: Candidate,
        resumeRemaining: Long?, reason: String, ranked: List<Candidate> = emptyList(),
    ) {
        val def = c.interaction
        if (c.partner != null) { startSocial(profile, state, c, ranked); return }
        val durationMs = resumeRemaining ?: (rng.nextInt(def.minMinutes, def.maxMinutes) * GameTime.MS_PER_MINUTE)
        var targetX = state.x
        var lane = state.lane
        var facing = 0
        if (c.furniture != null) {
            val slot = content.furniture(c.furniture.defId).slots[c.slotIndex]
            targetX = c.furniture.x + slot.dx
            lane = slot.lane
            facing = slot.facing
            c.furniture.reservations[c.slotIndex] = state.id
        } else if (def.roam) {
            val room = if (rng.chance(0.55f)) world.roomAt(state.x) else world.rooms[rng.nextInt(0, world.rooms.lastIndex)]
            targetX = room.x0 + 40f + rng.nextFloat() * (room.width - 80f)
            lane = if (rng.chance(0.5f)) Lane.MID else Lane.FRONT
        }
        val band = c.criticalFor?.let { Band.CRITICAL }
            ?: if (def.needGain.keys.any { state.needs.getValue(it) < content.need(it).lowBelow && (def.needGain[it] ?: 0f) > 0f }) Band.STRONG_NEED
            else def.band
        state.activity = Activity(
            interactionId = ContentId(def.id), furnitureId = c.furniture?.id, slotIndex = c.slotIndex,
            band = band, targetX = targetX, targetLane = lane, facing = facing, pose = def.pose,
            startedGameMs = world.gameMs, loopDurationGameMs = durationMs, lastReevalGameMs = world.gameMs,
            reason = reason,
        )
        state.lastDecisionExplain = if (ranked.isNotEmpty()) ranked.take(3).map { it.explain() } else listOf(reason)
    }

    // ───────────────────────────── 互動執行器（L1） ─────────────────────────────

    private fun updateActivity(profile: CharacterProfile, state: CharacterState, realDt: Long, gameDt: Long) {
        val act = state.activity ?: return
        act.phaseElapsedRealMs += realDt
        if (act.partnerId != null && act.phase != Phase.EXIT && !partnerInSession(act)) {
            interrupt(state, "對方離開了")
            return
        }
        when (act.phase) {
            Phase.APPROACH -> {
                val dx = act.targetX - state.x
                val stepDp = SimConfig.WALK_DP_PER_REAL_SEC * realDt / 1000f * selector.walkScale(world.speed.gameMsPerRealMs)
                if (teleport || abs(dx) <= stepDp) {
                    state.x = act.targetX
                    state.lane = act.targetLane
                    if (act.facing != 0) state.facing = act.facing
                    enterPhase(act, if (act.pose == "walk") Phase.LOOP else Phase.ENTER)
                } else {
                    state.x += dx.sign * stepDp
                    state.facing = dx.sign.toInt()
                    if (abs(dx) < 60f) state.lane = act.targetLane
                    // 看門狗（規則 5）：走路時間遠超預期 → 失敗並冷卻。
                    val expected = world.worldWidth / (SimConfig.WALK_DP_PER_REAL_SEC) * 1000f * 1.5f + 3000f
                    if (act.phaseElapsedRealMs > expected) fail(state, act, "走不過去")
                }
            }
            Phase.ENTER -> if (teleport || act.phaseElapsedRealMs >= SimConfig.ENTER_REAL_MS) enterPhase(act, Phase.LOOP)
            Phase.LOOP -> {
                val partnerAct = act.partnerId?.let { pid -> world.characters.first { it.id == pid }.activity }
                if (partnerAct != null && (partnerAct.phase == Phase.APPROACH || partnerAct.phase == Phase.ENTER)) {
                    // 等對方走過來；等太久就放棄（看門狗）
                    if (act.phaseElapsedRealMs > 30_000 && !teleport) interrupt(state, "等不到對方")
                    return
                }
                act.loopElapsedGameMs += gameDt
                val def = content.interaction(act.interactionId)
                val done = act.loopElapsedGameMs >= act.loopDurationGameMs || naturallySatisfied(profile, state, act)
                when {
                    done -> {
                        enterPhase(act, Phase.EXIT)
                        // 發起者結束時，對方也一起自然結束
                        if (act.initiator) partnerAct?.let { it.loopDurationGameMs = it.loopElapsedGameMs }
                    }
                    act.loopElapsedGameMs > act.loopDurationGameMs * 3 + GameTime.MS_PER_HOUR -> fail(state, act, "動作逾時")
                    world.gameMs - act.lastReevalGameMs >= SimConfig.REEVALUATE_GAME_MS -> {
                        act.lastReevalGameMs = world.gameMs
                        val crit = selector.criticalNeed(state)
                        if (crit != null && (def.needGain[crit] ?: 0f) <= 0f && act.band != Band.CRITICAL) {
                            interrupt(state, "${crit.label}太低了")
                        }
                    }
                }
            }
            Phase.EXIT -> if (teleport || act.phaseElapsedRealMs >= SimConfig.EXIT_REAL_MS) finish(profile, state, act)
        }
    }

    private fun enterPhase(act: Activity, phase: Phase) {
        if (phase == Phase.LOOP) act.reachedLoop = true
        act.phase = phase
        act.phaseElapsedRealMs = 0
    }

    /** 睡飽且已到清醒時段就起床；所有被滿足的需求都滿了就提早結束。 */
    private fun naturallySatisfied(profile: CharacterProfile, state: CharacterState, act: Activity): Boolean {
        // 雙人互動只由發起者決定何時結束，被邀請的一方不會自己先走
        if (act.partnerId != null && !act.initiator) return false
        val def = content.interaction(act.interactionId)
        if ("sleep" in def.tags) {
            val hour = GameTime.hourFloat(world.gameMs)
            val awake = GameTime.hourInWindow(hour, profile.chronotype.wakeHour, profile.chronotype.sleepHour)
            return awake && state.needs.getValue(NeedKind.ENERGY) >= 88f
        }
        val gains = def.needGain.filterValues { it > 0f }.keys
        return gains.isNotEmpty() && act.loopElapsedGameMs > 2 * GameTime.MS_PER_MINUTE &&
            gains.all { state.needs.getValue(it) >= 99.5f }
    }

    /** 中斷：任何階段都走離場路徑再釋放（規則 3），循環中途被打斷的事記入待續堆疊（規則 4）。 */
    fun interrupt(state: CharacterState, reason: String) {
        val act = state.activity ?: return
        if (act.phase == Phase.EXIT) return
        act.interruptReason = reason
        when (act.phase) {
            Phase.APPROACH -> finish(world.profile(state.id), state, act)
            Phase.ENTER -> enterPhase(act, Phase.EXIT)
            Phase.LOOP -> {
                val remaining = act.loopDurationGameMs - act.loopElapsedGameMs
                val resumable = act.partnerId == null && act.itemId == null
                if (resumable && remaining >= SimConfig.RESUME_MIN_REMAINING_GAME_MS) {
                    state.resumeStack += PendingResume(act.interactionId, act.furnitureId, remaining, world.gameMs)
                    if (state.resumeStack.size > 3) state.resumeStack.removeAt(0)
                }
                enterPhase(act, Phase.EXIT)
            }
            Phase.EXIT -> Unit
        }
    }

    private fun fail(state: CharacterState, act: Activity, reason: String) {
        release(state, act)
        state.blocked[act.interactionId.value] = world.gameMs + GameTime.MS_PER_HOUR
        log(LogKind.FAIL, state.id, act.interactionId, act.furnitureId, act.loopElapsedGameMs, mapOf("reason" to reason))
        state.activity = null
    }

    private fun finish(profile: CharacterProfile, state: CharacterState, act: Activity) {
        release(state, act)
        state.activity = null
        val reason = act.interruptReason
        if (reason != null) {
            if (act.reachedLoop) {
                log(LogKind.INTERRUPT, state.id, act.interactionId, act.furnitureId, act.loopElapsedGameMs, mapOf("reason" to reason))
            }
            return
        }
        val def = content.interaction(act.interactionId)
        if (act.partnerId != null) { finishSocial(state, act); return }
        val itemDetail = act.itemId?.let { mapOf("item" to it) } ?: emptyMap()
        act.itemId?.let { iid ->
            content.items[ContentId(iid)]?.needGain?.forEach { (k, v) -> state.needs[k] = (state.needs.getValue(k) + v).coerceIn(0f, 100f) }
        }
        val entry = log(LogKind.FINISH, state.id, act.interactionId, act.furnitureId, act.loopElapsedGameMs, itemDetail)
        def.finishMoodlet?.let { mood.add(state, ContentId(it)) }
        if (def.tags.any { it in profile.dislikes }) mood.add(state, ContentId("core:moodlet/reluctant"))
        state.recent += RecentUse(act.interactionId, world.gameMs)
        if (state.recent.size > SimConfig.RECENT_CAP) state.recent.removeAt(0)
        val firstKey = "first:${def.id}"
        if (world.memories.none { it.summaryKey == firstKey && state.id in it.participants }) {
            world.memories += Memory("mem_${entry.seq}", world.gameMs, listOf(state.id), entry.seq, 2, listOf("first"), firstKey)
        }
    }

    private fun release(state: CharacterState, act: Activity) {
        val fid = act.furnitureId ?: return
        val f = world.furniture(fid)
        if (f.reservations[act.slotIndex] == state.id) f.reservations.remove(act.slotIndex)
    }

    /** 每步清掉沒有對應行為的預約，從根本避免「家具被永久佔用」。 */
    private fun sweepOrphanReservations() {
        for (f in world.furniture) {
            if (f.reservations.isEmpty()) continue
            f.reservations.entries.removeAll { (slot, cid) ->
                val act = world.characters.firstOrNull { it.id == cid }?.activity
                act == null || act.furnitureId != f.id || act.slotIndex != slot
            }
        }
    }

    // ───────────────────────────── 雙人互動（社交引擎） ─────────────────────────────

    private val socialRng = Rng(world, "social")

    private fun partnerInSession(act: Activity): Boolean {
        val pid = act.partnerId ?: return true
        val other = world.characters.firstOrNull { it.id == pid } ?: return false
        return other.activity?.sessionId == act.sessionId
    }

    /** 每步結尾：任何一方離開，另一方立即收尾，雙人狀態永遠一致。 */
    private fun reconcileSocial() {
        for (s in world.characters) {
            val a = s.activity ?: continue
            if (a.partnerId != null && a.phase != Phase.EXIT && !partnerInSession(a)) interrupt(s, "對方離開了")
        }
    }

    /** 立刻放下手邊的事（不播離場動畫），可接回的記入待續堆疊。 */
    private fun interruptNow(state: CharacterState, reason: String) {
        val act = state.activity ?: return
        if (act.phase == Phase.LOOP && act.partnerId == null && act.itemId == null) {
            val remaining = act.loopDurationGameMs - act.loopElapsedGameMs
            if (remaining >= SimConfig.RESUME_MIN_REMAINING_GAME_MS) {
                state.resumeStack += PendingResume(act.interactionId, act.furnitureId, remaining, world.gameMs)
                if (state.resumeStack.size > 3) state.resumeStack.removeAt(0)
            }
        }
        act.interruptReason = reason
        finish(world.profile(state.id), state, act)
    }

    private fun startSocial(profile: CharacterProfile, state: CharacterState, c: Candidate, ranked: List<Candidate>) {
        val def = c.interaction
        val other = world.state(c.partner!!)
        val otherProfile = world.profile(other.id)
        state.lastDecisionExplain = ranked.take(3).map { it.explain() }.ifEmpty { listOf(c.explain()) }
        val available = selector.socialTargetAvailable(other)
        val p = if (available) acceptChance(otherProfile, other, state.id) else 0f
        if (!available || !socialRng.chance(p)) {
            mood.add(state, ContentId("core:moodlet/brushed_off"))
            state.blocked["social:${other.id}"] = world.gameMs + 2 * GameTime.MS_PER_HOUR
            log(LogKind.SOCIAL_REJECT, state.id, ContentId(def.id), detail = mapOf("partner" to other.id.value, "p" to "%.2f".format(p)))
            return
        }
        interruptNow(other, "被${profile.displayName}找去${def.inviteVerb ?: def.verb}")
        val session = world.nextSessionId++
        val duration = rng.nextInt(def.minMinutes, def.maxMinutes) * GameTime.MS_PER_MINUTE
        val side = if (state.x <= other.x) -1f else 1f
        val meetX = (other.x + side * 72f).coerceIn(30f, world.worldWidth - 30f)
        val topic = chooseTopic(profile, otherProfile, state)
        val outcome = rollOutcome(profile, otherProfile, state.id, other.id)
        val now = world.gameMs
        state.activity = Activity(
            interactionId = ContentId(def.id), band = Band.SOCIAL_INVITE, targetX = meetX, targetLane = other.lane,
            facing = (-side).toInt(), pose = def.pose, startedGameMs = now, loopDurationGameMs = duration,
            lastReevalGameMs = now, reason = c.explain(), partnerId = other.id, sessionId = session,
            initiator = true, topic = topic, outcome = outcome,
        )
        other.activity = Activity(
            interactionId = ContentId(def.id), band = Band.SOCIAL_INVITE, targetX = other.x, targetLane = other.lane,
            facing = side.toInt(), pose = def.pose, startedGameMs = now, loopDurationGameMs = duration + 2 * GameTime.MS_PER_HOUR,
            lastReevalGameMs = now, reason = "${profile.displayName}來找自己${def.verb}", partnerId = state.id, sessionId = session,
            initiator = false, topic = topic, outcome = outcome,
        )
        other.lastDecisionExplain = listOf("${profile.displayName}來找自己${def.verb}，答應了")
    }

    /** 被邀請的一方是否答應（人格、關係、手邊的事、當下的需求）。 */
    private fun acceptChance(target: CharacterProfile, targetState: CharacterState, from: CharacterId): Float {
        val rel = world.relation(target.id, from)
        val aff = rel?.get(RelAxis.AFFINITY) ?: 0f
        val res = rel?.get(RelAxis.RESENTMENT) ?: 0f
        val fam = rel?.get(RelAxis.FAMILIARITY) ?: 0f
        var p = 0.68f + 0.2f * target.personality.norm(Dim.SOCIABILITY) + 0.25f * aff / 100f - 0.6f * res / 100f
        val shy = target.traits.any { (content.traits[it]?.petAffinity ?: 0f) < 0f }
        if (shy && fam < 20f) p -= 0.2f
        targetState.activity?.let {
            if (it.phase == Phase.LOOP) {
                val left = 1f - it.loopElapsedGameMs.toFloat() / it.loopDurationGameMs.coerceAtLeast(1)
                if (left > 0.5f) p -= 0.2f * left
            }
        }
        if (targetState.needs.getValue(NeedKind.SOCIAL) < 40f) p += 0.15f
        if (targetState.needs.getValue(NeedKind.SOLITUDE) < 30f) p -= 0.3f
        return p.coerceIn(0.05f, 0.95f)
    }

    private val topicLabels = mapOf(
        "sweets" to "甜點", "sunlight" to "曬太陽", "cozy" to "窩著發懶的好地方", "reading" to "最近看的書",
        "music" to "喜歡的歌", "rain" to "下雨天", "play" to "好玩的遊戲", "nature" to "花花草草",
        "collection" to "收藏的寶物", "bath" to "洗澡", "food" to "好吃的東西", "flower" to "花",
    )

    /** 話題（§9.1）：共同喜好、自己最近做的事、天氣、彼此的不同。格式為「圖示鍵:文字」。 */
    private fun chooseTopic(a: CharacterProfile, b: CharacterProfile, aState: CharacterState): String {
        val options = ArrayList<Pair<String, Int>>()
        (a.likes intersect b.likes).forEach { tag -> topicLabels[tag]?.let { options += "$tag:$it" to 4 } }
        a.likes.forEach { tag -> topicLabels[tag]?.let { options += "$tag:$it" to 1 } }
        aState.recent.lastOrNull { world.gameMs - it.endedGameMs < 6 * GameTime.MS_PER_HOUR }?.let { r ->
            val d = content.interactions[r.interactionId]
            if (d != null && d.target != TargetKind.CHARACTER) options += "${d.tags.firstOrNull() ?: "recent"}:剛剛${d.verb}的事" to 2
        }
        options += "weather:今天${world.weather.label}" to 1
        if (a.species.isNotEmpty() && b.species.isNotEmpty() && a.species != b.species) options += "species:彼此是什麼樣的生物" to 2
        if (b.identity.isNotEmpty()) options += "identity:${b.displayName}的「${b.identity.first()}」身分" to 1
        var r = socialRng.nextInt(1, options.sumOf { it.second })
        for ((t, w) in options) { r -= w; if (r <= 0) return t }
        return options.last().first
    }

    private fun rollOutcome(a: CharacterProfile, b: CharacterProfile, aId: CharacterId, bId: CharacterId): SocialOutcome {
        val dims = listOf(Dim.SOCIABILITY, Dim.HUMOR, Dim.CURIOSITY, Dim.ORDERLINESS, Dim.ADVENTURE, Dim.SENSITIVITY)
        val compat = 1f - dims.map { abs(a.personality[it] - b.personality[it]) / 100f }.average().toFloat()
        val shared = (a.likes intersect b.likes).size
        val rel = world.relation(aId, bId)
        val q = 0.25f + 0.35f * compat + 0.08f * shared + 0.25f * (rel?.get(RelAxis.RAPPORT) ?: 0f) / 100f -
            0.3f * (rel?.get(RelAxis.RESENTMENT) ?: 0f) / 100f + (socialRng.nextFloat() - 0.5f) * 0.4f
        return when { q > 0.68f -> SocialOutcome.GREAT; q < 0.33f -> SocialOutcome.AWKWARD; else -> SocialOutcome.GOOD }
    }

    private fun finishSocial(state: CharacterState, act: Activity) {
        state.recent += RecentUse(act.interactionId, world.gameMs)
        if (state.recent.size > SimConfig.RECENT_CAP) state.recent.removeAt(0)
        if (!act.initiator) return
        val pid = act.partnerId ?: return
        val other = world.characters.firstOrNull { it.id == pid }
        val def = content.interaction(act.interactionId)
        val outcome = act.outcome ?: SocialOutcome.GOOD
        val mult = when (outcome) { SocialOutcome.GREAT -> 1.5f; SocialOutcome.GOOD -> 1f; SocialOutcome.AWKWARD -> 0.3f }
        val detail = LinkedHashMap<String, String>()
        detail["partner"] = pid.value
        detail["outcome"] = outcome.name
        act.topic?.let { detail["topic"] = it }
        var firstMeet = false
        for ((from, to, key) in listOf(Triple(state.id, pid, "newType"), Triple(pid, state.id, "newTypeBack"))) {
            val rel = world.relation(from, to) ?: continue
            val before = rel.type
            if (rel.firstMetGameMs < 0) { rel.firstMetGameMs = world.gameMs; firstMeet = true }
            // 遞減成長：越接近滿越難漲；增幅依各自的社交傾向而不同，關係因此不對稱
            val fromProfile = world.profiles.first { it.id == from }
            val warmth = 0.65f + 0.7f * fromProfile.personality[Dim.SOCIABILITY] / 100f
            def.relationGain.forEach { (axis, v) ->
                val cur = rel[axis]
                val k = if (axis == RelAxis.FAMILIARITY) 1f else warmth
                val room = 1f - cur / 100f
                rel.add(axis, if (v > 0) v * mult * k * room * room else v * mult)
            }
            if (outcome == SocialOutcome.AWKWARD) { rel.add(RelAxis.AFFINITY, -1f); rel.add(RelAxis.EASE, -2f) }
            rel.lastInteractionGameMs = world.gameMs
            rel.interactions++
            if (rel.type != before) detail[key] = rel.type
        }
        val moodlet = when (outcome) {
            SocialOutcome.GREAT -> "core:moodlet/chatted_happily"; SocialOutcome.AWKWARD -> "core:moodlet/awkward_chat"; else -> null
        }
        moodlet?.let { mood.add(state, ContentId(it)); other?.let { o -> mood.add(o, ContentId(it)) } }
        if ("comfort" in def.tags) other?.let { mood.add(it, ContentId("core:moodlet/comforted")) }
        val entry = log(LogKind.SOCIAL, state.id, act.interactionId, durationGameMs = act.loopElapsedGameMs, detail = detail)
        if (firstMeet) world.memories += Memory("mem_${entry.seq}_meet", world.gameMs, listOf(state.id, pid), entry.seq, 3, listOf("first_meet"), "first_meet")
        detail["newType"]?.let { t ->
            world.memories += Memory("mem_${entry.seq}_rel", world.gameMs, listOf(state.id, pid), entry.seq, 3, listOf("relationship"), "relation:$t")
            if (t in setOf("普通朋友", "好朋友", "摯友")) { mood.add(state, ContentId("core:moodlet/made_friend")); other?.let { mood.add(it, ContentId("core:moodlet/made_friend")) } }
        }
    }

    // ───────────────────────────── 居民 ─────────────────────────────

    /** 邀請居民（§4.3、§31）。床不夠就自動加蓋一間臥室，直到住宅上限。 */
    fun addResident(profile: CharacterProfile): String? {
        if (world.characters.any { it.id == profile.id }) return "${profile.displayName}已經住在這裡了"
        if (world.characters.size >= world.residentCap) return "住宅已經住滿了（上限 ${world.residentCap} 位）"
        val bed = world.furniture.firstOrNull { f ->
            content.furniture(f.defId).ownable && (f.owner == null || world.characters.none { it.id == f.owner })
        } ?: expandHouse()
        bed.owner = profile.id
        world.departed.removeAll { it.id == profile.id }
        world.profiles.removeAll { it.id == profile.id }
        world.profiles += profile
        val living = world.rooms.getOrNull(1) ?: world.rooms.first()
        world.characters += CharacterState(profile.id, x = living.x0 + living.width / 2, lane = Lane.MID, facing = -1)
        for (other in world.characters) {
            if (other.id == profile.id) continue
            if (world.relation(profile.id, other.id) == null) world.relationships += Relationship(profile.id, other.id)
            if (world.relation(other.id, profile.id) == null) world.relationships += Relationship(other.id, profile.id)
        }
        mood.add(world.state(profile.id), ContentId("core:moodlet/new_home"))
        val e = log(LogKind.ARRIVE, profile.id, detail = mapOf("bed" to bed.id.value))
        world.memories += Memory("mem_${e.seq}_arrive", world.gameMs, listOf(profile.id), e.seq, 3, listOf("arrive"), "arrive")
        return null
    }

    private fun expandHouse(): oc.core.model.FurnitureInstance {
        val n = world.rooms.count { it.id.value.startsWith("bedroom") } + 1
        val x0 = world.worldWidth
        val wallpapers = listOf("lavender", "sage", "peach", "sky")
        val room = Room(RoomId("bedroom$n"), "臥室 $n", x0, WorldFactory.ROOM_WIDTH, wallpapers[(n - 2).mod(wallpapers.size)], "wood_light")
        world.rooms += room
        fun f(def: String, dx: Float) = oc.core.model.FurnitureInstance(
            FurnitureId("f${world.furniture.size + 1}_${def}_r$n"), ContentId("core:furniture/$def"), room.id, x0 + dx,
        ).also { world.furniture += it }
        val bed = f("bed_single", 95f)
        f("window_bedroom", 200f); f("lamp_floor", 22f); f("rug_round", 190f); f("plant_pot", 338f)
        log(LogKind.EXPAND, detail = mapOf("room" to room.name))
        return bed
    }

    /** 搬離：保留關係與回憶，之後重新邀請時都還在。 */
    fun removeResident(id: CharacterId): Boolean {
        val st = world.characters.firstOrNull { it.id == id } ?: return false
        st.activity?.let { interruptNow(st, "要搬走了") }
        log(LogKind.DEPART, id)
        world.furniture.forEach { f ->
            if (f.owner == id) f.owner = null
            f.reservations.entries.removeAll { it.value == id }
        }
        world.characters.remove(st)
        val p = world.profiles.first { it.id == id }
        world.profiles.remove(p)
        world.departed.removeAll { it.id == id }
        world.departed += p
        reconcileSocial()
        return true
    }

    /** 編輯角色資料（外觀與人生紀錄不受影響）。 */
    fun updateProfile(profile: CharacterProfile) {
        val i = world.profiles.indexOfFirst { it.id == profile.id }
        if (i >= 0) world.profiles[i] = profile
    }

    private fun dailyRefill() {
        val day = GameTime.dayNumber(world.gameMs)
        if (day <= world.lastRefillDay || GameTime.hourOfDay(world.gameMs) < 6) return
        world.lastRefillDay = day
        // 關係的自然變化：三天沒互動會慢慢疏遠（熟悉度不會消失），不滿則隨時間淡化
        for (rel in world.relationships) {
            if (rel.lastInteractionGameMs >= 0 && world.gameMs - rel.lastInteractionGameMs > 3 * GameTime.MS_PER_DAY) {
                rel.add(RelAxis.CLOSENESS, -1f); rel.add(RelAxis.RAPPORT, -0.5f); rel.add(RelAxis.AFFINITY, -0.3f)
            }
            rel.add(RelAxis.RESENTMENT, -1f)
        }
        var any = false
        content.items.values.filter { it.dailyRefill > 0 }.forEach { item ->
            val cur = world.bag[item.id] ?: 0
            if (cur < 9) { world.bag[item.id] = minOf(9, cur + item.dailyRefill); any = true }
        }
        if (any) log(LogKind.REFILL)
    }

    // ───────────────────────────── 送禮（F47） ─────────────────────────────

    enum class GiftReaction { LOVED, LIKED, OK, DISLIKED, FULL, ASLEEP, NONE_LEFT }
    data class GiftResult(val reaction: GiftReaction, val message: String)

    fun giftPreference(profile: CharacterProfile, item: oc.core.content.ItemDef): Int {
        var s = item.tags.count { it in profile.likes } - 2 * item.tags.count { it in profile.dislikes }
        for (tid in profile.traits) {
            val t = content.traits[tid] ?: continue
            item.tags.forEach { tag -> t.tagAffinity[tag]?.let { m -> if (m >= 1.3f) s++ else if (m <= 0.7f) s-- } }
        }
        return s
    }

    fun give(itemId: String, characterId: CharacterId): GiftResult {
        val item = content.items[ContentId(itemId)] ?: return GiftResult(GiftReaction.NONE_LEFT, "沒有這個物品")
        val have = world.bag[itemId] ?: 0
        val state = world.characters.firstOrNull { it.id == characterId } ?: return GiftResult(GiftReaction.NONE_LEFT, "找不到角色")
        val profile = world.profile(characterId)
        val name = profile.displayName
        if (have <= 0) return GiftResult(GiftReaction.NONE_LEFT, "背包裡沒有${item.name}了")
        val act = state.activity
        if (act != null && act.pose == "sleep" && act.phase == Phase.LOOP) return GiftResult(GiftReaction.ASLEEP, "${name}睡著了，等醒來再送吧")
        val pref = giftPreference(profile, item)
        val reaction = when { pref >= 2 -> GiftReaction.LOVED; pref == 1 -> GiftReaction.LIKED; pref == 0 -> GiftReaction.OK; else -> GiftReaction.DISLIKED }
        val edible = item.category == oc.core.content.ItemCategory.FOOD || item.category == oc.core.content.ItemCategory.DRINK
        val need = if (item.category == oc.core.content.ItemCategory.DRINK) NeedKind.THIRST else NeedKind.HUNGER
        if (reaction == GiftReaction.DISLIKED) {
            mood.add(state, ContentId("core:moodlet/gift_disliked"))
            state.reaction = Reaction(ReactionKind.ANNOYED, SimConfig.REACTION_REAL_MS)
            log(LogKind.GIFT, characterId, detail = mapOf("item" to itemId, "reaction" to reaction.name))
            return GiftResult(reaction, "${name}看起來不太喜歡${item.name}，沒有收下")
        }
        if (edible && state.needs.getValue(need) > 92f && reaction != GiftReaction.LOVED) {
            return GiftResult(GiftReaction.FULL, "${name}現在${if (need == NeedKind.THIRST) "不渴" else "吃不下"}，先留著吧")
        }
        world.bag[itemId] = have - 1
        if (world.bag[itemId] == 0) world.bag.remove(itemId)
        act?.let { interruptNow(state, "收到了你送的${item.name}") }
        val forced = when (item.category) {
            oc.core.content.ItemCategory.FOOD -> "eat_gift"
            oc.core.content.ItemCategory.DRINK -> "drink_gift"
            oc.core.content.ItemCategory.TOY -> "play_gift"
            oc.core.content.ItemCategory.GIFT -> "admire_gift"
        }
        val def = content.interaction(ContentId("core:interaction/$forced"))
        state.activity = Activity(
            interactionId = ContentId(def.id), band = Band.COMMITMENT, targetX = state.x, targetLane = state.lane, facing = state.facing,
            pose = def.pose, startedGameMs = world.gameMs, loopDurationGameMs = rng.nextInt(def.minMinutes, def.maxMinutes) * GameTime.MS_PER_MINUTE,
            lastReevalGameMs = world.gameMs, reason = "你送了${item.name}", itemId = itemId,
        )
        if (item.category == oc.core.content.ItemCategory.GIFT || item.category == oc.core.content.ItemCategory.TOY) {
            state.treasures += Treasure(itemId, true, world.gameMs)
        }
        val shy = profile.traits.any { (content.traits[it]?.petAffinity ?: 0f) < 0f } && state.playerTrust < 50f
        mood.add(state, ContentId(if (reaction == GiftReaction.OK) "core:moodlet/gift_ok" else "core:moodlet/gift_loved"))
        state.reaction = Reaction(if (shy) ReactionKind.SHY else ReactionKind.HAPPY, SimConfig.REACTION_REAL_MS)
        state.playerTrust = (state.playerTrust + when (reaction) { GiftReaction.LOVED -> 3f; GiftReaction.LIKED -> 2f; else -> 1f }).coerceAtMost(100f)
        val e = log(LogKind.GIFT, characterId, detail = mapOf("item" to itemId, "reaction" to reaction.name))
        if (reaction == GiftReaction.LOVED) world.memories += Memory("mem_${e.seq}_gift", world.gameMs, listOf(characterId), e.seq, 3, listOf("gift"), "gift:$itemId")
        val msg = when (reaction) {
            GiftReaction.LOVED -> "${name}超喜歡${item.name}！"
            GiftReaction.LIKED -> "${name}很喜歡${item.name}"
            else -> "${name}收下了${item.name}"
        }
        return GiftResult(reaction, msg)
    }

    // ───────────────────────────── 玩家互動 ─────────────────────────────

    /** 撫摸（F48）。每次偵測到一個來回的撫摸手勢呼叫一次。 */
    fun pet(id: CharacterId): ReactionKind {
        val profile = world.profile(id)
        val state = world.state(id)
        if (world.gameMs - state.petWindowStartGameMs > SimConfig.PET_WINDOW_GAME_MS || state.petsInWindow == 0) {
            state.petWindowStartGameMs = world.gameMs
            state.petsInWindow = 0
        }
        state.petsInWindow++
        val affinity = profile.traits.sumOf { (content.traits[it]?.petAffinity ?: 0f).toDouble() }.toFloat()
        val act = state.activity
        val asleep = act != null && act.phase == Phase.LOOP && act.pose == "sleep"
        val tolerance = 5f + 3f * affinity + state.playerTrust / 25f + 2f * profile.personality.norm(oc.core.model.Dim.DEPENDENCE)

        val kind = when {
            asleep && (affinity > 0f || state.playerTrust > 60f || petRng.chance(0.6f)) -> ReactionKind.SLEEPY
            asleep -> {
                mood.add(state, ContentId("core:moodlet/woken_up"))
                interrupt(state, "被摸醒了")
                ReactionKind.ANNOYED
            }
            state.petsInWindow > tolerance -> {
                mood.add(state, ContentId("core:moodlet/too_much_petting"))
                state.playerTrust = (state.playerTrust - 1f).coerceAtLeast(0f)
                ReactionKind.ANNOYED
            }
            affinity < 0f && state.playerTrust < 50f && petRng.chance(0.7f) -> {
                mood.add(state, ContentId("core:moodlet/petted_shy"))
                ReactionKind.SHY
            }
            else -> ReactionKind.HAPPY
        }
        if (kind == ReactionKind.HAPPY || kind == ReactionKind.SLEEPY || kind == ReactionKind.SHY) {
            if (kind != ReactionKind.SHY) mood.add(state, ContentId("core:moodlet/petted"))
            state.needs[NeedKind.SOCIAL] = (state.needs.getValue(NeedKind.SOCIAL) + 6f).coerceAtMost(100f)
            state.playerTrust = (state.playerTrust + 0.8f).coerceAtMost(100f)
        }
        state.reaction = Reaction(kind, SimConfig.REACTION_REAL_MS)
        // 連續撫摸只記一筆，避免日誌被洗版。
        val last = world.log.lastOrNull()
        if (last == null || last.kind != LogKind.PETTED || last.characterId != id || world.gameMs - last.gameMs > SimConfig.PET_WINDOW_GAME_MS) {
            log(LogKind.PETTED, id, detail = mapOf("reaction" to kind.name, "asleep" to asleep.toString()))
        }
        return kind
    }

    private fun tickReactions(realDtMs: Long) {
        for (s in world.characters) {
            val r = s.reaction ?: continue
            r.remainingRealMs -= realDtMs
            if (r.remainingRealMs <= 0) s.reaction = null
        }
    }

    // ───────────────────────────── 查詢 ─────────────────────────────

    fun dominantEmotion(id: CharacterId): Pair<Emotion, Float> = mood.dominant(world.state(id))

    internal fun log(
        kind: LogKind, characterId: CharacterId? = null, interactionId: ContentId? = null,
        furnitureId: FurnitureId? = null, durationGameMs: Long = 0, detail: Map<String, String> = emptyMap(),
    ): LogEntry {
        val roomId: RoomId? = characterId?.let { id -> world.characters.firstOrNull { it.id == id }?.let { world.roomAt(it.x).id } }
        val e = LogEntry(world.nextSeq++, world.gameMs, kind, characterId, interactionId, furnitureId, roomId, durationGameMs, detail)
        world.log += e
        return e
    }

    /** 長跑不變量（H.4）。空清單代表健康。 */
    fun invariantViolations(): List<String> {
        val out = ArrayList<String>()
        val used = HashSet<Pair<FurnitureId, Int>>()
        for (s in world.characters) {
            s.needs.forEach { (k, v) -> if (!v.isFinite() || v < 0f || v > 100f) out += "${s.id} 的 ${k.label} = $v" }
            val act = s.activity ?: continue
            val fid = act.furnitureId
            if (fid != null) {
                val f = world.furniture(fid)
                if (!used.add(fid to act.slotIndex)) out += "使用位重複佔用：${act.furnitureId}#${act.slotIndex}"
                if (f.reservations[act.slotIndex] != s.id) out += "${s.id} 使用 ${f.id} 但沒有預約"
                val def = content.interaction(act.interactionId)
                if ("sleep" in def.tags && f.owner != null && f.owner != s.id) out += "${s.id} 睡在別人的床上"
            }
            if (act.loopElapsedGameMs > act.loopDurationGameMs * 3 + GameTime.MS_PER_HOUR) out += "${s.id} 的 ${act.interactionId} 超時"
            if (act.partnerId != null && act.phase != Phase.EXIT && !partnerInSession(act)) out += "${s.id} 的雙人互動對象不同步"
            if (content.interaction(act.interactionId).target == TargetKind.FURNITURE && act.furnitureId == null) out += "${s.id} 家具互動缺少家具"
        }
        return out
    }
}
