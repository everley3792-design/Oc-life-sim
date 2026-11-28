package oc.lifesim.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    val t = LocalTokens.current
    BasicText(text, style = Type.section.copy(color = t.ink), modifier = modifier.padding(top = 16.dp, bottom = 8.dp))
}

@Composable
fun Note(text: String, modifier: Modifier = Modifier) {
    val t = LocalTokens.current
    BasicText(text, style = Type.note.copy(color = t.inkSub), modifier = modifier)
}

@Composable
fun TextButton(label: String, t: Tokens = LocalTokens.current, enabled: Boolean = true, onClick: () -> Unit) {
    Box(
        Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = Type.body.copy(color = if (enabled) t.accent else t.inkSub, fontWeight = FontWeight.SemiBold))
    }
}

@Composable
fun PrimaryButton(label: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val t = LocalTokens.current
    Box(
        modifier.heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(if (enabled) t.accent else t.surface2)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = Type.body.copy(color = if (enabled) t.surface else t.inkSub, fontWeight = FontWeight.SemiBold))
    }
}

@Composable
fun OcTextField(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier, singleLine: Boolean = true, maxLength: Int = 40) {
    val t = LocalTokens.current
    BasicTextField(
        value = value, onValueChange = { onChange(it.take(maxLength)) }, singleLine = singleLine,
        textStyle = Type.body.copy(color = t.ink), cursorBrush = SolidColor(t.accent),
        modifier = modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).background(t.surface2)
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty()) BasicText(placeholder, style = Type.body.copy(color = t.inkSub))
                inner()
            }
        },
    )
}

@Composable
fun Chip(label: String, selected: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    val t = LocalTokens.current
    Box(
        Modifier.heightIn(min = 40.dp).clip(CircleShape)
            .background(if (selected) t.accentSoft else t.surface2)
            .then(if (selected) Modifier.border(1.dp, t.accent, CircleShape) else Modifier)
            .clickable(enabled = enabled, role = Role.Checkbox, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = Type.caption.copy(color = when { !enabled -> t.inkSub.copy(alpha = 0.5f); selected -> t.accent; else -> t.ink }))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChipFlow(content: @Composable () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
}

/** 0–100 的滑桿（基礎元件庫沒有，自己做；整條都可點與拖曳）。 */
@Composable
fun OcSlider(label: String, value: Int, onChange: (Int) -> Unit, left: String = "", right: String = "") {
    val t = LocalTokens.current
    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Row(Modifier.fillMaxWidth()) {
            BasicText(label, style = Type.caption.copy(color = t.ink), modifier = Modifier.weight(1f))
            BasicText("$value", style = Type.caption.copy(color = t.inkSub))
        }
        BoxWithConstraints(Modifier.fillMaxWidth().height(36.dp)) {
            val trackW = maxWidth
            val wPx = with(LocalDensity.current) { trackW.toPx() }
            fun set(x: Float) = onChange(((x / wPx) * 100).toInt().coerceIn(0, 100))
            Box(
                Modifier.fillMaxSize()
                    .pointerInput(wPx) { detectTapGestures { set(it.x) } }
                    .pointerInput(wPx) { detectDragGestures { change, _ -> set(change.position.x) } },
                contentAlignment = Alignment.CenterStart,
            ) {
                Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(t.surface2))
                Box(Modifier.fillMaxWidth(value / 100f).height(4.dp).clip(CircleShape).background(t.accent))
                Box(Modifier.offset(x = trackW * (value / 100f) - 10.dp).size(20.dp).clip(CircleShape).background(t.accent))
            }
        }
        if (left.isNotEmpty() || right.isNotEmpty()) Row(Modifier.fillMaxWidth()) {
            Note(left, Modifier.weight(1f)); Note(right)
        }
    }
}

/** 確認對話框：危險操作（刪除、搬離）一律先確認。 */
@Composable
fun ConfirmDialog(title: String, body: String, confirm: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val t = LocalTokens.current
    Box(
        Modifier.fillMaxSize().background(t.scrim)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onDismiss),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.padding(32.dp).widthIn(max = 420.dp).clip(RoundedCornerShape(16.dp)).background(t.surface)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .padding(24.dp),
        ) {
            BasicText(title, style = Type.section.copy(color = t.ink))
            Spacer(Modifier.height(8.dp))
            BasicText(body, style = Type.body.copy(color = t.inkSub))
            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton("取消", t, onClick = onDismiss)
                TextButton(confirm, t, onClick = onConfirm)
            }
        }
    }
}
