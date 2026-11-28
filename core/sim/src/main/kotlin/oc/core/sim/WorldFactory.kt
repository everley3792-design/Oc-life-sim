package oc.core.sim

import oc.core.content.ContentRegistry
import oc.core.model.AgeStage
import oc.core.model.AppearanceRef
import oc.core.model.CharacterId
import oc.core.model.CharacterProfile
import oc.core.model.Chronotype
import oc.core.model.ContentId
import oc.core.model.Dim
import oc.core.model.FurnitureId
import oc.core.model.FurnitureInstance
import oc.core.model.GameTime
import oc.core.model.Lane
import oc.core.model.Personality
import oc.core.model.Room
import oc.core.model.RoomId
import oc.core.model.SpeechStyle
import oc.core.model.WorldMeta
import oc.core.model.WorldState

object DefaultCharacters {
    val CINNAMON_ROLL_ID = CharacterId("char_cinnamon_roll")

    /**
     * 預設角色「肉桂捲」。外觀來自玩家提供的原畫；人格與喜好是依造型推測的起始值，
     * 全部可在角色資料中修改。
     */
    fun cinnamonRoll() = CharacterProfile(
        id = CINNAMON_ROLL_ID,
        name = "肉桂捲",
        pronoun = "TA",
        ageStage = AgeStage.AGELESS,
        species = listOf("毛茸茸的小獸"),
        bodyTags = setOf("quadruped", "tail", "fur", "big_ears"),
        personality = Personality(
            mapOf(
                Dim.SOCIABILITY to 55, Dim.INITIATIVE to 40, Dim.SENSITIVITY to 70, Dim.STABILITY to 55,
                Dim.CURIOSITY to 78, Dim.ADVENTURE to 45, Dim.CREATIVITY to 55, Dim.RESPONSIBILITY to 50,
                Dim.EMPATHY to 72, Dim.COMPETITIVENESS to 25, Dim.CONFIDENCE to 40, Dim.EXPRESSIVENESS to 50,
                Dim.CONFLICT to 20, Dim.INDEPENDENCE to 45, Dim.DEPENDENCE to 62, Dim.HUMOR to 55,
                Dim.ROMANCE to 50, Dim.PERFECTIONISM to 35, Dim.IMPULSIVITY to 58, Dim.PATIENCE to 55,
                Dim.ORDERLINESS to 40, Dim.EMOTIONAL_DISPLAY to 68, Dim.ADAPTABILITY to 50, Dim.RISK_TOLERANCE to 35,
            )
        ),
        traits = listOf("sweet_tooth", "sun_lover", "cuddly", "curious", "sound_sensitive").map { ContentId("core:trait/$it") },
        likes = setOf("sweets", "sunlight", "cozy"),
        dislikes = setOf("bath"),
        chronotype = Chronotype(wakeHour = 7, sleepHour = 22),
        speech = SpeechStyle(politeness = 60, directness = 40, verbosity = 35),
        appearance = AppearanceRef("cinnamon_roll"),
    )
}

object WorldFactory {
    const val ROOM_WIDTH = 360f

    /** 首發房型「雙人公寓」：臥室｜客廳｜廚房｜浴室，一層四間。 */
    fun createApartment(
        content: ContentRegistry,
        id: String,
        name: String,
        seed: Long,
        createdAtEpochMs: Long,
        residents: List<CharacterProfile> = listOf(DefaultCharacters.cinnamonRoll()),
        lore: String = "",
    ): WorldState {
        val rooms = listOf(
            Room(RoomId("bedroom"), "臥室", 0f, ROOM_WIDTH, wallpaper = "peach", floor = "wood_light"),
            Room(RoomId("living"), "客廳", ROOM_WIDTH, ROOM_WIDTH, wallpaper = "cream", floor = "wood_warm"),
            Room(RoomId("kitchen"), "廚房", ROOM_WIDTH * 2, ROOM_WIDTH, wallpaper = "mint", floor = "tile_cream"),
            Room(RoomId("bath"), "浴室", ROOM_WIDTH * 3, ROOM_WIDTH, wallpaper = "sky", floor = "tile_blue"),
        )
        var n = 0
        fun f(def: String, room: String, x: Float) =
            FurnitureInstance(FurnitureId("f${++n}_$def"), ContentId("core:furniture/$def"), RoomId(room), x)

        val furniture = mutableListOf(
            f("bed_single", "bedroom", 95f),
            f("window_bedroom", "bedroom", 200f),
            f("desk", "bedroom", 295f),
            f("lamp_floor", "bedroom", 22f),
            f("rug_round", "bedroom", 190f),
            f("plant_pot", "bedroom", 338f),
            f("bookshelf", "living", 400f),
            f("window_living", "living", 505f),
            f("sofa", "living", 505f),
            f("radio", "living", 610f),
            f("wall_clock", "living", 615f),
            f("tv", "living", 670f),
            f("toy_basket", "living", 440f),
            f("fridge", "kitchen", 760f),
            f("stove", "kitchen", 860f),
            f("dining_table", "kitchen", 990f),
            f("sink", "bath", 1130f),
            f("bathtub", "bath", 1290f),
            f("plant_pot", "bath", 1205f),
        )
        furniture.forEach { content.furniture(it.defId) } // 確認全部存在
        val world = WorldState(
            meta = WorldMeta(id = id, name = name, lore = lore, seed = seed, createdAtEpochMs = createdAtEpochMs, styleTags = listOf("溫馨日常")),
            gameMs = GameTime.at(1, 7, 30),
            rooms = rooms.toMutableList(),
            furniture = furniture,
            profiles = mutableListOf(),
            characters = mutableListOf(),
            lastRefillDay = 1,
        )
        content.items.values.filter { it.starter > 0 }.forEach { world.bag[it.id] = it.starter }
        val sim = Simulation(world, content)
        residents.forEach { p -> sim.addResident(p)?.let { error(it) } }
        // 第一位居民從臥室開始一天
        world.characters.firstOrNull()?.let { it.x = 180f }
        return world
    }
}
