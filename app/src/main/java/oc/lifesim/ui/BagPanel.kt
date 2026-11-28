package oc.lifesim.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import oc.engine.render2d.ItemArt
import oc.lifesim.BagItem
import oc.lifesim.CharacterCard

@Composable
fun ItemIcon(art: String, modifier: Modifier = Modifier.size(40.dp)) {
    Canvas(modifier) { drawIntoCanvas { ItemArt.draw(it.nativeCanvas, art, size.width / 2, size.height / 2, size.minDimension * 0.9f) } }
}

/**
 * 快捷背包（§13.1）：浮動面板，不長期佔據畫面。
 * 把物品拖到角色身上就是送給 TA；也可以點物品後選角色（無障礙替代路徑）。
 */
@Composable
fun BagPanel(
    items: List<BagItem>, residents: List<CharacterCard>,
    onDragStart: (BagItem, Offset) -> Unit, onDrag: (Offset) -> Unit, onDragEnd: () -> Unit,
    onGive: (BagItem, String) -> Unit, onClose: () -> Unit,
) {
    val t = LocalTokens.current
    var selected by remember { mutableStateOf<BagItem?>(null) }
    Column(
        Modifier.widthIn(max = 340.dp).clip(RoundedCornerShape(16.dp)).background(t.surface.copy(alpha = 0.97f)).padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BasicText("背包", style = Type.section.copy(color = t.ink), modifier = Modifier.weight(1f))
            TextButton("收起", t, onClick = onClose)
        }
        Note("把物品拖到角色身上就能送出。每天早上 6 點會補給一些食物。")
        Spacer(Modifier.height(8.dp))
        if (items.isEmpty()) BasicText("背包空空的，明天早上再看看。", style = Type.caption.copy(color = t.inkSub))
        items.chunked(4).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { item ->
                    var origin by remember { mutableStateOf(Offset.Zero) }
                    Column(
                        Modifier.width(64.dp).heightIn(min = 72.dp).clip(RoundedCornerShape(8.dp))
                            .background(if (selected?.id == item.id) t.accentSoft else t.surface2)
                            .onGloballyPositioned { origin = it.positionInRoot() }
                            .pointerInput(item.id) {
                                detectDragGestures(
                                    onDragStart = { p -> onDragStart(item, origin + p) },
                                    onDrag = { change, _ -> onDrag(origin + change.position) },
                                    onDragEnd = onDragEnd, onDragCancel = onDragEnd,
                                )
                            }
                            .clickable(role = Role.Button, onClickLabel = "選擇${item.name}") { selected = if (selected?.id == item.id) null else item }
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        ItemIcon(item.art)
                        BasicText(item.name, style = Type.note.copy(color = t.ink, textAlign = androidx.compose.ui.text.style.TextAlign.Center))
                        BasicText("×${item.count}", style = Type.note.copy(color = t.inkSub))
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }
        selected?.let { item ->
            Box(Modifier.fillMaxWidth().height(1.dp).background(t.line))
            Spacer(Modifier.height(8.dp))
            BasicText(item.name, style = Type.body.copy(color = t.ink, fontWeight = FontWeight.SemiBold))
            BasicText("${item.category} · ${item.description}", style = Type.caption.copy(color = t.inkSub))
            Spacer(Modifier.height(8.dp))
            ChipFlow { residents.forEach { r -> Chip("送給${r.name}", false) { onGive(item, r.id); selected = null } } }
        }
    }
}
