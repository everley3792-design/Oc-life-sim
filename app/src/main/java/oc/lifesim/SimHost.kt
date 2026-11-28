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
import oc.core.content.ContentRegistry
import oc.core.model.CharacterId
import oc.core.model.GameTime
import oc.core.model.OfflineProgress
import oc.core.model.TimeSpeed
import oc.core.persist.WorldStore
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

    private lateinit var content: ContentRegistry
    private lateinit var journal: Journal
    private var sim: Simulation? = null
    private var loopJob: Job? = null
    private var lastSaveAt = 0L
    private var journalCache: List<JournalLine> = emptyList()
    private var journalLogKey = -1L

    private val _state = MutableStateFlow<HostState?>(null)
    val state: StateFlow<HostState?> = _state
    private val _away = MutableStateFlow<AwaySummary?>(null)
    val away: StateFlow<AwaySummary?> = _away

    fun start() {
        scope.launch {
            val s = ensureLoaded()
            catchUpOffline(s)
            loopJob?.cancelAndJoin()
            loopJob = launch { loop(s) }
        }
    }

    fun stop() {
        scope.launch {
            loopJob?.cancelAndJoin()
            loopJob = null
            sim?.let { save(it) }
        }
    }

    private fun ensureLoaded(): Simulation {
        sim?.let { return it }
        content = ContentRegistry.builtin()
        journal = Journal(content)
        val world = if (store.exists(WORLD_ID)) {
            runCatching { store.load(WORLD_ID) }.getOrNull()
        } else null
        val w = world ?: WorldFactory.createApartment(
            content, WORLD_ID, "肉桂捲的家", seed = System.currentTimeMillis(), createdAtEpochMs = System.currentTimeMillis(),
        ).also { store.save(it, System.currentTimeMillis()) }
        return Simulation(w, content).also { sim = it }
    }

    private fun catchUpOffline(s: Simulation) {
        val w = s.world
        if (w.offlineProgress != OfflineProgress.REALTIME || w.lastSavedRealEpochMs <= 0) return
        val away = System.currentTimeMillis() - w.lastSavedRealEpochMs
        if (away < 60_000) return
        val result = s.catchUp(away)
        if (result.advancedGameMs >= 30 * GameTime.MS_PER_MINUTE) {
            val lines = w.log.filter { it.seq in result.fromSeq..result.toSeq }.mapNotNull { journal.line(w, it) }
            _away.value = AwaySummary(Journal.duration(result.advancedGameMs), pickHighlights(lines))
        }
        save(s)
    }

    private fun pickHighlights(lines: List<JournalLine>): List<JournalLine> =
        if (lines.size <= 5) lines else lines.filterIndexed { i, _ -> i % (lines.size / 5 + 1) == 0 }.take(5)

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

    private fun publish(s: Simulation) {
        val w = s.world
        val key = w.nextSeq
        if (key != journalLogKey) {
            journalCache = journal.lines(w, limit = 150).asReversed()
            journalLogKey = key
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

    companion object {
        const val WORLD_ID = "home"
        const val TICK_MS = 100L
    }
}
