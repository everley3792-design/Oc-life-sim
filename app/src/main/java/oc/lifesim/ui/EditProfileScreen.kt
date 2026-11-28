package oc.lifesim.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import oc.core.model.CharacterProfile
import oc.lifesim.SimHost

/** 編輯角色資料。target：library:<id> 編輯角色庫範本；resident:<id> 編輯目前世界裡的居民。 */
@Composable
fun EditProfileScreen(host: SimHost, target: String, onClose: () -> Unit, toast: (String) -> Unit) {
    val t = LocalTokens.current
    val (kind, id) = target.split(':', limit = 2).let { it[0] to it[1] }
    var base by remember { mutableStateOf<CharacterProfile?>(null) }
    var draft by remember { mutableStateOf<ProfileDraft?>(null) }
    LaunchedEffect(target) {
        base = if (kind == "library") host.library.profile(id) else host.residentProfile(id)
        draft = base?.let { ProfileDraft.from(it) }
    }
    Column(Modifier.fillMaxSize().background(t.bg).windowInsetsPadding(WindowInsets.statusBars)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton("取消", t, onClick = onClose)
            BasicText("編輯角色", style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
        }
        val d = draft
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            if (d == null) Note("讀取中…") else {
                if (kind == "resident") Note("這裡改的是住在這個世界的版本；角色庫裡的範本不會跟著改。")
                ProfileForm(d, host.content) { draft = it }
            }
            Spacer(Modifier.height(24.dp))
        }
        Box(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(horizontal = 24.dp, vertical = 12.dp)) {
            PrimaryButton("儲存", Modifier.fillMaxWidth(), enabled = d != null && d.name.isNotBlank() && d.wake != d.sleep) {
                val p = d!!.toProfile(base)
                if (kind == "library") { host.library.saveProfile(p); host.libraryChanged() } else host.updateResident(p)
                toast("已儲存"); onClose()
            }
        }
    }
}
