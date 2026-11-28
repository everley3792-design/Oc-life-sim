package oc.lifesim

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner

class OcApp : Application() {
    lateinit var host: SimHost
        private set

    override fun onCreate() {
        super.onCreate()
        host = SimHost(this)
        // App 在前景時完整模擬；離開時停止並存檔，回來時離線補算（D.3）。
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) { host.onForeground() }
            override fun onStop(owner: LifecycleOwner) { host.onBackground() }
        })
    }
}
