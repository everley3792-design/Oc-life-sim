package oc.lifesim

import android.content.Context
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import oc.core.content.ContentRegistry
import oc.core.model.CharacterId
import oc.core.model.CharacterProfile
import oc.core.model.GameTime
import oc.core.model.OfflineProgress
import oc.core.model.TimeSpeed
import oc.core.persist.WorldJson
import oc.core.persist.WorldStore
import oc.core.persist.WorldSummary
import oc.core.sim.Simulation
import oc.core.sim.WorldFactory
import oc.core.text.Journal
import oc.core.text.JournalLine
import java.util.concurrent.Executors

/** 「你不在的時候」摘要（F29）。 */
data class AwaySummary(val durationLabel: String, val lines: List<JournalLine>)

/**
 * 唯一持有模擬狀態的宿主（K3）。所有讀寫都在單一「sim」執行緒上進行；
 * 介面只讀取它發布的不可變快照，只透過指令改變世界。之後的桌寵服務也綁定同一個宿主。
 */
class SimHost(context: Context) {
    private val appContext = context.applicationContext
    private val dispatcher = Executors.newSingleThreadExecutor { r -> Thread(r, "sim").apply { isDaemon = true } }.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + dispatcher)
    private val store = WorldStore(appContext.filesDir)
    val library = CharacterLibrary(appContext)

    val content: ContentRegistry by lazy { ContentRegistry.builtin() }
    private val journal by lazy { Journal(content) }
    private var sim: Simulation? = null
    private var loopJob: Job? = null
    private var foreground = false
    private var lastSaveAt = 0L
    private var journalCache: List<JournalLine> = emptyList()
    private var journalLogKey = -1L

    private val _state = MutableStateFlow<HostState?>(null)
    val state: StateFlow<HostState?> = _state
    private val _away = MutableStateFlow<AwaySummary?>(null)
    val away: StateFlow<AwaySummary?> = _away
    private val _openWorld = MutableStateFlow<String?>(null)
    val openWorld: StateFlow<String?> = _openWorld
    private val _worlds = MutableStateFlow<List<WorldSummary>>(emptyList())
    val worlds: StateFlow<List<WorldSummary>> = _worlds
    private val _libraryVersion = MutableStateFlow(0)
    /** 角色庫變動時遞增，讓介面重新讀取。 */
    val libraryVersion: StateFlow<Int> = _libraryVersion

    // ───────────── 生命週期 ─────────────

    fun onForeground() = scope.launch {
        foreground = true
        refreshWorlds()
        sim?.let { catchUpOffline(it); startLoop(it) }
    }

    fun onBackground() = scope.launch {
        foreground = false
        stopLoop()
        sim?.let { save(it) }
    }

    private suspend fun startLoop(s: Simulation) {
        stopLoop()
        if (!foreground) return
        loopJob = scope.launch { loop(s) }
    }

    private suspend fun stopLoop() {
        loopJob?.cancelAndJoin()
        loopJob = null
    }

    private suspend fun loop(s: Simulation) {
        var last = SystemClock.elapsedRealtime()
        while (scope.isActive) {
            delay(TICK_MS)
            val now = SystemClock.elapsedRealtime()
            s.step((now - last).coerceIn(0, 500))
            last = now
            publish(s)
            if (now - lastSaveAt > 60_000) { save(s); lastSaveAt = now }
        }
    }

    // ───────────── 世界管理（§1.4、§4.1） ─────────────

    private fun refreshWorlds() { _worlds.value = runCatching { store.list() }.getOrDefault(emptyList()) }

    fun refresh() = scope.launch { refreshWorlds() }

    fun open(id: String) = scope.launch {
        stopLoop()
        sim?.let { save(it) }
        val w = runCatching { store.load(id) }.getOrNull() ?: return@launch refreshWorlds()
        val s = Simulation(w, content)
        sim = s
        journalLogKey = -1
        _away.value = null
        catchUpOffline(s)
        _openWorld.value = id
        publish(s)
        startLoop(s)
    }

    fun close() = scope.launch {
        stopLoop()
        sim?.let { save(it) }
        sim = null
        _state.value = null
        _away.value = null
        _openWorld.value = null
        refreshWorlds()
    }

    fun create(name: String, lore: String, residentIds: List<String>) = scope.launch {
        val profiles = residentIds.mapNotNull { library.profile(it) }
        val id = newWorldId()
        val w = WorldFactory.createApartment(content, id, name.ifBlank { "新世界" }, System.currentTimeMillis(), System.currentTimeMillis(), profiles, lore)
        store.save(w, System.currentTimeMillis())
        refreshWorlds()
        open(id)
    }

    /** 複製世界：完整的平行副本，之後各自發展。 */
    fun copy(id: String) = scope.launch {
        val src = runCatching { store.load(id) }.getOrNull() ?: return@launch
        val obj = WorldJson.json.parseToJsonElement(WorldJson.encode(src)).jsonObject
        val meta = obj["meta"]!!.jsonObject
        val newMeta = JsonObject(meta + mapOf("id" to JsonPrimitive(newWorldId()), "name" to JsonPrimitive("${src.meta.name}（副本）")))
        val copy = WorldJson.decode(JsonObject(obj + ("meta" to newMeta)).toString())
        store.save(copy, System.currentTimeMillis())
        refreshWorlds()
    }

    fun delete(id: String) = scope.launch {
        if (_openWorld.value == id) return@launch
        store.delete(id)
        refreshWorlds()
    }

    private fun newWorldId() = "w" + java.lang.Long.toString(System.currentTimeMillis(), 36) + (0..99).random()

    private fun catchUpOffline(s: Simulation) {
        val w = s.world
        if (w.offlineProgress != OfflineProgress.REALTIME || w.lastSavedRealEpochMs <= 0) return
        val awayMs = System.currentTimeMillis() - w.lastSavedRealEpochMs
        if (awayMs < 60_000) return
        val result = s.catchUp(awayMs)
        if (result.advancedGameMs >= 30 * GameTime.MS_PER_MINUTE) {
            val lines = journal.lines(w, fromSeq = result.fromSeq).filter { it.seq <= result.toSeq }
            _away.value = AwaySummary(Journal.duration(result.advancedGameMs), pickHighlights(lines))
        }
        save(s)
    }

    private fun pickHighlights(lines: List<JournalLine>): List<JournalLine> =
        if (lines.size <= 5) lines else lines.filterIndexed { i, _ -> i % (lines.size / 5 + 1) == 0 }.take(5)

    private fun publish(s: Simulation) {
        val w = s.world
        if (w.nextSeq != journalLogKey) {
            journalCache = journal.lines(w, limit = 150).asReversed()
            journalLogKey = w.nextSeq
        }
        _state.value = SceneMapper.map(s, content, SystemClock.elapsedRealtime(), journalCache)
    }

    private fun save(s: Simulation) {
        runCatching { store.save(s.world, System.currentTimeMillis()) }
    }

    // ───────────── 指令（全部排進模擬執行緒） ─────────────

    fun pet(id: String) = scope.launch { sim?.let { it.pet(CharacterId(id)); publish(it) } }

    fun setSpeed(speed: TimeSpeed) = scope.launch { sim?.let { it.setSpeed(speed); publish(it) } }

    fun dismissAway() { _away.value = null }

    suspend fun why(id: String): List<String> = withContext(dispatcher) {
        val s = sim ?: return@withContext emptyList()
        s.why(CharacterId(id)).take(5).map { it.explain() }
    }

    suspend fun give(itemId: String, characterId: String): Simulation.GiftResult? = withContext(dispatcher) {
        val s = sim ?: return@withContext null
        s.give(itemId, CharacterId(characterId)).also { publish(s) }
    }

    /** 邀請角色庫中的角色入住目前的世界。回傳錯誤訊息，成功時為 null。 */
    suspend fun invite(templateId: String): String? = withContext(dispatcher) {
        val s = sim ?: return@withContext "沒有開啟的世界"
        val p = s.world.departed.firstOrNull { it.id.value == templateId } ?: library.profile(templateId) ?: return@withContext "找不到角色"
        s.addResident(p).also { if (it == null) { save(s); publish(s) } }
    }

    fun removeResident(id: String) = scope.launch { sim?.let { it.removeResident(CharacterId(id)); save(it); publish(it) } }

    fun updateResident(profile: CharacterProfile) = scope.launch { sim?.let { it.updateProfile(profile); save(it); publish(it) } }

    suspend fun residentProfile(id: String): CharacterProfile? = withContext(dispatcher) {
        sim?.world?.profiles?.firstOrNull { it.id.value == id }
    }

    fun libraryChanged() { _libraryVersion.value++ }

    companion object {
        const val TICK_MS = 100L
    }
}
