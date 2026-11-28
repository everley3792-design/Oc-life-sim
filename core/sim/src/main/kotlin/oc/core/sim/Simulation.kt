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
        for (state in world.characters) {
            val profile = world.profile(state.id)
            needs.update(profile, state, gameDtMs)
            mood.tick(state, gameDtMs)
            updateActivity(profile, state, realDtMs, gameDtMs)
            if (state.activity == null) decide(profile, state)
        }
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
                act.loopElapsedGameMs += gameDt
                val def = content.interaction(act.interactionId)
                val done = act.loopElapsedGameMs >= act.loopDurationGameMs || naturallySatisfied(profile, state, act)
                when {
                    done -> enterPhase(act, Phase.EXIT)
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
        act.interruptReason = reason
        when (act.phase) {
            Phase.APPROACH -> finish(world.profile(state.id), state, act)
            Phase.ENTER -> enterPhase(act, Phase.EXIT)
            Phase.LOOP -> {
                val remaining = act.loopDurationGameMs - act.loopElapsedGameMs
                if (remaining >= SimConfig.RESUME_MIN_REMAINING_GAME_MS) {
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
        val entry = log(LogKind.FINISH, state.id, act.interactionId, act.furnitureId, act.loopElapsedGameMs)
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
        val roomId: RoomId? = characterId?.let { world.roomAt(world.state(it).x).id }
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
            if (content.interaction(act.interactionId).target == TargetKind.FURNITURE && act.furnitureId == null) out += "${s.id} 家具互動缺少家具"
        }
        return out
    }
}
