package oc.lifesim.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** 設計 Token（C.2）。程式內不得寫死色碼，一律從這裡取。 */
@Immutable
data class Tokens(
    val bg: Color, val surface: Color, val surface2: Color, val ink: Color, val inkSub: Color,
    val line: Color, val accent: Color, val accentSoft: Color, val positive: Color, val caution: Color, val negative: Color,
    val scrim: Color, val dark: Boolean,
)

val LightTokens = Tokens(
    bg = Color(0xFFF5F1EA), surface = Color(0xFFFFFDF9), surface2 = Color(0xFFEFE9E0), ink = Color(0xFF24222A),
    inkSub = Color(0xFF7E7986), line = Color(0xFFE6DED2), accent = Color(0xFFD9693F), accentSoft = Color(0x1FD9693F),
    positive = Color(0xFF4F9D7A), caution = Color(0xFFC9952E), negative = Color(0xFFC8524B), scrim = Color(0x52000000), dark = false,
)

val DarkTokens = Tokens(
    bg = Color(0xFF141317), surface = Color(0xFF1D1C21), surface2 = Color(0xFF26252B), ink = Color(0xFFEEEAF2),
    inkSub = Color(0xFF9A95A3), line = Color(0xFF2F2D35), accent = Color(0xFFF08A63), accentSoft = Color(0x2EF08A63),
    positive = Color(0xFF6CC39B), caution = Color(0xFFE0B256), negative = Color(0xFFE37A72), scrim = Color(0x7A000000), dark = true,
)

/** 字級只有五種：24 / 18 / 16 / 14 / 12（C.3），每個畫面最多用四種。 */
object Type {
    val title = TextStyle(fontSize = 24.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold)
    val section = TextStyle(fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold)
    val body = TextStyle(fontSize = 16.sp, lineHeight = 24.sp)
    val caption = TextStyle(fontSize = 14.sp, lineHeight = 21.sp)
    val note = TextStyle(fontSize = 12.sp, lineHeight = 18.sp)
}

val LocalTokens = staticCompositionLocalOf { LightTokens }

@Composable
fun OcTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalTokens provides if (isSystemInDarkTheme()) DarkTokens else LightTokens, content = content)
}
