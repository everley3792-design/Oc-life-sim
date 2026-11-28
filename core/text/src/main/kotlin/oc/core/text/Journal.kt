package oc.core.text

import oc.core.content.ContentRegistry
import oc.core.model.GameTime
import oc.core.model.LogEntry
import oc.core.model.LogKind
import oc.core.model.ReactionKind
import oc.core.model.Weather
import oc.core.model.WorldState

data class JournalLine(val seq: Long, val gameMs: Long, val text: String) {
    val timeLabel: String get() = "第 ${GameTime.dayNumber(gameMs)} 天 ${GameTime.format(gameMs)}"
}

/**
 * 觀察日誌敘事器（D.8）。每一句都由一筆真實的動作紀錄產生，
 * 不會描述角色沒有做過的事。模板選擇以紀錄序號決定，結果可重現。
 */
class Journal(private val content: ContentRegistry) {

    fun lines(world: WorldState, fromSeq: Long = 0, limit: Int = 200): List<JournalLine> {
        // 同一對角色 12 小時內只記一次被拒，日誌不被重複的小事洗版（紀錄本身仍完整保留）
        val lastReject = HashMap<String, Long>()
        return world.log.asSequence().filter { it.seq >= fromSeq }.filter { e ->
            if (e.kind != LogKind.SOCIAL_REJECT) return@filter true
            val key = "${e.characterId}>${e.detail["partner"]}"
            val prev = lastReject[key]
            if (prev != null && e.gameMs - prev < 12 * GameTime.MS_PER_HOUR) false else { lastReject[key] = e.gameMs; true }
        }.mapNotNull { line(world, it) }.toList().takeLast(limit)
    }

    fun line(world: WorldState, e: LogEntry): JournalLine? {
        val text = when (e.kind) {
            LogKind.FINISH -> finish(world, e)
            LogKind.INTERRUPT -> {
                val i = content.interaction(e.interactionId ?: return null)
                "${name(world, e)}原本在${i.verb}，因為${e.detail["reason"] ?: "一些事"}，先停了下來。"
            }
            LogKind.RESUME -> {
                val i = content.interaction(e.interactionId ?: return null)
                "${name(world, e)}回來接著${i.verb}。"
            }
            LogKind.PETTED -> petted(world, e)
            LogKind.WEATHER -> weather(e)
            LogKind.SOCIAL -> social(world, e)
            LogKind.SOCIAL_REJECT -> {
                val i = content.interaction(e.interactionId ?: return null)
                val b = nameOf(world, e.detail["partner"])
                "${name(world, e)}走向$b，想${i.inviteVerb ?: i.verb}，但${b}現在不太想。"
            }
            LogKind.GIFT -> gift(world, e)
            LogKind.ARRIVE -> "${name(world, e)}搬進了這個家。"
            LogKind.DEPART -> "${name(world, e)}收拾好行李，搬離了這個家。"
            LogKind.EXPAND -> "家裡加蓋了一間${e.detail["room"] ?: "新房間"}。"
            LogKind.REFILL -> "早上的補給送到了，背包裡多了一些食物。"
            LogKind.FAIL -> null
            LogKind.START, LogKind.MOODLET, LogKind.WAKE -> null
        } ?: return null
        return JournalLine(e.seq, e.gameMs, text)
    }

    private fun finish(world: WorldState, e: LogEntry): String? {
        val i = content.interaction(e.interactionId ?: return null)
        if (i.journal.isEmpty()) return null
        val template = i.journal[(mix(e.seq) % i.journal.size).toInt()]
        val furniture = e.furnitureId?.let { fid -> world.furniture.firstOrNull { it.id == fid } }?.let { content.furniture(it.defId).name } ?: ""
        val room = world.rooms.firstOrNull { it.id == e.roomId }?.name ?: "家裡"
        return template
            .replace("{name}", name(world, e))
            .replace("{verb}", i.verb)
            .replace("{furniture}", furniture)
            .replace("{room}", room)
            .replace("{duration}", duration(e.durationGameMs))
            .replace("{item}", e.detail["item"]?.let { content.items[oc.core.model.ContentId(it)]?.name } ?: "東西")
    }

    private fun social(world: WorldState, e: LogEntry): String? {
        val i = content.interaction(e.interactionId ?: return null)
        if (i.journal.isEmpty()) return null
        val a = name(world, e)
        val b = nameOf(world, e.detail["partner"])
        val topic = e.detail["topic"]?.substringAfter(':') ?: "最近的事"
        val base = i.journal[(mix(e.seq) % i.journal.size).toInt()]
            .replace("{a}", a).replace("{b}", b).replace("{topic}", topic).replace("{duration}", duration(e.durationGameMs))
        val tail = when (e.detail["outcome"]) {
            "GREAT" -> listOf("兩個越聊越起勁。", "看起來氣氛很好。", "兩個都笑了。")[(mix(e.seq + 7) % 3).toInt()]
            "AWKWARD" -> listOf("氣氛有點尷尬。", "好像有點對不上話。")[(mix(e.seq + 7) % 2).toInt()]
            else -> ""
        }
        val rel = e.detail["newType"]?.let { "${a}覺得${b}現在是「$it」了。" } ?: ""
        return base + tail + rel
    }

    private fun gift(world: WorldState, e: LogEntry): String {
        val n = name(world, e)
        val item = e.detail["item"]?.let { content.items[oc.core.model.ContentId(it)]?.name } ?: "禮物"
        return when (e.detail["reaction"]) {
            "LOVED" -> "你送給${n}一份$item。${n}開心得不得了。"
            "LIKED" -> "你送給${n}一份$item，${n}很喜歡。"
            "DISLIKED" -> "你想送${n}$item，但${n}好像不太喜歡，沒有收下。"
            else -> "你送給${n}一份$item。"
        }
    }

    private fun petted(world: WorldState, e: LogEntry): String {
        val n = name(world, e)
        val asleep = e.detail["asleep"] == "true"
        return when (ReactionKind.valueOf(e.detail["reaction"] ?: "HAPPY")) {
            ReactionKind.HAPPY -> "你摸了摸$n，${n}舒服地瞇起眼睛。"
            ReactionKind.SLEEPY -> "你輕輕摸了摸睡著的$n，${n}在夢裡動了動耳朵。"
            ReactionKind.SHY -> "你摸了摸$n，${n}害羞地縮了一下。"
            ReactionKind.ANNOYED -> if (asleep) "${n}被你摸醒了，看起來有點不高興。" else "${n}甩甩頭，看來今天已經被摸夠了。"
        }
    }

    private fun weather(e: LogEntry): String? = when (Weather.valueOf(e.detail["weather"] ?: return null)) {
        Weather.SUNNY -> "雲散開了，陽光照了進來。"
        Weather.CLOUDY -> "天空飄來幾朵雲。"
        Weather.OVERCAST -> "天色暗了下來。"
        Weather.DRIZZLE -> "外面開始下起毛毛雨。"
        Weather.RAIN -> "雨越下越大了。"
        Weather.STORM -> "遠處傳來雷聲。"
    }

    private fun name(world: WorldState, e: LogEntry) = nameOf(world, e.characterId?.value)

    private fun nameOf(world: WorldState, id: String?): String =
        id?.let { raw -> (world.profiles + world.departed).firstOrNull { it.id.value == raw }?.displayName } ?: "有人"

    companion object {
        fun duration(ms: Long): String {
            val min = (ms / GameTime.MS_PER_MINUTE).toInt().coerceAtLeast(1)
            return when {
                min < 60 -> "${min}分鐘"
                min % 60 == 0 -> "${min / 60}小時"
                else -> "${min / 60}小時${min % 60}分鐘"
            }
        }

        private fun mix(seq: Long): Long {
            var z = seq * -0x61c8864680b583ebL
            z = (z xor (z ushr 31))
            return z and Long.MAX_VALUE
        }
    }
}
