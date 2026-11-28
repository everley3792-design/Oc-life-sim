package oc.core.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ModelTest {
    private fun profile(id: String, age: AgeStage) =
        CharacterProfile(id = CharacterId(id), name = id, ageStage = age, appearance = AppearanceRef("x"))

    @Test
    fun ageGateBlocksEveryMinorPairing() {
        val adult = profile("a", AgeStage.ADULT)
        AgeStage.entries.filter { it.isMinor }.forEach { minorStage ->
            val minor = profile("m", minorStage)
            assertFalse(AgeGate.romanceAllowed(adult, minor), "成人 × $minorStage 必須被阻擋")
            assertFalse(AgeGate.romanceAllowed(minor, adult), "$minorStage × 成人 必須被阻擋")
        }
        assertTrue(AgeGate.romanceAllowed(adult, profile("b", AgeStage.YOUNG_ADULT)))
        assertFalse(AgeGate.romanceAllowed(adult, adult), "不可與自己")
    }

    @Test
    fun timeSegmentsAndSeasons() {
        assertEquals(DaySegment.MORNING, GameTime.segment(GameTime.at(1, 8)))
        assertEquals(DaySegment.LATE_NIGHT, GameTime.segment(GameTime.at(3, 23, 30)))
        assertEquals(Season.SUMMER, GameTime.season(GameTime.at(29, 0)))
        assertEquals("07:05", GameTime.format(GameTime.at(4, 7, 5)))
        assertTrue(GameTime.hourInWindow(1f, 23, 7), "跨午夜區間")
        assertFalse(GameTime.hourInWindow(12f, 23, 7))
    }

    @Test
    fun contentIdPattern() {
        assertTrue(ContentId.isValid("core:furniture/bed_single"))
        assertFalse(ContentId.isValid("Core:furniture/bed"))
        assertFalse(ContentId.isValid("core/bed"))
        assertEquals("furniture", ContentId("core:furniture/bed").kind)
    }

    @Test
    fun personalityRange() {
        assertFailsWith<IllegalArgumentException> { Personality(mapOf(Dim.CURIOSITY to 120)) }
        assertEquals(1f, Personality(mapOf(Dim.CURIOSITY to 100)).norm(Dim.CURIOSITY))
        assertEquals(24, Dim.entries.size, "規格要求至少 24 維")
    }
}
