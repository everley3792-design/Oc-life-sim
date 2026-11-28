package oc.core.model

import kotlinx.serialization.Serializable

@Serializable
enum class Weather(val label: String) { SUNNY("晴天"), CLOUDY("多雲"), OVERCAST("陰天"), DRIZZLE("毛毛雨"), RAIN("大雨"), STORM("雷雨") }

/** 離線期間世界如何推進（D.3）。 */
@Serializable
enum class OfflineProgress(val label: String) { OFF("暫停"), REALTIME("依現實時間"), }

@Serializable
enum class TimeSpeed(val label: String, val gameMsPerRealMs: Long) {
    PAUSED("暫停", 0),
    REALTIME("現實同步", 1),
    RELAXED("悠閒", 30),
    NORMAL("標準", 60),
    FAST("快轉", 180),
    VERY_FAST("極速", 600),
}

@Serializable
data class WorldMeta(
    val id: String,
    val name: String,
    val lore: String = "",
    val styleTags: List<String> = emptyList(),
    val seed: Long,
    val createdAtEpochMs: Long,
    val schemaVersion: Int = WorldState.SCHEMA_VERSION,
)

@Serializable
data class Room(val id: RoomId, val name: String, val x0: Float, val width: Float, val wallpaper: String, val floor: String) {
    val x1: Float get() = x0 + width
    fun contains(x: Float) = x >= x0 && x < x1
}

@Serializable
class FurnitureInstance(
    val id: FurnitureId,
    val defId: ContentId,
    val roomId: RoomId,
    /** 家具中心的世界 x 座標（dp）。 */
    val x: Float,
    var owner: CharacterId? = null,
    /** 使用位索引 → 預約者。 */
    val reservations: MutableMap<Int, CharacterId> = mutableMapOf(),
)

@Serializable
enum class Phase { APPROACH, ENTER, LOOP, EXIT }

/** 角色正在執行的互動。所有時間欄位：遊戲毫秒（gameMs）或現實毫秒（realMs）明確標示。 */
@Serializable
class Activity(
    val interactionId: ContentId,
    val furnitureId: FurnitureId? = null,
    val slotIndex: Int = -1,
    val band: Band,
    val targetX: Float,
    val targetLane: Lane,
    val facing: Int,
    val pose: String,
    var phase: Phase = Phase.APPROACH,
    var phaseElapsedRealMs: Long = 0,
    val startedGameMs: Long,
    /** 進入循環後的預定持續時間（遊戲毫秒）。 */
    var loopDurationGameMs: Long,
    var loopElapsedGameMs: Long = 0,
    var lastReevalGameMs: Long = 0,
    val reason: String = "",
    var interruptReason: String? = null,
    /** 是否進入過循環階段：決定中斷時要不要寫入紀錄。 */
    var reachedLoop: Boolean = false,
    /** 雙人互動的對象；兩人的 Activity 共用同一個 sessionId。 */
    val partnerId: CharacterId? = null,
    val sessionId: Long = 0,
    val initiator: Boolean = false,
    val topic: String? = null,
    val outcome: SocialOutcome? = null,
    /** 玩家送的物品（吃禮物、玩禮物時）。 */
    val itemId: String? = null,
)

@Serializable
enum class SocialOutcome(val label: String) { GREAT("融洽"), GOOD("普通"), AWKWARD("尷尬") }

/** 被打斷而待續的互動（D.4 規則 4）。 */
@Serializable
data class PendingResume(
    val interactionId: ContentId,
    val furnitureId: FurnitureId?,
    val remainingGameMs: Long,
    val createdGameMs: Long,
)

@Serializable
data class ActiveMoodlet(val id: ContentId, var remainingGameMs: Long, var stacks: Int = 1)

@Serializable
data class RecentUse(val interactionId: ContentId, val endedGameMs: Long)

@Serializable
enum class ReactionKind { HAPPY, SHY, ANNOYED, SLEEPY }

/** 視覺反應以現實時間計，不受時間流速影響。 */
@Serializable
data class Reaction(val kind: ReactionKind, var remainingRealMs: Long)

/** 角色的即時生活狀態（會隨模擬改變）。 */
@Serializable
class CharacterState(
    val id: CharacterId,
    val needs: MutableMap<NeedKind, Float> = NeedKind.entries.associateWith { 80f }.toMutableMap(),
    val moodlets: MutableList<ActiveMoodlet> = mutableListOf(),
    var x: Float,
    var lane: Lane = Lane.MID,
    var facing: Int = -1,
    var activity: Activity? = null,
    val resumeStack: MutableList<PendingResume> = mutableListOf(),
    val recent: MutableList<RecentUse> = mutableListOf(),
    /** 暫時被列入冷卻的互動（例如連續失敗）→ 解除的遊戲時間。 */
    val blocked: MutableMap<String, Long> = mutableMapOf(),
    var reaction: Reaction? = null,
    /** 玩家與角色的連結（§33.19），0–100。 */
    var playerTrust: Float = 30f,
    var petsInWindow: Int = 0,
    var petWindowStartGameMs: Long = 0,
    var lastDecisionExplain: List<String> = emptyList(),
    /** 收藏起來的禮物（之後的情感價值系統會用到，§33.5）。 */
    val treasures: MutableList<Treasure> = mutableListOf(),
)

@Serializable
data class Treasure(val itemId: String, val fromPlayer: Boolean, val gameMs: Long)

@Serializable
enum class LogKind { START, FINISH, INTERRUPT, RESUME, FAIL, PETTED, MOODLET, WAKE, WEATHER, SOCIAL, SOCIAL_REJECT, GIFT, ARRIVE, DEPART, REFILL, EXPAND }

/** 動作紀錄：觀察日誌、回放與記憶的唯一事實來源。 */
@Serializable
data class LogEntry(
    val seq: Long,
    val gameMs: Long,
    val kind: LogKind,
    val characterId: CharacterId? = null,
    val interactionId: ContentId? = null,
    val furnitureId: FurnitureId? = null,
    val roomId: RoomId? = null,
    val durationGameMs: Long = 0,
    val detail: Map<String, String> = emptyMap(),
)

@Serializable
data class Memory(
    val id: String,
    val gameMs: Long,
    val participants: List<CharacterId>,
    val sourceSeq: Long,
    val importance: Int,
    val tags: List<String>,
    val summaryKey: String,
)

@Serializable
class WorldState(
    val meta: WorldMeta,
    var gameMs: Long,
    var speed: TimeSpeed = TimeSpeed.NORMAL,
    var weather: Weather = Weather.SUNNY,
    var nextWeatherCheckGameMs: Long = 0,
    val rooms: MutableList<Room>,
    val furniture: MutableList<FurnitureInstance>,
    val profiles: MutableList<CharacterProfile>,
    val characters: MutableList<CharacterState>,
    val log: MutableList<LogEntry> = mutableListOf(),
    val memories: MutableList<Memory> = mutableListOf(),
    /** 各子系統獨立亂數流的狀態（D.3）。 */
    val rngStates: MutableMap<String, Long> = mutableMapOf(),
    var nextSeq: Long = 1,
    var lastSavedRealEpochMs: Long = 0,
    var offlineProgress: OfflineProgress = OfflineProgress.REALTIME,
    /** 有向關係（A→B 與 B→A 各一筆，§8.1）。 */
    val relationships: MutableList<Relationship> = mutableListOf(),
    /** 玩家的背包：物品 ID → 數量。 */
    val bag: MutableMap<String, Int> = mutableMapOf(),
    var lastRefillDay: Int = 0,
    /** 搬離的居民：保留資料，重新邀請時關係與回憶都還在（§31）。 */
    val departed: MutableList<CharacterProfile> = mutableListOf(),
    var nextSessionId: Long = 1,
    /** 住宅最多容納幾位居民（擴建上限）。 */
    var residentCap: Int = 4,
) {
    fun profile(id: CharacterId): CharacterProfile = profiles.first { it.id == id }
    fun relation(from: CharacterId, to: CharacterId): Relationship? = relationships.firstOrNull { it.from == from && it.to == to }
    fun state(id: CharacterId): CharacterState = characters.first { it.id == id }
    fun furniture(id: FurnitureId): FurnitureInstance = furniture.first { it.id == id }
    fun roomAt(x: Float): Room = rooms.firstOrNull { it.contains(x) } ?: if (x < rooms.first().x0) rooms.first() else rooms.last()
    val worldWidth: Float get() = rooms.maxOf { it.x1 }

    companion object {
        const val SCHEMA_VERSION = 2
        /** 記錄保留上限；超過時舊紀錄只保留重要事件（記憶已另存）。 */
        const val LOG_CAP = 4000
    }
}
