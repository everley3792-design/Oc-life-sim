package oc.core.content

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class ContentRegistryTest {
    @Test
    fun builtinPackIsValid() {
        val c = ContentRegistry.builtin()
        assertEquals(20, c.traits.size, "MVP 特質數量")
        assertTrue(c.interactions.size >= 30, "互動數量 ${c.interactions.size}")
        assertTrue(c.moodlets.size >= 25, "心情小卡數量 ${c.moodlets.size}")
        println("內建內容：特質 ${c.traits.size}、心情小卡 ${c.moodlets.size}、家具 ${c.furniture.size}、互動 ${c.interactions.size}")
    }

    private fun base() = ContentRegistry.parse(
        ContentRegistry::class.java.getResourceAsStream("/content/core.json")!!.reader().readText()
    )

    @Test
    fun rejectsDanglingInteractionReference() {
        val bad = base().let { p -> p.copy(furniture = p.furniture + FurnitureDef("core:furniture/ghost", "幽靈", "seat", 10f, art = "x",
            slots = listOf(SlotDef(0f, oc.core.model.Lane.MID)), interactions = listOf("core:interaction/nope", "core:interaction/sleep"))) }
        val e = assertFailsWith<ContentValidationException> { ContentRegistry.build(listOf(bad)) }
        assertTrue(e.errors.any { "core:interaction/nope" in it })
    }

    @Test
    fun rejectsOneSidedTraitExclusionAndWeakTraits() {
        val bad = base().let { p -> p.copy(traits = p.traits + TraitDef("core:trait/odd", "怪", "只有一個效果", tagAffinity = mapOf("x" to 1.2f),
            excludes = listOf("core:trait/shy"))) }
        val e = assertFailsWith<ContentValidationException> { ContentRegistry.build(listOf(bad)) }
        assertTrue(e.errors.any { "雙向" in it })
        assertTrue(e.errors.any { "至少需要 2 項" in it })
    }

    @Test
    fun rejectsDuplicateIdsAndBadFormat() {
        val p = base()
        val bad = p.copy(moodlets = p.moodlets + p.moodlets.first() + p.moodlets.first().copy(id = "Bad Id"))
        val e = assertFailsWith<ContentValidationException> { ContentRegistry.build(listOf(bad)) }
        assertTrue(e.errors.any { "重複 ID" in it })
        assertTrue(e.errors.any { "格式錯誤" in it })
    }
}
