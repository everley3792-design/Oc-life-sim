package oc.lifesim.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import oc.lifesim.HostState
import oc.lifesim.SimHost

/** 世界頁（§3.3 世界管理模式）：居民、邀請、搬離、切換世界。 */
@Composable
fun WorldTab(host: SimHost, onEditResident: (String) -> Unit, toast: (String) -> Unit) {
    val t = LocalTokens.current
    val s by host.state.collectAsStateWithLifecycle()
    val version by host.libraryVersion.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var confirmRemove by remember { mutableStateOf<Pair<String, String>?>(null) }
    val st = s ?: return
    val library = remember(version) { host.library.list() }
    val candidates = library.filter { e -> st.characters.none { it.id == e.profile.id.value } }

    Box(Modifier.fillMaxSize().background(t.bg)) {
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            BasicText(st.worldName, style = Type.title.copy(color = t.ink), modifier = Modifier.padding(top = 24.dp))
            Note("${st.day} · ${st.time} · ${st.weather}")
            SectionTitle("居民 ${st.characters.size} / ${st.residentCap}")
            if (st.characters.isEmpty()) Note("這個世界還沒有人住。從下面邀請，或到工坊匯入自己的 OC。")
            st.characters.forEach { c ->
                Column(Modifier.fillMaxWidth().padding(vertical = 6.dp).clip(RoundedCornerShape(16.dp)).background(t.surface).padding(16.dp)) {
                    BasicText(c.name, style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold))
                    Note("${c.activity} · 心情${c.mood}")
                    Row {
                        TextButton("編輯資料", t) { onEditResident(c.id) }
                        TextButton("請${c.name}搬走", t) { confirmRemove = c.id to c.name }
                    }
                }
            }
            SectionTitle("邀請居民")
            if (st.characters.size >= st.residentCap) Note("已經住滿了。")
            else if (candidates.isEmpty()) Note("角色庫裡的角色都住進來了。到工坊匯入新的 OC 吧。")
            else candidates.forEach { e ->
                Row(Modifier.fillMaxWidth()) {
                    Column(Modifier.weight(1f).padding(vertical = 12.dp)) {
                        BasicText(e.profile.displayName, style = Type.body.copy(color = t.ink))
                        Note(e.profile.species.joinToString("、").ifBlank { e.profile.ageStage.label })
                    }
                    TextButton("邀請", t) { scope.launch { toast(host.invite(e.profile.id.value) ?: "${e.profile.displayName}搬進來了") } }
                }
            }
            Note("床位不夠時，家裡會自動加蓋一間臥室。", Modifier.padding(top = 8.dp))
            SectionTitle("世界")
            TextButton("回到世界列表", t) { host.close() }
            Spacer(Modifier.height(120.dp))
        }
        confirmRemove?.let { (id, name) ->
            ConfirmDialog("請${name}搬走？", "${name}與大家的關係、共同回憶都會保留；之後重新邀請，一切都還在。", "搬走",
                onConfirm = { host.removeResident(id); confirmRemove = null; toast("${name}搬走了") },
                onDismiss = { confirmRemove = null })
        }
    }
}

/** 紀錄頁：觀察日誌與關係。 */
@Composable
fun RecordTab(s: HostState?) {
    val t = LocalTokens.current
    var tab by remember { mutableStateOf(0) }
    Column(Modifier.fillMaxSize().background(t.bg).windowInsetsPadding(WindowInsets.statusBars)) {
        Row(Modifier.padding(start = 16.dp, top = 16.dp)) {
            Chip("觀察日誌", tab == 0) { tab = 0 }
            Spacer(Modifier.width(8.dp))
            Chip("關係", tab == 1) { tab = 1 }
        }
        if (tab == 0) {
            Note("每一句都來自角色真正做過的事。", Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            val lines = s?.journal.orEmpty()
            if (lines.isEmpty()) BasicText("還沒有紀錄。先讓大家過一會兒生活吧。", style = Type.body.copy(color = t.inkSub), modifier = Modifier.padding(24.dp))
            LazyColumn(Modifier.weight(1f).padding(horizontal = 24.dp)) {
                items(lines, key = { it.seq }) { line ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                        Note(line.timeLabel)
                        Spacer(Modifier.height(2.dp))
                        BasicText(line.text, style = Type.body.copy(color = t.ink))
                    }
                }
                item { Spacer(Modifier.height(96.dp)) }
            }
        } else {
            val rels = s?.relations.orEmpty()
            Note("關係是雙向的：A 對 B 的感覺，不一定等於 B 對 A。", Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            if (rels.isEmpty()) BasicText("要有兩位以上的居民，才會開始有關係。", style = Type.body.copy(color = t.inkSub), modifier = Modifier.padding(24.dp))
            LazyColumn(Modifier.weight(1f).padding(horizontal = 24.dp)) {
                items(rels, key = { it.fromName + ">" + it.toName }) { r ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).clip(RoundedCornerShape(16.dp)).background(t.surface).padding(16.dp)) {
                        Row {
                            BasicText("${r.fromName} → ${r.toName}", style = Type.body.copy(color = t.ink), modifier = Modifier.weight(1f))
                            BasicText(r.type, style = Type.body.copy(color = t.accent, fontWeight = FontWeight.SemiBold))
                        }
                        Spacer(Modifier.height(8.dp))
                        r.axes.forEach { (label, v) ->
                            Row(Modifier.padding(vertical = 3.dp)) {
                                Note(label, Modifier.width(40.dp))
                                Box(Modifier.weight(1f).height(6.dp).padding(top = 6.dp).clip(CircleShape).background(t.surface2)) {
                                    Box(Modifier.fillMaxHeight().fillMaxWidth((v / 100f).coerceIn(0.01f, 1f)).clip(CircleShape).background(t.accent))
                                }
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(96.dp)) }
            }
        }
    }
}
