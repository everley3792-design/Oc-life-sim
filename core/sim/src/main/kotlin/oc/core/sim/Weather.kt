package oc.core.sim

import oc.core.model.GameTime
import oc.core.model.LogKind
import oc.core.model.Season
import oc.core.model.Weather
import oc.core.model.WorldState

/** 天氣馬可夫鏈；轉移表依季節調整。 */
internal class WeatherSystem(private val world: WorldState, private val sim: Simulation) {
    private val rng = Rng(world, "weather")

    fun update() {
        if (world.gameMs < world.nextWeatherCheckGameMs) return
        world.nextWeatherCheckGameMs = world.gameMs + SimConfig.WEATHER_PERIOD_GAME_MS
        val rainy = when (GameTime.season(world.gameMs)) {
            Season.SPRING -> 0.30f; Season.SUMMER -> 0.25f; Season.AUTUMN -> 0.20f; Season.WINTER -> 0.15f
        }
        val next = when (world.weather) {
            Weather.SUNNY -> pick(Weather.SUNNY to 0.62f, Weather.CLOUDY to 0.30f, Weather.OVERCAST to 0.08f)
            Weather.CLOUDY -> pick(Weather.SUNNY to 0.35f, Weather.CLOUDY to 0.35f, Weather.OVERCAST to 0.20f, Weather.DRIZZLE to rainy * 0.5f)
            Weather.OVERCAST -> pick(Weather.CLOUDY to 0.35f, Weather.OVERCAST to 0.25f, Weather.DRIZZLE to rainy, Weather.RAIN to rainy * 0.6f)
            Weather.DRIZZLE -> pick(Weather.OVERCAST to 0.40f, Weather.DRIZZLE to 0.30f, Weather.RAIN to 0.25f)
            Weather.RAIN -> pick(Weather.DRIZZLE to 0.40f, Weather.RAIN to 0.30f, Weather.STORM to 0.10f, Weather.OVERCAST to 0.25f)
            Weather.STORM -> pick(Weather.RAIN to 0.70f, Weather.STORM to 0.20f)
        }
        if (next != world.weather) {
            world.weather = next
            sim.log(LogKind.WEATHER, detail = mapOf("weather" to next.name))
        }
    }

    private fun pick(vararg options: Pair<Weather, Float>): Weather {
        var r = rng.nextFloat() * options.sumOf { it.second.toDouble() }.toFloat()
        for ((w, p) in options) { r -= p; if (r <= 0f) return w }
        return options.last().first
    }
}
