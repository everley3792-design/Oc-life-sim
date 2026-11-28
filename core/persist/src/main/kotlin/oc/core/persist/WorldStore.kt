package oc.core.persist

import kotlinx.serialization.json.Json
import oc.core.model.WorldState
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

object WorldJson {
    val json = Json { encodeDefaults = true; ignoreUnknownKeys = true; allowStructuredMapKeys = true }
    fun encode(world: WorldState): String = json.encodeToString(WorldState.serializer(), world)
    fun decode(text: String): WorldState = json.decodeFromString(WorldState.serializer(), text)
}

data class WorldSummary(val id: String, val name: String, val gameMs: Long, val residents: List<String>, val lastSavedRealEpochMs: Long)

/**
 * 世界存檔（D.10）。目前以 JSON 快照實作：先寫暫存檔再原子性搬移，
 * 寫入途中被中斷也不會損毀既有存檔；並輪替保留最近 3 份備份。
 * 介面不變，之後可換成每世界一個 SQLite。
 */
class WorldStore(private val root: File) {
    private fun dir(id: String) = File(root, "worlds/$id").also { require(SAFE_ID.matches(id)) { "不合法的世界 ID：$id" } }
    private fun main(id: String) = File(dir(id), "world.json")

    fun list(): List<WorldSummary> = File(root, "worlds").listFiles().orEmpty()
        .filter { it.isDirectory && SAFE_ID.matches(it.name) }
        .mapNotNull { d -> runCatching { load(d.name) }.getOrNull() }
        .map { w -> WorldSummary(w.meta.id, w.meta.name, w.gameMs, w.profiles.map { it.name }, w.lastSavedRealEpochMs) }
        .sortedByDescending { it.lastSavedRealEpochMs }

    fun exists(id: String) = main(id).isFile

    fun save(world: WorldState, nowEpochMs: Long) {
        world.lastSavedRealEpochMs = nowEpochMs
        val d = dir(world.meta.id).apply { mkdirs() }
        val target = main(world.meta.id)
        val tmp = File(d, "world.json.tmp")
        tmp.writeText(WorldJson.encode(world), Charsets.UTF_8)
        if (target.isFile) rotateBackups(d, target)
        try {
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } catch (e: IOException) {
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    }

    /** 讀取世界；主檔損壞時依序嘗試備份（損壞偵測與還原）。 */
    fun load(id: String): WorldState {
        val candidates = listOf(main(id)) + (1..BACKUPS).map { File(dir(id), "world.bak$it.json") }
        var lastError: Throwable? = null
        for (f in candidates) {
            if (!f.isFile) continue
            try {
                return WorldJson.decode(f.readText(Charsets.UTF_8))
            } catch (t: Throwable) {
                lastError = t
            }
        }
        throw IOException("無法讀取世界 $id", lastError)
    }

    fun delete(id: String) { dir(id).deleteRecursively() }

    private fun rotateBackups(d: File, current: File) {
        for (i in BACKUPS downTo 2) {
            val from = File(d, "world.bak${i - 1}.json")
            if (from.isFile) Files.copy(from.toPath(), File(d, "world.bak$i.json").toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
        Files.copy(current.toPath(), File(d, "world.bak1.json").toPath(), StandardCopyOption.REPLACE_EXISTING)
    }

    companion object {
        const val BACKUPS = 3
        val SAFE_ID = Regex("^[a-z0-9_-]{1,64}$")
    }
}
