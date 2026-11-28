package oc.lifesim

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import oc.lifesim.ui.HomeScreen
import oc.lifesim.ui.OcTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val host = (application as OcApp).host
        setContent { OcTheme { HomeScreen(host) } }
    }
}
