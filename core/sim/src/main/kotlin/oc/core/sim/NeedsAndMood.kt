package oc.core.sim

import oc.core.content.ContentRegistry
import oc.core.content.Stacking
import oc.core.model.ActiveMoodlet
import oc.core.model.CharacterProfile
import oc.core.model.CharacterState
import oc.core.model.ContentId
import oc.core.model.Emotion
import oc.core.model.GameTime
import oc.core.model.NeedKind
import oc.core.model.Phase
import oc.core.model.Weather
import oc.core.model.WorldState

internal class NeedSystem(private val world: WorldState, private val content: ContentRegistry) {

    fun update(profile: CharacterProfile, state: CharacterState, gameDtMs: Long) {
        val hours = gameDtMs.toFloat() / GameTime.MS_PER_HOUR
        val act = state.activity
        // 雙人互動：對方還沒到場時只是在等，不算開始
        val partnerReady = act?.partnerId?.let { pid -> world.characters.firstOrNull { it.id == pid }?.activity?.phase == Phase.LOOP } ?: true
        val looping = act != null && act.phase == Phase.LOOP && partnerReady
        val sleeping = looping && act!!.pose == "sleep"
        val interaction = if (looping) content.interaction(act!!.interactionId) else null
        val othersInRoom = othersInRoom(state)

        for (kind in NeedKind.entries) {
            val def = content.need(kind)
            var decay = def.decayPerHour * traitDecayMultiplier(profile, kind)
            when (kind) {
                NeedKind.SOLITUDE -> decay = if (othersInRoom > 0) 6f * othersInRoom else def.decayPerHour
                NeedKind.SAFETY -> if (world.weather == Weather.STORM) decay = 4f * traitDecayMultiplier(profile, kind)
                else -> Unit
            }
            if (sleeping) {
                decay = when (kind) {
                    NeedKind.ENERGY -> 0f
                    NeedKind.HUNGER, NeedKind.THIRST, NeedKind.FUN, NeedKind.SOCIAL -> decay * 0.35f
                    else -> decay
                }
            } else if (interaction != null && (interaction.needGain[kind] ?: 0f) > 0f && decay > 0f) {
                decay = 0f // 正在滿足這項需求時不再同時衰減
            }
            val gain = interaction?.needGain?.get(kind) ?: 0f
            val v = state.needs.getValue(kind) - decay * hours + gain * hours
            state.needs[kind] = v.coerceIn(0f, 100f)
        }
    }

    fun traitDecayMultiplier(profile: CharacterProfile, kind: NeedKind): Float =
        profile.traits.fold(1f) { acc, t -> acc * (content.traits[t]?.needDecay?.get(kind) ?: 1f) }

    private fun othersInRoom(state: CharacterState): Int {
        val room = world.roomAt(state.x)
        return world.characters.count { it.id != state.id && room.contains(it.x) }
    }
}

internal class MoodSystem(private val content: ContentRegistry) {

    fun tick(state: CharacterState, gameDtMs: Long) {
        val it = state.moodlets.iterator()
        while (it.hasNext()) {
            val m = it.next()
            m.remainingGameMs -= gameDtMs
            if (m.remainingGameMs <= 0) it.remove()
        }
        // 需求低落時自動掛上提示心情小卡；需求回升後自然到期。
        for (kind in NeedKind.entries) {
            val def = content.need(kind)
            val id = def.lowMoodlet ?: continue
            if (state.needs.getValue(kind) < def.lowBelow) add(state, ContentId(id), refreshOnly = true)
        }
    }

    fun add(state: CharacterState, id: ContentId, refreshOnly: Boolean = false) {
        val def = content.moodlet(id)
        val duration = def.durationMin * GameTime.MS_PER_MINUTE
        val existing = state.moodlets.firstOrNull { it.id == id }
        if (existing == null) {
            state.moodlets += ActiveMoodlet(id, duration)
        } else {
            existing.remainingGameMs = duration
            if (!refreshOnly && def.stacking == Stacking.STACK) existing.stacks = (existing.stacks + 1).coerceAtMost(def.maxStacks)
        }
    }

    fun emotions(state: CharacterState): Map<Emotion, Float> {
        val out = HashMap<Emotion, Float>()
        state.moodlets.forEach { m ->
            content.moodlet(m.id).emotions.forEach { (e, v) -> out[e] = (out[e] ?: 0f) + v * m.stacks }
        }
        return out
    }

    /** 主情緒：最高的通道；全部偏低時為平靜。 */
    fun dominant(state: CharacterState): Pair<Emotion, Float> =
        emotions(state).maxByOrNull { it.value }?.takeIf { it.value >= 0.5f }?.toPair() ?: (Emotion.CALM to 0f)
}
