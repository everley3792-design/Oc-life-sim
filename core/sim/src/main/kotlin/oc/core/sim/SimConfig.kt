package oc.core.sim

import oc.core.model.GameTime

object SimConfig {
    /** 走路速度：每現實秒 dp。視覺上的移動以現實時間計，才不會在現實同步模式下慢如蝸牛。 */
    const val WALK_DP_PER_REAL_SEC = 72f
    const val ENTER_REAL_MS = 450L
    const val EXIT_REAL_MS = 450L
    const val REEVALUATE_GAME_MS = 15 * GameTime.MS_PER_MINUTE
    const val NOVELTY_WINDOW_GAME_MS = 3 * GameTime.MS_PER_HOUR
    const val RESUME_MAX_AGE_GAME_MS = 2 * GameTime.MS_PER_HOUR
    const val RESUME_MIN_REMAINING_GAME_MS = 10 * GameTime.MS_PER_MINUTE
    const val PET_WINDOW_GAME_MS = 10 * GameTime.MS_PER_MINUTE
    const val REACTION_REAL_MS = 1600L
    const val WEATHER_PERIOD_GAME_MS = 3 * GameTime.MS_PER_HOUR
    const val MAX_OFFLINE_GAME_MS = 7 * GameTime.MS_PER_DAY
    const val TOP_K = 4
    const val RECENT_CAP = 96
}
