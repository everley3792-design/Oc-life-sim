package oc.lifesim.ui

import oc.core.model.Dim
import oc.core.model.Dim.*

/** 問答式人格創建（§5.3）。回答逐步形成人格光譜；不使用任何既有人格分類的名稱。 */
data class QuizAnswer(val text: String, val deltas: Map<Dim, Int>)
data class QuizQuestion(val text: String, val answers: List<QuizAnswer>)

object CreationQuiz {
    private fun a(text: String, vararg d: Pair<Dim, Int>) = QuizAnswer(text, d.toMap())

    val pool = listOf(
        QuizQuestion("在陌生的聚會中，會怎麼做？", listOf(
            a("主動認識所有人", SOCIABILITY to 25, INITIATIVE to 25, CONFIDENCE to 15),
            a("找一個看起來友善的人聊天", SOCIABILITY to 10, EMPATHY to 10),
            a("先觀察大家", CURIOSITY to 10, PATIENCE to 10, INITIATIVE to -10),
            a("找個安靜的地方待著", SOCIABILITY to -25, INDEPENDENCE to 10))),
        QuizQuestion("朋友突然邀請出門？", listOf(
            a("立刻答應", IMPULSIVITY to 20, ADVENTURE to 15),
            a("看當天心情", SENSITIVITY to 10, STABILITY to -10),
            a("想先知道還有誰會去", SENSITIVITY to 10, SOCIABILITY to -5),
            a("比較喜歡待在家", ADVENTURE to -20, SOCIABILITY to -10))),
        QuizQuestion("房間通常是什麼樣子？", listOf(
            a("一塵不染", ORDERLINESS to 25, PERFECTIONISM to 15),
            a("大致整齊", ORDERLINESS to 10),
            a("亂中有序", ORDERLINESS to -10, CREATIVITY to 10),
            a("找不到地板", ORDERLINESS to -25, IMPULSIVITY to 10))),
        QuizQuestion("被稱讚的時候？", listOf(
            a("大方說謝謝", CONFIDENCE to 20, EXPRESSIVENESS to 10),
            a("害羞得說不出話", SENSITIVITY to 15, CONFIDENCE to -15, EMOTIONAL_DISPLAY to 10),
            a("懷疑對方別有用心", CONFLICT to 10, STABILITY to -5, INDEPENDENCE to 5),
            a("開個玩笑帶過", HUMOR to 20))),
        QuizQuestion("朋友難過的時候？", listOf(
            a("抱抱對方", EMPATHY to 20, EMOTIONAL_DISPLAY to 15),
            a("幫忙想辦法", RESPONSIBILITY to 15, PATIENCE to 5),
            a("安靜地陪在旁邊", EMPATHY to 10, PATIENCE to 15),
            a("想辦法逗對方笑", HUMOR to 15, EXPRESSIVENESS to 10))),
        QuizQuestion("來到沒去過的地方？", listOf(
            a("衝進去探險", ADVENTURE to 25, RISK_TOLERANCE to 20, CURIOSITY to 10),
            a("先查好資料再去", PATIENCE to 10, ORDERLINESS to 10, RISK_TOLERANCE to -10),
            a("跟著朋友就好", DEPENDENCE to 20, INDEPENDENCE to -10),
            a("還是去熟悉的地方", ADAPTABILITY to -20, ADVENTURE to -15))),
        QuizQuestion("玩遊戲輸了？", listOf(
            a("再來一局！", COMPETITIVENESS to 25),
            a("無所謂，開心就好", COMPETITIVENESS to -15, STABILITY to 10),
            a("嘴上說沒關係，其實很不甘心", COMPETITIVENESS to 10, SENSITIVITY to 10, EMOTIONAL_DISPLAY to -10),
            a("研究怎麼才能贏", CURIOSITY to 10, PERFECTIONISM to 15))),
        QuizQuestion("有一整天的空閒？", listOf(
            a("動手做點東西", CREATIVITY to 25),
            a("看書或學新東西", CURIOSITY to 20, PATIENCE to 10),
            a("約朋友出去", SOCIABILITY to 15, INITIATIVE to 15),
            a("睡到自然醒", ADVENTURE to -10, STABILITY to 10))),
        QuizQuestion("跟人意見不合？", listOf(
            a("直接說出來", CONFLICT to 20, EXPRESSIVENESS to 15),
            a("委婉地表達", EMPATHY to 10, PATIENCE to 10),
            a("算了，不想吵", CONFLICT to -20),
            a("自己生悶氣", CONFLICT to -5, SENSITIVITY to 15, EMOTIONAL_DISPLAY to -15))),
        QuizQuestion("開心的時候？", listOf(
            a("手舞足蹈", EMOTIONAL_DISPLAY to 25, EXPRESSIVENESS to 10),
            a("馬上告訴朋友", SOCIABILITY to 10, EXPRESSIVENESS to 15),
            a("偷偷開心", EMOTIONAL_DISPLAY to -15),
            a("寫進日記裡", PATIENCE to 5, INDEPENDENCE to 10, CREATIVITY to 5))),
        QuizQuestion("計畫突然被打亂？", listOf(
            a("沒差，換個玩法", ADAPTABILITY to 25, STABILITY to 10),
            a("有點煩躁", STABILITY to -10, ORDERLINESS to 10),
            a("很慌張", STABILITY to -20, SENSITIVITY to 10),
            a("立刻重新排計畫", RESPONSIBILITY to 15, PERFECTIONISM to 10))),
        QuizQuestion("在意的人就在附近？", listOf(
            a("主動搭話", ROMANCE to 10, CONFIDENCE to 15, INITIATIVE to 10),
            a("偷偷看", ROMANCE to 15, CONFIDENCE to -10),
            a("裝作若無其事", EMOTIONAL_DISPLAY to -15),
            a("在意的人？沒有這種人", ROMANCE to -20))),
        QuizQuestion("答應別人的事？", listOf(
            a("一定做到", RESPONSIBILITY to 25),
            a("盡量做到", RESPONSIBILITY to 10),
            a("常常忘記", RESPONSIBILITY to -15, IMPULSIVITY to 10),
            a("看心情", RESPONSIBILITY to -20, IMPULSIVITY to 15))),
        QuizQuestion("一個人的時候？", listOf(
            a("很自在", INDEPENDENCE to 20, DEPENDENCE to -10),
            a("有點寂寞", DEPENDENCE to 20),
            a("找事情讓自己忙", RESPONSIBILITY to 5, ADVENTURE to 5),
            a("開始胡思亂想", SENSITIVITY to 15, STABILITY to -10))),
        QuizQuestion("冰箱裡剩最後一塊蛋糕？", listOf(
            a("馬上吃掉", IMPULSIVITY to 20),
            a("留給別人", EMPATHY to 20),
            a("切一半分享", EMPATHY to 10, SOCIABILITY to 10),
            a("先問問誰想吃", RESPONSIBILITY to 10, PATIENCE to 10, ORDERLINESS to 5))),
    )

    fun draw(n: Int = 10): List<QuizQuestion> = pool.shuffled().take(n)

    fun apply(base: Map<Dim, Int>, answers: List<QuizAnswer>): Map<Dim, Int> {
        val out = Dim.entries.associateWith { base[it] ?: 50 }.toMutableMap()
        answers.forEach { ans -> ans.deltas.forEach { (d, v) -> out[d] = (out.getValue(d) + v).coerceIn(0, 100) } }
        return out
    }
}
