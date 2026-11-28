package oc.lifesim.ui

import android.view.HapticFeedbackConstants
import android.view.View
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import oc.core.model.TimeSpeed
import oc.engine.render2d.AppearanceLibrary
import oc.engine.render2d.SceneView
import oc.lifesim.BagItem
import oc.lifesim.CharacterCard
import oc.lifesim.SimHost
import kotlin.math.roundToInt

private enum class Tab(val label: String) { LIFE("生活"), WORLD("世界"), WORKSHOP("工坊"), RECORD("紀錄") }

/** 時間流速的切換順序：點時間膠囊依序切換。 */
private val speedCycle = listOf(TimeSpeed.NORMAL, TimeSpeed.FAST, TimeSpeed.VERY_FAST, TimeSpeed.PAUSED, TimeSpeed.RELAXED, TimeSpeed.REALTIME)

/** 根畫面：沒有開啟的世界時顯示世界列表；匯入與編輯以全螢幕覆蓋層呈現。 */
@Composable
fun AppRoot(host: SimHost) {
    val t = LocalTokens.current
    val open by host.openWorld.collectAsStateWithLifecycle()
    var overlay by remember { mutableStateOf<String?>(null) }
    var toast by remember { mutableStateOf<Pair<Int, String>?>(null) }
    var toastSeq by remember { mutableIntStateOf(0) }
    val showToast: (String) -> Unit = { msg -> toast = (++toastSeq) to msg }

    BackHandler(enabled = overlay != null) { overlay = null }
    Box(Modifier.fillMaxSize().background(t.bg)) {
        if (open == null) WorldsScreen(host, onImport = { overlay = "import" })
        else HomeScreen(host, onImport = { overlay = "import" }, onEdit = { overlay = "edit:$it" }, toast = showToast)

        when (val o = overlay) {
            null -> Unit
            "import" -> ImportFlow(host, onClose = { overlay = null }, toast = showToast)
            else -> EditProfileScreen(host, o.removePrefix("edit:"), onClose = { overlay = null }, toast = showToast)
        }

        val cur = toast
        if (cur != null) {
            LaunchedEffect(cur.first) { delay(2600); if (toast?.first == cur.first) toast = null }
            BasicText(
                cur.second, style = Type.caption.copy(color = t.surface),
                modifier = Modifier.align(Alignment.BottomCenter).windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(bottom = 96.dp, start = 24.dp, end = 24.dp).clip(RoundedCornerShape(16.dp))
                    .background(t.ink.copy(alpha = 0.88f)).padding(horizontal = 16.dp, vertical = 10.dp),
            )
        }
    }
}

@Composable
fun HomeScreen(host: SimHost, onImport: () -> Unit, onEdit: (String) -> Unit, toast: (String) -> Unit) {
    val t = LocalTokens.current
    val state by host.state.collectAsStateWithLifecycle()
    val away by host.away.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var tab by remember { mutableStateOf(Tab.LIFE) }
    var selected by remember { mutableStateOf<String?>(null) }
    var chromeVisible by remember { mutableStateOf(true) }
    var touchCounter by remember { mutableIntStateOf(0) }
    var bagOpen by remember { mutableStateOf(false) }
    var dragItem by remember { mutableStateOf<BagItem?>(null) }
    var dragPos by remember { mutableStateOf(Offset.Zero) }
    var sceneView by remember { mutableStateOf<SceneView?>(null) }
    val density = LocalDensity.current
    val sheetLift by animateFloatAsState(if (selected != null && tab == Tab.LIFE) with(density) { 170.dp.toPx() } else 0f, label = "lift")

    LaunchedEffect(touchCounter, selected, tab, bagOpen) {
        chromeVisible = true
        delay(6000)
        if (selected == null && tab == Tab.LIFE && !bagOpen) chromeVisible = false
    }
    BackHandler(enabled = tab != Tab.LIFE || selected != null || bagOpen) {
        when { bagOpen -> bagOpen = false; tab != Tab.LIFE -> tab = Tab.LIFE; else -> selected = null }
    }
    val s = state
    if (selected != null && s != null && s.characters.none { it.id == selected }) selected = null

    fun give(item: BagItem, charId: String) {
        scope.launch { host.give(item.id, charId)?.let { toast(it.message) } }
    }

    Box(Modifier.fillMaxSize().background(t.bg)) {
        SceneLayer(host, t, sheetLift, selected, visible = tab == Tab.LIFE, onReady = { sceneView = it },
            onTapCharacter = { selected = it; bagOpen = false; touchCounter++ },
            onTapEmpty = { selected = null; bagOpen = false; touchCounter++ },
        )

        if (tab == Tab.LIFE && s != null) {
            // 上方：時間膠囊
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

            if (s.characters.isEmpty()) {
                Column(Modifier.align(Alignment.Center).padding(32.dp).clip(RoundedCornerShape(16.dp)).background(t.surface).padding(24.dp)) {
                    BasicText("這個家還沒有人住", style = Type.section.copy(color = t.ink))
                    Note("到「世界」邀請居民，或到「工坊」匯入你的 OC。")
                    Row { TextButton("邀請居民", t) { tab = Tab.WORLD }; TextButton("匯入 OC", t, onClick = onImport) }
                }
            }

            // 右緣：背包把手
            if (!bagOpen && s.characters.isNotEmpty()) Box(
                Modifier.align(Alignment.CenterEnd).alpha(if (chromeVisible) 1f else 0.5f)
                    .clip(RoundedCornerShape(topStart = 16.dp, bottomStart = 16.dp)).background(t.surface.copy(alpha = 0.92f))
                    .clickable(role = Role.Button, onClickLabel = "打開背包") { bagOpen = true; selected = null }
                    .size(width = 40.dp, height = 72.dp),
                contentAlignment = Alignment.Center,
            ) { BasicText("背\n包", style = Type.caption.copy(color = t.ink)) }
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
                a.lines.forEach { BasicText(it.text, style = Type.caption.copy(color = t.ink), modifier = Modifier.padding(vertical = 3.dp)) }
                Spacer(Modifier.height(8.dp))
                TextButton("知道了", t) { host.dismissAway() }
            }
        }

        // 角色面板
        val card = s?.characters?.firstOrNull { it.id == selected }
        AnimatedVisibility(card != null && tab == Tab.LIFE, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically { it }, exit = slideOutVertically { it }) {
            if (card != null) CharacterSheet(card, host, t, onEdit = { onEdit("resident:${card.id}") }) { selected = null }
        }

        when (tab) {
            Tab.WORLD -> WorldTab(host, onEditResident = { onEdit("resident:$it") }, toast = toast)
            Tab.WORKSHOP -> WorkshopTab(host, onImport = onImport, onEdit = { onEdit("library:$it") }, toast = toast)
            Tab.RECORD -> RecordTab(s)
            Tab.LIFE -> Unit
        }

        // 背包面板與拖曳中的物品
        if (tab == Tab.LIFE && bagOpen && s != null) {
            Box(Modifier.align(Alignment.BottomEnd).windowInsetsPadding(WindowInsets.navigationBars)
                .padding(end = 12.dp, bottom = 84.dp).alpha(if (dragItem != null) 0.2f else 1f)) {
                BagPanel(
                    s.bag, s.characters,
                    onDragStart = { item, p -> dragItem = item; dragPos = p },
                    onDrag = { p -> dragPos = p; sceneView?.highlightId = sceneView?.characterAtScreen(p.x, p.y) },
                    onDragEnd = {
                        val item = dragItem
                        val target = sceneView?.characterAtScreen(dragPos.x, dragPos.y)
                        sceneView?.highlightId = null
                        dragItem = null
                        if (item != null && target != null) give(item, target)
                    },
                    onGive = { item, id -> give(item, id) },
                    onClose = { bagOpen = false },
                )
            }
        }
        dragItem?.let { item ->
            val half = with(density) { 28.dp.toPx() }
            ItemIcon(item.art, Modifier.offset { IntOffset((dragPos.x - half).roundToInt(), (dragPos.y - half * 2.2f).roundToInt()) }.size(56.dp))
        }

        // 底部導覽
        AnimatedVisibility(
            (chromeVisible || tab != Tab.LIFE) && selected == null, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut(),
        ) {
            Row(
                Modifier.fillMaxWidth().background(t.bg.copy(alpha = 0.94f)).windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
            ) {
                Tab.entries.forEach { item ->
                    val on = item == tab
                    Column(
                        Modifier.heightIn(min = 56.dp).width(80.dp).clip(RoundedCornerShape(16.dp))
                            .clickable(role = Role.Tab) { tab = item; bagOpen = false; touchCounter++ }.padding(vertical = 8.dp),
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
    host: SimHost, t: Tokens, lift: Float, selected: String?, visible: Boolean, onReady: (SceneView) -> Unit,
    onTapCharacter: (String) -> Unit, onTapEmpty: () -> Unit,
) {
    val state by host.state.collectAsStateWithLifecycle()
    val tap by rememberUpdatedState(onTapCharacter)
    val empty by rememberUpdatedState(onTapEmpty)
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            SceneView(ctx).apply {
                library = AppearanceLibrary { path -> host.library.open(path) }
                contentDescription = "生活場景"
                listener = object : SceneView.Listener {
                    override fun onTapCharacter(id: String) = tap(id)
                    override fun onTapEmpty() = empty()
                    override fun onPetCharacter(id: String) {
                        performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                        host.pet(id)
                    }
                }
                onReady(this)
            }
        },
        update = { v ->
            // 被其他頁面蓋住時停止繪製，省電
            v.visibility = if (visible) View.VISIBLE else View.INVISIBLE
            v.backgroundColorInt = t.bg.toArgb()
            v.liftScenePx = lift
            val st = state
            v.followId = selected ?: st?.characters?.firstOrNull()?.id
            if (st != null) v.submit(st.frame)
        },
    )
}

@Composable
private fun CharacterSheet(card: CharacterCard, host: SimHost, t: Tokens, onEdit: () -> Unit, onClose: () -> Unit) {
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
            TextButton("編輯", t, onClick = onEdit)
            TextButton("收起", t, onClick = onClose)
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
        BasicText("特質：" + card.traits.joinToString("、").ifBlank { "無" } + " · 對你的信任 ${card.trust}", style = Type.caption.copy(color = t.inkSub))
        Spacer(Modifier.height(12.dp))
        TextButton(if (why == null) "為什麼？" else "收起原因", t) {
            if (why == null) scope.launch { why = host.why(card.id) } else why = null
        }
        why?.let { lines ->
            Note("現在最想做的事（分數越高越想做）")
            lines.forEach { BasicText(it, style = Type.caption.copy(color = t.ink), modifier = Modifier.padding(vertical = 3.dp)) }
        }
        Spacer(Modifier.height(4.dp))
        Note("在${card.name}身上左右或上下輕滑可以摸摸；打開右邊的背包，把東西拖過來就能送禮。")
    }
}
