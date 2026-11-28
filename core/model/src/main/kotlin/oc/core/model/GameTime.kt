package oc.core.model

/** 一天中的時段（規格 §22.1）。 */
enum class DaySegment(val label: String) {
    PRE_DAWN("凌晨"), EARLY_MORNING("清晨"), MORNING("上午"), NOON("中午"),
    AFTERNOON("下午"), DUSK("傍晚"), NIGHT("夜晚"), LATE_NIGHT("深夜");
}

enum class Season(val label: String) { SPRING("春"), SUMMER("夏"), AUTUMN("秋"), WINTER("冬") }

/**
 * 世界時間工具。世界時間以「遊戲毫秒」計，0 = 第 1 天 00:00。
 * 使用 Long 而非浮點數，確保長時間運行與重播的確定性。
 */
object GameTime {
    const val MS_PER_SECOND = 1_000L
    const val MS_PER_MINUTE = 60_000L
    const val MS_PER_HOUR = 60 * MS_PER_MINUTE
    const val MS_PER_DAY = 24 * MS_PER_HOUR
    const val DAYS_PER_SEASON = 28

    fun dayIndex(ms: Long): Int = (ms / MS_PER_DAY).toInt()
    fun dayNumber(ms: Long): Int = dayIndex(ms) + 1
    fun minuteOfDay(ms: Long): Int = ((ms % MS_PER_DAY) / MS_PER_MINUTE).toInt()
    fun hourOfDay(ms: Long): Int = minuteOfDay(ms) / 60
    fun hourFloat(ms: Long): Float = (ms % MS_PER_DAY).toFloat() / MS_PER_HOUR

    fun segment(ms: Long): DaySegment = when (hourOfDay(ms)) {
        in 0..4 -> DaySegment.PRE_DAWN
        in 5..6 -> DaySegment.EARLY_MORNING
        in 7..10 -> DaySegment.MORNING
        in 11..12 -> DaySegment.NOON
        in 13..16 -> DaySegment.AFTERNOON
        in 17..18 -> DaySegment.DUSK
        in 19..22 -> DaySegment.NIGHT
        else -> DaySegment.LATE_NIGHT
    }

    fun season(ms: Long): Season = Season.entries[(dayIndex(ms) / DAYS_PER_SEASON) % 4]
    fun dayOfSeason(ms: Long): Int = dayIndex(ms) % DAYS_PER_SEASON + 1

    fun at(day: Int, hour: Int, minute: Int = 0): Long =
        (day - 1) * MS_PER_DAY + hour * MS_PER_HOUR + minute * MS_PER_MINUTE

    /** 判斷某小時是否落在 [startHour, endHour) 的環狀區間內（可跨午夜）。 */
    fun hourInWindow(hour: Float, startHour: Int, endHour: Int): Boolean =
        if (startHour <= endHour) hour >= startHour && hour < endHour
        else hour >= startHour || hour < endHour

    fun format(ms: Long): String {
        val m = minuteOfDay(ms)
        return "%02d:%02d".format(m / 60, m % 60)
    }
}
