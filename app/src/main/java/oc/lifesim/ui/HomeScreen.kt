package oc.lifesim.ui

import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import oc.core.model.TimeSpeed
import oc.lifesim.CharacterCard
import oc.lifesim.SimHost
import oc.engine.render2d.AppearanceLibrary
import oc.engine.render2d.SceneView

private enum class Tab(val label: String) { LIFE("生活"), RECORD("紀錄") }

/** 時間流速的切換順序：點時間膠囊依序切換。 */
private val speedCycle = listOf(TimeSpeed.NORMAL, TimeSpeed.FAST, TimeSpeed.VERY_FAST, TimeSpeed.PAUSED, TimeSpeed.RELAXED, TimeSpeed.REALTIME)

@Composable
fun HomeScreen(host: SimHost) {
    val t = LocalTokens.current
    val state by host.state.collectAsStateWithLifecycle()
    val away by host.away.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf(Tab.LIFE) }
    var selected by remember { mutableStateOf<String?>(null) }
    var chromeVisible by remember { mutableStateOf(true) }
    var touchCounter by remember { mutableIntStateOf(0) }
    val density = LocalDensity.current
    val sheetLift by animateFloatAsState(if (selected != null && tab == Tab.LIFE) with(density) { 170.dp.toPx() } else 0f, label = "lift")

    // C.5：觀察 6 秒無操作後收起底部導覽，時間膠囊淡出
    LaunchedEffect(touchCounter, selected, tab) {
        chromeVisible = true
        delay(6000)
        if (selected == null && tab == Tab.LIFE) chromeVisible = false
    }
    BackHandler(enabled = tab != Tab.LIFE || selected != null) {
        if (tab != Tab.LIFE) tab = Tab.LIFE else selected = null
    }

    Box(Modifier.fillMaxSize().background(t.bg)) {
        SceneLayer(host, t, sheetLift, selected,
            onTapCharacter = { selected = it; touchCounter++ },
            onTapEmpty = { selected = null; touchCounter++ },
        )

        // 上方：時間膠囊
        val s = state
        if (s != null) {
            val pillAlpha by animateFloatAsState(if (chromeVisible) 1f else 0.35f, label = "pill")
            Row(
                Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(top = 8.dp).align(Alignment.TopCenter)
                    .alpha(pillAlpha).clip(CircleShape).background(t.surface.copy(alpha = 0.92f))
                    .clickable(role = Role.Button, onClickLabel = "切換時間流速") {
                        val i = speedCycle.indexOf(s.speed)
                        host.setSpeed(speedCycle[(i + 1) % speedCycle.size]); touchCounter++
                    }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BasicText(s.time, style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold))
                Spacer(Modifier.width(8.dp))
                BasicText("${s.weather} · ${s.day}", style = Type.caption.copy(color = t.inkSub))
                Spacer(Modifier.width(8.dp))
                BasicText(s.speed.label, style = Type.caption.copy(color = if (s.speed == TimeSpeed.PAUSED) t.negative else t.accent))
            }
        }

        // 你不在的時候
        val a = away
        AnimatedVisibility(a != null && tab == Tab.LIFE, Modifier.align(Alignment.TopCenter), enter = fadeIn(), exit = fadeOut()) {
            if (a != null) Column(
                Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(top = 60.dp, start = 16.dp, end = 16.dp)
                    .clip(RoundedCornerShape(16.dp)).background(t.surface).padding(16.dp),
            ) {
                BasicText("你不在的時候 · ${a.durationLabel}", style = Type.section.copy(color = t.ink))
                Spacer(Modifier.height(8.dp))
                if (a.lines.isEmpty()) BasicText("一切平靜，沒有特別的事。", style = Type.caption.copy(color = t.inkSub))
                a.lines.forEach {
                    BasicText(it.text, style = Type.caption.copy(color = t.ink), modifier = Modifier.padding(vertical = 3.dp))
                }
                Spacer(Modifier.height(8.dp))
                TextButton("知道了", t) { host.dismissAway() }
            }
        }

        // 角色面板
        val card = s?.characters?.firstOrNull { it.id == selected }
        AnimatedVisibility(card != null && tab == Tab.LIFE, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically { it }, exit = slideOutVertically { it }) {
            if (card != null) CharacterSheet(card, host, t) { selected = null }
        }

        // 紀錄頁
        AnimatedVisibility(tab == Tab.RECORD, enter = fadeIn(), exit = fadeOut()) {
            JournalScreen(s, t)
        }

        // 底部導覽：只放真正能用的入口（不做假按鈕）
        AnimatedVisibility(
            (chromeVisible || tab != Tab.LIFE) && selected == null, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut(),
        ) {
            Row(
                Modifier.fillMaxWidth().background(t.bg.copy(alpha = 0.94f)).windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(horizontal = 24.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
            ) {
                Tab.entries.forEach { item ->
                    val on = item == tab
                    Column(
                        Modifier.heightIn(min = 56.dp).width(96.dp).clip(RoundedCornerShape(16.dp))
                            .clickable(role = Role.Tab) { tab = item; touchCounter++ }.padding(vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                    ) {
                        BasicText(item.label, style = Type.body.copy(color = if (on) t.ink else t.inkSub, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal))
                        Spacer(Modifier.height(4.dp))
                        Box(Modifier.size(5.dp).clip(CircleShape).background(if (on) t.accent else Color.Transparent))
                    }
                }
            }
        }
    }
}

@Composable
private fun SceneLayer(
    host: SimHost, t: Tokens, lift: Float, selected: String?,
    onTapCharacter: (String) -> Unit, onTapEmpty: () -> Unit,
) {
    val state by host.state.collectAsStateWithLifecycle()
    val tap by rememberUpdatedState(onTapCharacter)
    val empty by rememberUpdatedState(onTapEmpty)
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            SceneView(ctx).apply {
                library = AppearanceLibrary(ctx.assets)
                contentDescription = "生活場景"
                listener = object : SceneView.Listener {
                    override fun onTapCharacter(id: String) = tap(id)
                    override fun onTapEmpty() = empty()
                    override fun onPetCharacter(id: String) {
                        performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                        host.pet(id)
                    }
                }
            }
        },
        update = { v ->
            v.backgroundColorInt = t.bg.toArgb()
            v.liftScenePx = lift
            val st = state
            v.followId = selected ?: st?.characters?.firstOrNull()?.id
            if (st != null) v.submit(st.frame)
        },
    )
}

@Composable
private fun CharacterSheet(card: CharacterCard, host: SimHost, t: Tokens, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var why by remember(card.id) { mutableStateOf<List<String>?>(null) }
    val maxH = LocalConfiguration.current.screenHeightDp.dp * 0.5f
    Column(
        Modifier.fillMaxWidth().heightIn(max = maxH).clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
            .background(t.surface)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
            .windowInsetsPadding(WindowInsets.navigationBars)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BasicText(card.name, style = Type.title.copy(color = t.ink), modifier = Modifier.weight(1f))
            TextButton("收起", t, onClose)
        }
        BasicText("${card.activity} · 心情${card.mood}", style = Type.body.copy(color = t.ink))
        if (card.moodlets.isNotEmpty()) {
            Spacer(Modifier.height(4.dp))
            BasicText(card.moodlets.joinToString("、"), style = Type.caption.copy(color = t.inkSub))
        }
        Spacer(Modifier.height(16.dp))
        card.needs.chunked(3).forEach { row ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                row.forEach { n ->
                    Column(Modifier.weight(1f)) {
                        BasicText(n.label, style = Type.note.copy(color = t.inkSub))
                        Spacer(Modifier.height(4.dp))
                        Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(t.surface2)) {
                            val c = when { n.value < 25f -> t.negative; n.value < 50f -> t.caution; else -> t.positive }
                            Box(Modifier.fillMaxHeight().fillMaxWidth((n.value / 100f).coerceIn(0.02f, 1f)).clip(CircleShape).background(c))
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        BasicText("特質：" + card.traits.joinToString("、") + " · 對你的信任 ${card.trust}", style = Type.caption.copy(color = t.inkSub))
        Spacer(Modifier.height(12.dp))
        TextButton(if (why == null) "為什麼？" else "收起原因", t) {
            if (why == null) scope.launch { why = host.why(card.id) } else why = null
        }
        why?.let { lines ->
            BasicText("現在最想做的事（分數越高越想做）", style = Type.note.copy(color = t.inkSub))
            lines.forEach { BasicText(it, style = Type.caption.copy(color = t.ink), modifier = Modifier.padding(vertical = 3.dp)) }
        }
        Spacer(Modifier.height(4.dp))
        BasicText("在角色身上左右或上下輕滑，可以摸摸${card.name}。", style = Type.note.copy(color = t.inkSub))
    }
}

@Composable
private fun JournalScreen(s: oc.lifesim.HostState?, t: Tokens) {
    Column(Modifier.fillMaxSize().background(t.bg).windowInsetsPadding(WindowInsets.statusBars)) {
        BasicText("觀察日誌", style = Type.title.copy(color = t.ink), modifier = Modifier.padding(start = 24.dp, top = 24.dp, bottom = 8.dp))
        BasicText("每一句都來自角色真正做過的事。", style = Type.caption.copy(color = t.inkSub), modifier = Modifier.padding(horizontal = 24.dp))
        val lines = s?.journal.orEmpty()
        if (lines.isEmpty()) {
            BasicText("還沒有紀錄。先讓大家過一會兒生活吧。", style = Type.body.copy(color = t.inkSub), modifier = Modifier.padding(24.dp))
        }
        LazyColumn(Modifier.weight(1f).padding(horizontal = 24.dp)) {
            items(lines, key = { it.seq }) { line ->
                Column(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                    BasicText(line.timeLabel, style = Type.note.copy(color = t.inkSub))
                    Spacer(Modifier.height(2.dp))
                    BasicText(line.text, style = Type.body.copy(color = t.ink))
                }
            }
            item { Spacer(Modifier.height(96.dp)) }
        }
    }
}

@Composable
private fun TextButton(label: String, t: Tokens, onClick: () -> Unit) {
    Box(
        Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = TextStyle(fontSize = Type.body.fontSize, color = t.accent, fontWeight = FontWeight.SemiBold))
    }
}
