package oc.core.sim

import oc.core.content.ContentRegistry
import oc.core.model.CharacterProfile
import oc.core.model.ContentId
import oc.core.model.GameTime
import oc.core.model.LogKind
import oc.core.model.NeedKind
import oc.core.model.Phase
import oc.core.model.ReactionKind
import oc.core.model.TimeSpeed
import oc.core.model.WorldState
import oc.core.persist.WorldJson
import oc.core.text.Journal
import kotlin.system.measureTimeMillis
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class SimulationTest {
    private val content = ContentRegistry.builtin()

    private fun newWorld(seed: Long = 42, residents: List<CharacterProfile> = listOf(DefaultCharacters.cinnamonRoll())) =
        WorldFactory.createApartment(content, "test", "測試", seed, 0, residents)

    /** 以 100ms 現實步長、指定流速推進 [gameMs]。 */
    private fun Simulation.run(gameMs: Long, speed: TimeSpeed = TimeSpeed.FAST, each: (() -> Unit)? = null) {
        setSpeed(speed)
        val end = world.gameMs + gameMs
        while (world.gameMs < end) { step(100); each?.invoke() }
    }

    @Test
    fun thirtyDayLongRunKeepsInvariants() {
        val sim = Simulation(newWorld(), content)
        val violations = mutableListOf<String>()
        var lastHourChecked = -1L
        var lastChangeMs = sim.world.gameMs
        var lastActivityKey: String? = null
        var maxStuckMs = 0L
        sim.run(30 * GameTime.MS_PER_DAY) {
            val s = sim.world.characters[0]
            val key = s.activity?.let { "${it.interactionId}@${it.startedGameMs}" }
            if (key != lastActivityKey) { lastActivityKey = key; lastChangeMs = sim.world.gameMs }
            val isSleep = s.activity?.let { "sleep" in content.interaction(it.interactionId).tags } == true
            val stuck = sim.world.gameMs - lastChangeMs
            if (!isSleep) maxStuckMs = maxOf(maxStuckMs, stuck)
            val hour = sim.world.gameMs / GameTime.MS_PER_HOUR
            if (hour != lastHourChecked) { lastHourChecked = hour; violations += sim.invariantViolations() }
        }
        assertTrue(violations.isEmpty(), "不變量違反：${violations.take(10)}")
        assertTrue(maxStuckMs < 3 * GameTime.MS_PER_HOUR, "清醒時同一行為停留 ${maxStuckMs / GameTime.MS_PER_MINUTE} 分鐘")

        val w = sim.world
        val sleeps = w.log.filter { it.kind == LogKind.FINISH && it.interactionId == ContentId("core:interaction/sleep") }
        val days = sleeps.map { GameTime.dayIndex(it.gameMs) }.toSet()
        assertTrue(days.size >= 27, "30 天中有 ${days.size} 天完成夜間睡眠")
        val avgSleepH = sleeps.sumOf { it.durationGameMs } / GameTime.MS_PER_HOUR.toDouble() / 30
        assertTrue(avgSleepH in 6.0..10.5, "平均睡眠 $avgSleepH 小時")

        val variety = w.log.filter { it.kind == LogKind.FINISH }.mapNotNull { it.interactionId }.toSet()
        assertTrue(variety.size >= 22, "30 天內只做過 ${variety.size} 種互動")
        val s = w.characters[0]
        listOf(NeedKind.HUNGER, NeedKind.THIRST, NeedKind.ENERGY, NeedKind.HYGIENE).forEach {
            assertTrue(s.needs.getValue(it) > 5f, "${it.label} 在第 30 天仍過低：${s.needs[it]}")
        }
        println("30 日長跑：互動種類 ${variety.size}、平均睡眠 ${"%.1f".format(avgSleepH)} 小時、最長清醒停留 ${maxStuckMs / GameTime.MS_PER_MINUTE} 分鐘、紀錄 ${w.log.size} 筆")
        val counts = w.log.filter { it.kind == LogKind.FINISH }.groupingBy { content.interaction(it.interactionId!!).name }.eachCount()
        println("行為分布：" + counts.entries.sortedByDescending { it.value }.joinToString("、") { "${it.key} ${it.value}" })
    }

    @Test
    fun sameSeedSameLife() {
        val a = Simulation(newWorld(7), content).apply { run(3 * GameTime.MS_PER_DAY) }
        val b = Simulation(newWorld(7), content).apply { run(3 * GameTime.MS_PER_DAY) }
        assertEquals(a.world.log, b.world.log)
        val c = Simulation(newWorld(8), content).apply { run(3 * GameTime.MS_PER_DAY) }
        assertTrue(a.world.log != c.world.log, "不同種子應產生不同生活")
    }

    @Test
    fun saveLoadMidLifeContinuesIdentically() {
        val a = Simulation(newWorld(11), content).apply { run(2 * GameTime.MS_PER_DAY + 37 * GameTime.MS_PER_MINUTE) }
        val restored: WorldState = WorldJson.decode(WorldJson.encode(a.world))
        val b = Simulation(restored, content)
        a.run(GameTime.MS_PER_DAY); b.run(GameTime.MS_PER_DAY)
        assertEquals(a.world.log, b.world.log, "讀檔後的人生必須與未中斷的人生完全一致")
        assertEquals(WorldJson.encode(a.world), WorldJson.encode(b.world))
    }

    @Test
    fun traitsChangeBehaviour() {
        fun sweetsShare(profile: CharacterProfile): Double {
            val sim = Simulation(newWorld(5, listOf(profile)), content).apply { run(12 * GameTime.MS_PER_DAY) }
            val fin = sim.world.log.filter { it.kind == LogKind.FINISH && it.interactionId != null }
            val food = fin.filter { "food" in content.interaction(it.interactionId!!).tags || "drink" in content.interaction(it.interactionId!!).tags }
            return food.count { "sweets" in content.interaction(it.interactionId!!).tags }.toDouble() / food.size
        }
        val base = DefaultCharacters.cinnamonRoll()
        val plain = base.copy(traits = base.traits - ContentId("core:trait/sweet_tooth"), likes = base.likes - "sweets")
        val withSweet = sweetsShare(base)
        val without = sweetsShare(plain)
        println("甜食佔飲食比例：嗜甜 ${"%.2f".format(withSweet)}、無 ${"%.2f".format(without)}")
        assertTrue(withSweet > without * 1.3, "嗜甜特質應明顯提高甜食比例")
    }

    @Test
    fun interruptedActivityIsResumed() {
        val sim = Simulation(newWorld(3), content)
        sim.setSpeed(TimeSpeed.NORMAL)
        // 等到進入某個長時間的家具互動循環
        var guard = 0
        while (guard++ < 200_000) {
            sim.step(100)
            val a = sim.world.characters[0].activity
            if (a != null && a.phase == Phase.LOOP && a.furnitureId != null && a.loopDurationGameMs - a.loopElapsedGameMs > 20 * GameTime.MS_PER_MINUTE) break
        }
        val s = sim.world.characters[0]
        val interrupted = s.activity!!.interactionId
        sim.interrupt(s, "測試")
        repeat(200) { sim.step(100) }
        assertTrue(sim.world.log.any { it.kind == LogKind.INTERRUPT && it.interactionId == interrupted })
        assertTrue(sim.world.log.any { it.kind == LogKind.RESUME && it.interactionId == interrupted }, "被打斷的 $interrupted 應被接回")
        assertTrue(sim.invariantViolations().isEmpty())
    }

    @Test
    fun pettingReactsToPersonalityAndLimits() {
        val sim = Simulation(newWorld(9), content)
        val id = DefaultCharacters.CINNAMON_ROLL_ID
        sim.setSpeed(TimeSpeed.PAUSED)
        sim.world.characters[0].activity = null
        assertEquals(ReactionKind.HAPPY, sim.pet(id), "黏人的肉桂捲第一下應該開心")
        val reactions = (1..20).map { sim.pet(id) }
        assertTrue(ReactionKind.ANNOYED in reactions, "連續摸太多次應該會不耐煩")

        val shy = DefaultCharacters.cinnamonRoll().copy(traits = listOf(ContentId("core:trait/shy")), likes = emptySet())
        val shySim = Simulation(newWorld(9, listOf(shy)), content)
        val shyReactions = (1..4).map { shySim.pet(id) }
        assertTrue(ReactionKind.SHY in shyReactions, "害羞角色在信任低時應會害羞：$shyReactions")
    }

    @Test
    fun offlineCatchUpIsFastAndHealthy() {
        val sim = Simulation(newWorld(21), content)
        val ms = measureTimeMillis { sim.catchUp(24 * GameTime.MS_PER_HOUR) }
        println("離線補算 24 小時：$ms ms")
        assertTrue(ms < 1500, "補算耗時 $ms ms")
        assertTrue(sim.invariantViolations().isEmpty())
        assertTrue(sim.world.log.count { it.kind == LogKind.FINISH } > 10)
        val lines = Journal(content).lines(sim.world)
        assertTrue(lines.isNotEmpty())
        println("觀察日誌節錄：\n" + lines.takeLast(8).joinToString("\n") { "  ${it.timeLabel}　${it.text}" })
    }
}
