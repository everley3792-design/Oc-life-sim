package oc.lifesim.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import oc.core.content.ContentRegistry
import oc.core.model.AgeStage
import oc.core.model.AppearanceRef
import oc.core.model.CharacterId
import oc.core.model.CharacterProfile
import oc.core.model.Chronotype
import oc.core.model.ContentId
import oc.core.model.Dim
import oc.core.model.Personality

/** 角色資料草稿：匯入新角色與編輯既有角色共用。 */
data class ProfileDraft(
    val id: String,
    val appearanceId: String,
    val name: String = "",
    val nickname: String = "",
    val pronoun: String = "TA",
    val age: AgeStage = AgeStage.YOUNG_ADULT,
    val species: String = "",
    val identity: String = "",
    val backstory: String = "",
    val personality: Map<Dim, Int> = Dim.entries.associateWith { 50 },
    val traits: Set<String> = emptySet(),
    val likes: Set<String> = emptySet(),
    val dislikes: Set<String> = emptySet(),
    val bodyTags: Set<String> = emptySet(),
    val wake: Int = 7,
    val sleep: Int = 23,
) {
    fun toProfile(base: CharacterProfile? = null) = (base ?: CharacterProfile(id = CharacterId(id), name = name, appearance = AppearanceRef(appearanceId))).copy(
        name = name.trim(), nickname = nickname.trim(), pronoun = pronoun, ageStage = age,
        species = species.split('、', ',', '，').map { it.trim() }.filter { it.isNotEmpty() },
        identity = identity.split('、', ',', '，').map { it.trim() }.filter { it.isNotEmpty() },
        backstory = backstory.trim(), personality = Personality(personality), traits = traits.map { ContentId(it) },
        likes = likes, dislikes = dislikes, bodyTags = bodyTags,
        chronotype = if (wake != sleep) Chronotype(wake, sleep) else Chronotype(),
    )

    companion object {
        fun from(p: CharacterProfile) = ProfileDraft(
            id = p.id.value, appearanceId = p.appearance.assetId, name = p.name, nickname = p.nickname, pronoun = p.pronoun,
            age = p.ageStage, species = p.species.joinToString("、"), identity = p.identity.joinToString("、"), backstory = p.backstory,
            personality = Dim.entries.associateWith { p.personality[it] }, traits = p.traits.map { it.value }.toSet(),
            likes = p.likes, dislikes = p.dislikes, bodyTags = p.bodyTags, wake = p.chronotype.wakeHour, sleep = p.chronotype.sleepHour,
        )
    }
}

val TAG_LABELS = linkedMapOf(
    "sweets" to "甜食", "food" to "美食", "fruit" to "水果", "milk" to "牛奶", "bitter" to "苦的東西",
    "sunlight" to "陽光", "rain" to "下雨天", "cozy" to "窩著", "rest" to "休息", "reading" to "看書",
    "music" to "音樂", "screen" to "電視電腦", "play" to "玩耍", "active" to "活動身體", "nature" to "花草",
    "flower" to "花", "pretty" to "漂亮的東西", "collection" to "收藏", "tidy" to "整理", "cooking" to "做菜",
    "creative" to "創作", "bath" to "洗澡", "noisy" to "熱鬧", "quiet" to "安靜",
)

val BODY_LABELS = linkedMapOf(
    "tail" to "有尾巴", "fur" to "有毛皮", "quadruped" to "四足", "wings" to "有翅膀", "big_ears" to "大耳朵", "scales" to "有鱗片",
)

private val PRONOUNS = listOf("TA", "他", "她", "牠", "祂", "它")

@Composable
fun ProfileForm(draft: ProfileDraft, content: ContentRegistry, onChange: (ProfileDraft) -> Unit) {
    val t = LocalTokens.current
    var quiz by remember { mutableStateOf<List<QuizQuestion>?>(null) }
    var showSliders by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth()) {
        SectionTitle("名字")
        OcTextField(draft.name, { onChange(draft.copy(name = it)) }, "角色的名字（必填）")
        Spacer(Modifier.height(8.dp))
        OcTextField(draft.nickname, { onChange(draft.copy(nickname = it)) }, "暱稱（選填）")

        SectionTitle("代名詞")
        ChipFlow { PRONOUNS.forEach { p -> Chip(p, draft.pronoun == p) { onChange(draft.copy(pronoun = p)) } } }

        SectionTitle("年齡階段")
        ChipFlow { AgeStage.entries.forEach { a -> Chip(a.label, draft.age == a) { onChange(draft.copy(age = a)) } } }
        Note("兒童、少年與無年齡的角色，永遠不會進入任何戀愛相關的互動。", Modifier.padding(top = 6.dp))

        SectionTitle("種族與身份")
        OcTextField(draft.species, { onChange(draft.copy(species = it)) }, "種族，例如：精靈、史萊姆、人類")
        Spacer(Modifier.height(8.dp))
        OcTextField(draft.identity, { onChange(draft.copy(identity = it)) }, "身份，例如：學生、店員、魔王")
        Spacer(Modifier.height(8.dp))
        OcTextField(draft.backstory, { onChange(draft.copy(backstory = it)) }, "背景故事（選填）", singleLine = false, maxLength = 400)

        SectionTitle("身體特徵")
        Note("決定能做的動作，例如有尾巴才會追尾巴、有毛皮才會理毛。")
        Spacer(Modifier.height(8.dp))
        ChipFlow {
            BODY_LABELS.forEach { (k, label) -> Chip(label, k in draft.bodyTags) { onChange(draft.copy(bodyTags = draft.bodyTags.toggle(k))) } }
        }

        SectionTitle("個性")
        val q = quiz
        if (q == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("用問答決定", false) { quiz = CreationQuiz.draw() }
                Chip(if (showSliders) "收起細調" else "直接細調 24 項", showSliders) { showSliders = !showSliders }
            }
        } else {
            QuizBlock(q, onDone = { answers ->
                onChange(draft.copy(personality = CreationQuiz.apply(emptyMap(), answers)))
                quiz = null; showSliders = true
            }, onCancel = { quiz = null })
        }
        if (showSliders) Dim.entries.forEach { d ->
            OcSlider(d.label, draft.personality[d] ?: 50, { v -> onChange(draft.copy(personality = draft.personality + (d to v))) })
        }

        SectionTitle("特質（最多 5 個）")
        ChipFlow {
            content.traits.forEach { (id, trait) ->
                val selected = id.value in draft.traits
                val blocked = !selected && (draft.traits.size >= 5 || trait.excludes.any { it in draft.traits })
                Chip(trait.name, selected, enabled = !blocked) { onChange(draft.copy(traits = draft.traits.toggle(id.value))) }
            }
        }
        draft.traits.mapNotNull { content.traits[ContentId(it)] }.forEach { Note("${it.name}：${it.description}", Modifier.padding(top = 4.dp)) }

        SectionTitle("喜歡")
        ChipFlow {
            TAG_LABELS.forEach { (k, label) ->
                Chip(label, k in draft.likes, enabled = k !in draft.dislikes) { onChange(draft.copy(likes = draft.likes.toggle(k))) }
            }
        }
        SectionTitle("討厭")
        ChipFlow {
            TAG_LABELS.forEach { (k, label) ->
                Chip(label, k in draft.dislikes, enabled = k !in draft.likes) { onChange(draft.copy(dislikes = draft.dislikes.toggle(k))) }
            }
        }

        SectionTitle("作息")
        HourStepper("起床", draft.wake) { onChange(draft.copy(wake = it)) }
        HourStepper("睡覺", draft.sleep) { onChange(draft.copy(sleep = it)) }
        if (draft.wake == draft.sleep) BasicText("起床和睡覺時間不能相同", style = Type.note.copy(color = t.negative))
    }
}

@Composable
private fun HourStepper(label: String, hour: Int, onChange: (Int) -> Unit) {
    val t = LocalTokens.current
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        BasicText(label, style = Type.body.copy(color = t.ink), modifier = Modifier.weight(1f))
        TextButton("－", t) { onChange((hour + 23) % 24) }
        BasicText("%02d:00".format(hour), style = Type.body.copy(color = t.ink), modifier = Modifier.width(64.dp))
        TextButton("＋", t) { onChange((hour + 1) % 24) }
    }
}

@Composable
private fun QuizBlock(questions: List<QuizQuestion>, onDone: (List<QuizAnswer>) -> Unit, onCancel: () -> Unit) {
    val t = LocalTokens.current
    var index by remember { mutableIntStateOf(0) }
    val answers = remember { mutableListOf<QuizAnswer>() }
    val q = questions[index]
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(t.surface2).padding(16.dp)) {
        Note("第 ${index + 1} / ${questions.size} 題")
        Spacer(Modifier.height(4.dp))
        BasicText(q.text, style = Type.body.copy(color = t.ink))
        Spacer(Modifier.height(8.dp))
        q.answers.forEach { ans ->
            BasicText(
                ans.text, style = Type.body.copy(color = t.ink),
                modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(8.dp)).background(t.surface)
                    .clickable(role = Role.Button) {
                        answers += ans
                        if (index + 1 < questions.size) index++ else onDone(answers.toList())
                    }.heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 12.dp),
            )
        }
        TextButton("取消問答", t, onClick = onCancel)
    }
}

private fun Set<String>.toggle(k: String) = if (k in this) this - k else this + k
