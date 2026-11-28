package oc.core.sim

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import oc.core.content.ContentRegistry
import oc.core.model.AgeStage
import oc.core.model.AppearanceRef
import oc.core.model.CharacterId
import oc.core.model.CharacterProfile
import oc.core.model.ContentId
import oc.core.model.Dim
import oc.core.model.GameTime
import oc.core.model.LogKind
import oc.core.model.NeedKind
import oc.core.model.Personality
import oc.core.model.RelAxis
import oc.core.model.TimeSpeed
import oc.core.persist.WorldJson
import oc.core.text.Journal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SocialAndResidentsTest {
    private val content = ContentRegistry.builtin()
    private val cinnamon = DefaultCharacters.cinnamonRoll()
    private val star = CharacterProfile(
        id = CharacterId("oc_test_star"), name = "小星", ageStage = AgeStage.YOUNG_ADULT, species = listOf("星星精靈"),
        identity = listOf("郵差"), bodyTags = setOf("wings"),
        personality = Personality(mapOf(Dim.SOCIABILITY to 80, Dim.INITIATIVE to 75, Dim.HUMOR to 70, Dim.CURIOSITY to 65)),
        traits = listOf(ContentId("core:trait/outgoing"), ContentId("core:trait/music_lover")),
        likes = setOf("sweets", "music"), appearance = AppearanceRef("oc_test_star"),
    )

    private fun Simulation.run(ms: Long, each: (() -> Unit)? = null) {
        setSpeed(TimeSpeed.FAST)
        val end = world.gameMs + ms
        while (world.gameMs < end) { step(100); each?.invoke() }
    }

    private fun twoWorld(seed: Long = 1) = Simulation(WorldFactory.createApartment(content, "t", "t", seed, 0, listOf(cinnamon, star)), content)

    @Test
    fun secondResidentExpandsHouseAndGetsOwnBed() {
        val sim = twoWorld()
        val w = sim.world
        assertEquals(5, w.rooms.size, "第二位居民應觸發加蓋臥室")
        val beds = w.furniture.filter { it.defId == ContentId("core:furniture/bed_single") }
        assertEquals(setOf(cinnamon.id, star.id), beds.mapNotNull { it.owner }.toSet())
        assertNotNull(w.relation(cinnamon.id, star.id)); assertNotNull(w.relation(star.id, cinnamon.id))
    }

    @Test
    fun twoResidentsThirtyDaysSocialLife() {
        val sim = twoWorld(3)
        val violations = mutableListOf<String>()
        var lastHour = -1L
        sim.run(30 * GameTime.MS_PER_DAY) {
            val h = sim.world.gameMs / GameTime.MS_PER_HOUR
            if (h != lastHour) { lastHour = h; violations += sim.invariantViolations() }
        }
        assertTrue(violations.isEmpty(), "不變量違反：${violations.distinct().take(8)}")
        val w = sim.world
        val socials = w.log.filter { it.kind == LogKind.SOCIAL }
        val rejects = w.log.count { it.kind == LogKind.SOCIAL_REJECT }
        val kinds = socials.mapNotNull { it.interactionId?.let { id -> content.interaction(id).name } }.groupingBy { it }.eachCount()
        val ab = w.relation(cinnamon.id, star.id)!!
        val ba = w.relation(star.id, cinnamon.id)!!
        println("30 日雙人：社交 ${socials.size} 次、被拒 $rejects 次、種類 $kinds")
        println("肉桂捲→小星：${ab.type} ${ab.axes.mapKeys { it.key.label }}")
        println("小星→肉桂捲：${ba.type} ${ba.axes.mapKeys { it.key.label }}")
        assertTrue(socials.size >= 30, "30 天只互動 ${socials.size} 次")
        // 回歸：被邀請的一方不能自己先走，讓雙人互動中途斷掉
        val broken = w.log.count { it.kind == LogKind.INTERRUPT && it.detail["reason"] == "對方離開了" }
        assertTrue(broken * 20 < socials.size, "雙人互動中途斷掉 $broken 次")
        assertTrue(kinds.size >= 4, "社交種類太少：$kinds")
        assertTrue(ab[RelAxis.FAMILIARITY] > 30f && ba[RelAxis.FAMILIARITY] > 30f, "熟悉度應明顯成長")
        assertTrue(w.memories.any { it.summaryKey == "first_meet" }, "應有初次見面的回憶")
        val sleepByOther = w.log.filter { it.kind == LogKind.FINISH && it.interactionId == ContentId("core:interaction/sleep") }
            .count { e -> w.furniture.first { it.id == e.furnitureId }.owner != e.characterId }
        assertEquals(0, sleepByOther, "不能睡在別人的床上")
        val lines = Journal(content).lines(w).filter { "小星" in it.text && "肉桂捲" in it.text }
        println("雙人日誌節錄：\n" + lines.takeLast(6).joinToString("\n") { "  ${it.timeLabel}　${it.text}" })
        assertTrue(lines.isNotEmpty())
    }

    @Test
    fun giftsFollowPreferences() {
        val sim = Simulation(WorldFactory.createApartment(content, "t", "t", 5, 0), content)
        sim.setSpeed(TimeSpeed.PAUSED)
        val w = sim.world
        val c = w.characters.first()
        c.activity = null
        c.needs[NeedKind.HUNGER] = 40f
        val before = w.bag["core:item/cinnamon_bun"]!!
        val r = sim.give("core:item/cinnamon_bun", cinnamon.id)
        assertEquals(Simulation.GiftReaction.LOVED, r.reaction, r.message)
        assertEquals(before - 1, w.bag["core:item/cinnamon_bun"])
        assertEquals("core:interaction/eat_gift", c.activity!!.interactionId.value)
        sim.run(10 * GameTime.MS_PER_MINUTE)
        assertTrue(c.needs.getValue(NeedKind.HUNGER) > 70f, "吃完禮物後應該飽了：${c.needs[NeedKind.HUNGER]}")

        c.activity = null
        val teaBefore = w.bag["core:item/herbal_tea"]!!
        val t = sim.give("core:item/herbal_tea", cinnamon.id)
        assertEquals(Simulation.GiftReaction.DISLIKED, t.reaction, "嗜甜的肉桂捲不喜歡苦茶")
        assertEquals(teaBefore, w.bag["core:item/herbal_tea"], "不喜歡就不收，物品留在背包")

        c.activity = null
        sim.give("core:item/flower", cinnamon.id)
        assertTrue(c.treasures.any { it.itemId == "core:item/flower" }, "禮物應被收藏")
        assertTrue(Journal(content).lines(w).any { "小花" in it.text })
    }

    @Test
    fun departAndReturnKeepsRelationships() {
        val sim = twoWorld(7)
        sim.run(5 * GameTime.MS_PER_DAY)
        val fam = sim.world.relation(cinnamon.id, star.id)!![RelAxis.FAMILIARITY]
        assertTrue(sim.removeResident(star.id))
        assertTrue(sim.invariantViolations().isEmpty())
        assertTrue(sim.world.departed.any { it.id == star.id })
        assertNull(sim.world.characters.firstOrNull { it.id == star.id })
        sim.run(GameTime.MS_PER_DAY)
        assertNull(sim.addResident(star))
        assertEquals(fam, sim.world.relation(cinnamon.id, star.id)!![RelAxis.FAMILIARITY], 0.01f, "回來後關係還在")
        assertEquals(5, sim.world.rooms.size, "重新入住用原本空出的床，不應再加蓋")
        sim.run(GameTime.MS_PER_DAY)
        assertTrue(sim.invariantViolations().isEmpty())
    }

    @Test
    fun residentCapIsEnforced() {
        val sim = Simulation(WorldFactory.createApartment(content, "t", "t", 1, 0), content)
        (1..3).forEach { i -> assertNull(sim.addResident(star.copy(id = CharacterId("oc_$i"), name = "居民$i"))) }
        assertNotNull(sim.addResident(star.copy(id = CharacterId("oc_9"))), "超過上限要拒絕")
        assertEquals(4, sim.world.characters.size)
    }

    @Test
    fun loadsVersionOneSave() {
        // 模擬 v0.1 的存檔：拿掉這一版才加入的欄位
        val v2 = WorldJson.json.parseToJsonElement(WorldJson.encode(Simulation(WorldFactory.createApartment(content, "t", "t", 9, 0), content).world)).jsonObject
        val dropped = setOf("relationships", "bag", "departed", "nextSessionId", "residentCap", "lastRefillDay")
        val v1 = JsonObject(v2.filterKeys { it !in dropped })
        val w = WorldJson.decode(v1.toString())
        val sim = Simulation(w, content)
        assertNull(sim.addResident(star))
        sim.run(2 * GameTime.MS_PER_DAY)
        assertTrue(sim.invariantViolations().isEmpty())
        assertTrue(w.bag.isNotEmpty(), "舊存檔第二天早上應收到補給")
    }
}
