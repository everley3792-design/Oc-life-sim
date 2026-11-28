package oc.lifesim.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import oc.core.model.GameTime
import oc.lifesim.SimHost
import java.text.DateFormat
import java.util.Date

/** 開始畫面（§4.1）：先選世界，不強迫教學。 */
@Composable
fun WorldsScreen(host: SimHost, onImport: () -> Unit) {
    val t = LocalTokens.current
    val worlds by host.worlds.collectAsStateWithLifecycle()
    val version by host.libraryVersion.collectAsStateWithLifecycle()
    var creating by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf<Pair<String, String>?>(null) }
    LaunchedEffect(Unit) { host.refresh() }

    Box(Modifier.fillMaxSize().background(t.bg)) {
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            BasicText("你的世界", style = Type.title.copy(color = t.ink), modifier = Modifier.padding(top = 32.dp))
            Note("每個世界的居民、回憶與房子都各自獨立。")
            Spacer(Modifier.height(16.dp))
            if (worlds.isEmpty()) Note("還沒有世界。建立第一個吧。")
            worlds.forEach { w ->
                Column(
                    Modifier.fillMaxWidth().padding(vertical = 6.dp).clip(RoundedCornerShape(16.dp)).background(t.surface)
                        .clickable(role = Role.Button, onClickLabel = "進入${w.name}") { host.open(w.id) }.padding(16.dp),
                ) {
                    BasicText(w.name, style = Type.section.copy(color = t.ink))
                    BasicText(
                        "第 ${GameTime.dayNumber(w.gameMs)} 天 ${GameTime.format(w.gameMs)} · " +
                            (if (w.residents.isEmpty()) "沒有居民" else w.residents.joinToString("、")),
                        style = Type.caption.copy(color = t.inkSub),
                    )
                    if (w.lastSavedRealEpochMs > 0) Note("上次遊玩：" + DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(w.lastSavedRealEpochMs)))
                    Row {
                        TextButton("進入", t) { host.open(w.id) }
                        TextButton("複製", t) { host.copy(w.id) }
                        TextButton("刪除", t) { confirmDelete = w.id to w.name }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            if (!creating) {
                PrimaryButton("建立新世界", Modifier.fillMaxWidth()) { creating = true }
                TextButton("匯入 OC 到角色庫", t, onClick = onImport)
            }
            else CreateWorld(host, version) { creating = false }
            Spacer(Modifier.height(48.dp))
        }
        confirmDelete?.let { (id, name) ->
            ConfirmDialog("刪除「$name」？", "這個世界的居民、回憶與房子都會永久刪除，無法復原。角色庫裡的角色不受影響。", "刪除",
                onConfirm = { host.delete(id); confirmDelete = null }, onDismiss = { confirmDelete = null })
        }
    }
}

@Composable
private fun CreateWorld(host: SimHost, version: Int, onCancel: () -> Unit) {
    val t = LocalTokens.current
    var name by remember { mutableStateOf("") }
    var lore by remember { mutableStateOf("") }
    val library = remember(version) { host.library.list() }
    var residents by remember { mutableStateOf(library.take(1).map { it.profile.id.value }.toSet()) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(t.surface).padding(16.dp).windowInsetsPadding(WindowInsets.navigationBars)) {
        BasicText("建立新世界", style = Type.section.copy(color = t.ink, fontWeight = FontWeight.SemiBold))
        Spacer(Modifier.height(8.dp))
        OcTextField(name, { name = it }, "世界名稱")
        Spacer(Modifier.height(8.dp))
        OcTextField(lore, { lore = it }, "世界觀（選填），例如：魔法學院、賽博龐克公寓", singleLine = false, maxLength = 200)
        SectionTitle("一開始住進來的人")
        Note("住宅一開始是雙人公寓；人數超過床位時會自動加蓋臥室，最多 4 位。")
        Spacer(Modifier.height(8.dp))
        ChipFlow {
            library.forEach { e ->
                val id = e.profile.id.value
                Chip(e.profile.displayName, id in residents, enabled = id in residents || residents.size < 4) {
                    residents = if (id in residents) residents - id else residents + id
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Row {
            TextButton("取消", t, onClick = onCancel)
            Spacer(Modifier.weight(1f))
            PrimaryButton("建立") { host.create(name, lore, library.map { it.profile.id.value }.filter { it in residents }) }
        }
    }
}
