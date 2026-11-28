package oc.lifesim.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import oc.lifesim.ImportDraft
import oc.lifesim.Importer
import oc.lifesim.SimHost

/** 工坊（§16）：目前提供 OC 匯入與角色庫管理。 */
@Composable
fun WorkshopTab(host: SimHost, onImport: () -> Unit, onEdit: (String) -> Unit, toast: (String) -> Unit) {
    val t = LocalTokens.current
    val version by host.libraryVersion.collectAsStateWithLifecycle()
    val openWorld by host.openWorld.collectAsStateWithLifecycle()
    val state by host.state.collectAsStateWithLifecycle()
    val entries = remember(version) { host.library.list() }
    val scope = rememberCoroutineScope()
    var confirmDelete by remember { mutableStateOf<String?>(null) }

    Box(Modifier.fillMaxSize().background(t.bg)) {
        Column(
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars).verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp),
        ) {
            BasicText("工坊", style = Type.title.copy(color = t.ink), modifier = Modifier.padding(top = 24.dp))
            Note("匯入自己的 OC。一張透明背景的立繪就能動起來；白底或單色背景的圖會自動去背。")
            Spacer(Modifier.height(16.dp))
            PrimaryButton("匯入 OC", Modifier.fillMaxWidth(), onClick = onImport)
            SectionTitle("角色庫")
            Note("角色庫的角色可以邀請到任何世界。人格資料與外觀分開保存。")
            entries.forEach { e ->
                val p = e.profile
                val inWorld = state?.characters?.any { it.id == p.id.value } == true
                Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).clip(RoundedCornerShape(16.dp)).background(t.surface).padding(16.dp)) {
                    BasicText(p.displayName + if (e.builtin) "（預設角色）" else "", style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold))
                    Note(listOf(p.ageStage.label, p.species.joinToString("、"), p.identity.joinToString("、")).filter { it.isNotBlank() }.joinToString(" · "))
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (!e.builtin) TextButton("編輯", t) { onEdit(p.id.value) }
                        if (openWorld != null && !inWorld) TextButton("邀請到這個世界", t) {
                            scope.launch { toast(host.invite(p.id.value) ?: "${p.displayName}搬進來了") }
                        }
                        if (inWorld) Note("已住在目前的世界", Modifier.padding(top = 14.dp, start = 12.dp))
                        if (!e.builtin && !inWorld) TextButton("刪除", t) { confirmDelete = p.id.value }
                    }
                }
            }
            Spacer(Modifier.height(120.dp))
        }
        confirmDelete?.let { id ->
            ConfirmDialog("從角色庫刪除？", "已經住在其他世界的這位角色不受影響，但之後無法再從角色庫邀請。", "刪除",
                onConfirm = { host.library.delete(id); host.libraryChanged(); confirmDelete = null },
                onDismiss = { confirmDelete = null })
        }
    }
}

private enum class Step { PICK, CLEAN, MARK, PROFILE }
private enum class Mark(val label: String) { FEET("腳底"), HEAD("頭頂"), EYES("眼睛"), TAIL("尾巴根部") }

/** 匯入精靈（F14）：選圖 → 去背 → 標記 → 角色資料。任何一步都可以返回，取消不會留下任何檔案。 */
@Composable
fun ImportFlow(host: SimHost, onClose: () -> Unit, toast: (String) -> Unit) {
    val t = LocalTokens.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val openWorld by host.openWorld.collectAsStateWithLifecycle()
    var step by remember { mutableStateOf(Step.PICK) }
    var draft by remember { mutableStateOf<ImportDraft?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val newId = remember { "oc_" + java.lang.Long.toString(System.currentTimeMillis(), 36) }
    var profile by remember { mutableStateOf(ProfileDraft(id = newId, appearanceId = newId)) }
    var mark by remember { mutableStateOf(Mark.EYES) }
    var inviteNow by remember { mutableStateOf(true) }

    fun reprocess(remove: Boolean, tol: Int) {
        val d = draft ?: return
        busy = true
        scope.launch {
            val nd = withContext(Dispatchers.Default) { Importer.prepare(d.source, remove, tol) }
            draft = nd.copy(facing = d.facing, heightDp = d.heightDp)
            busy = false
        }
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true; error = null
        scope.launch {
            runCatching { withContext(Dispatchers.Default) { Importer.prepare(Importer.decode(ctx.contentResolver, uri)) } }
                .onSuccess { draft = it; step = Step.CLEAN }
                .onFailure { error = "這張圖片無法讀取：${it.message ?: "未知的格式"}" }
            busy = false
        }
    }

    Column(Modifier.fillMaxSize().background(t.bg).windowInsetsPadding(WindowInsets.statusBars)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(if (step == Step.PICK) "取消" else "上一步", t) {
                step = when (step) { Step.PICK -> { onClose(); Step.PICK }; Step.CLEAN -> Step.PICK; Step.MARK -> Step.CLEAN; Step.PROFILE -> Step.MARK }
            }
            BasicText("匯入 OC · ${step.ordinal + 1}/4", style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            when (step) {
                Step.PICK -> {
                    SectionTitle("選擇角色圖片")
                    Note("支援 PNG、WebP、JPEG、GIF（取第一幀）。建議使用透明背景、角色完整入鏡的立繪。")
                    Spacer(Modifier.height(16.dp))
                    PrimaryButton(if (busy) "讀取中…" else "從相簿選擇", Modifier.fillMaxWidth(), enabled = !busy) {
                        picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    }
                    error?.let { BasicText(it, style = Type.caption.copy(color = t.negative), modifier = Modifier.padding(top = 12.dp)) }
                }
                Step.CLEAN -> draft?.let { d ->
                    SectionTitle("整理背景")
                    Preview(d, null, null)
                    Spacer(Modifier.height(8.dp))
                    Note(if (d.hadTransparency) "這張圖本來就是透明背景。" else "偵測到背景色，已自動去背。如果角色被吃掉一部分，調低容許度。")
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Chip("去除背景", d.removeBackground, enabled = !busy) { reprocess(!d.removeBackground, d.tolerance) }
                    }
                    if (d.removeBackground) OcSlider("容許度", d.tolerance, { v -> draft = d.copy(tolerance = v) }, "只去掉完全相同的顏色", "連相近的顏色也去掉")
                    if (d.removeBackground) TextButton("套用容許度", t, enabled = !busy) { reprocess(true, d.tolerance) }
                }
                Step.MARK -> draft?.let { d ->
                    SectionTitle("標記位置")
                    Note("腳底與頭頂已自動找好。點選下方類型後，在圖上點一下就能修正。標出眼睛，角色就會眨眼；標出尾巴根部，尾巴就會擺動。")
                    Spacer(Modifier.height(8.dp))
                    ChipFlow { Mark.entries.forEach { m -> Chip(m.label, mark == m) { mark = m } } }
                    Spacer(Modifier.height(8.dp))
                    Preview(d, mark) { x, y ->
                        draft = when (mark) {
                            Mark.FEET -> d.copy(feetX = x, feetY = y)
                            Mark.HEAD -> d.copy(headX = x, headY = y)
                            Mark.EYES -> d.copy(eyes = (d.eyes + (x to y)).takeLast(2))
                            Mark.TAIL -> d.copy(tail = x to y)
                        }
                    }
                    Row { TextButton("清除眼睛", t) { draft = d.copy(eyes = emptyList()) }; TextButton("清除尾巴", t) { draft = d.copy(tail = null) } }
                    if (d.eyes.isNotEmpty()) OcSlider("眼睛大小", (d.eyeSize * 1000).toInt().coerceIn(0, 100), { v -> draft = d.copy(eyeSize = (v.coerceAtLeast(10)) / 1000f) })
                    SectionTitle("臉朝哪邊")
                    ChipFlow {
                        Chip("臉朝左", d.facing == -1) { draft = d.copy(facing = -1) }
                        Chip("臉朝右", d.facing == 1) { draft = d.copy(facing = 1) }
                        Chip("正面", d.facing == 0) { draft = d.copy(facing = 0) }
                    }
                    SectionTitle("體型")
                    ChipFlow {
                        listOf("小" to 100f, "中" to 130f, "大" to 160f).forEach { (l, h) -> Chip(l, d.heightDp == h) { draft = d.copy(heightDp = h) } }
                    }
                }
                Step.PROFILE -> {
                    ProfileForm(profile, host.content) { profile = it }
                    if (openWorld != null) {
                        Spacer(Modifier.height(12.dp))
                        Chip("儲存後立刻邀請到目前的世界", inviteNow) { inviteNow = !inviteNow }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
        Box(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(horizontal = 24.dp, vertical = 12.dp)) {
            when (step) {
                Step.PICK -> Unit
                Step.CLEAN -> PrimaryButton("下一步", Modifier.fillMaxWidth(), enabled = !busy) { step = Step.MARK }
                Step.MARK -> PrimaryButton("下一步", Modifier.fillMaxWidth()) { step = Step.PROFILE }
                Step.PROFILE -> PrimaryButton(if (busy) "儲存中…" else "儲存到角色庫", Modifier.fillMaxWidth(),
                    enabled = !busy && profile.name.isNotBlank() && profile.wake != profile.sleep) {
                    val d = draft ?: return@PrimaryButton
                    busy = true
                    scope.launch {
                        val p = profile.toProfile()
                        runCatching { withContext(Dispatchers.IO) { host.library.saveImported(p, d.image, Importer.appearanceJson(p.id.value, d)) } }
                            .onSuccess {
                                host.libraryChanged()
                                val msg = if (openWorld != null && inviteNow) host.invite(p.id.value) ?: "${p.displayName}搬進來了" else "${p.displayName}已加入角色庫"
                                toast(msg); onClose()
                            }
                            .onFailure { error = "儲存失敗：${it.message}" }
                        busy = false
                    }
                }
            }
        }
    }
}

/** 棋盤格底的預覽圖；可選擇在圖上點選標記位置。 */
@Composable
private fun Preview(d: ImportDraft, mark: Any?, onTap: ((Float, Float) -> Unit)?) {
    val t = LocalTokens.current
    val img = remember(d.image) { d.image.asImageBitmap() }
    BoxWithConstraints(
        Modifier.fillMaxWidth().heightIn(max = 360.dp).aspectRatio(d.image.width.toFloat() / d.image.height)
            .clip(RoundedCornerShape(16.dp)).background(t.surface2),
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val cell = 12.dp.toPx()
            var y = 0f; var row = 0
            while (y < size.height) {
                var x = if (row % 2 == 0) 0f else cell
                while (x < size.width) { drawRect(Color(0x14000000), Offset(x, y), Size(cell, cell)); x += cell * 2 }
                y += cell; row++
            }
        }
        Image(img, contentDescription = "角色預覽", modifier = Modifier.fillMaxSize()
            .then(if (onTap != null) Modifier.pointerInput(d.image, mark) {
                detectTapGestures { p -> onTap(p.x / size.width * d.image.width, p.y / size.height * d.image.height) }
            } else Modifier))
        if (onTap != null) Canvas(Modifier.fillMaxSize()) {
            val k = size.width / d.image.width
            fun dot(x: Float, y: Float, c: Color) {
                drawCircle(Color.White, 9.dp.toPx(), Offset(x * k, y * k))
                drawCircle(c, 6.dp.toPx(), Offset(x * k, y * k))
            }
            drawLine(t.accent, Offset(0f, d.feetY * k), Offset(size.width, d.feetY * k), strokeWidth = 1.dp.toPx())
            dot(d.feetX, d.feetY, t.accent)
            dot(d.headX, d.headY, t.positive)
            d.eyes.forEach { (x, y) ->
                drawCircle(t.caution, d.image.height * d.eyeSize * k, Offset(x * k, y * k), style = Stroke(2.dp.toPx()))
            }
            d.tail?.let { (x, y) -> dot(x, y, Color(0xFF7A6CC0)) }
        }
    }
    Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (onTap != null) { Note("● 腳底"); Note("● 頭頂"); Note("○ 眼睛"); Note("● 尾巴") }
    }
}
