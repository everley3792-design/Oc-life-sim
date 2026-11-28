package oc.lifesim

import android.content.Context
import android.graphics.Bitmap
import oc.core.model.CharacterProfile
import oc.core.persist.WorldJson
import oc.core.sim.DefaultCharacters
import java.io.File
import java.io.InputStream

/**
 * 角色庫（D.10 `files/library/`）：跨世界共用的角色範本。
 * 世界只會在玩家明確邀請時複製一份角色資料進去；外觀素材則由全部世界共用。
 */
class CharacterLibrary(context: Context) {
    private val assets = context.assets
    private val root = File(context.filesDir, "library/characters")

    data class Entry(val profile: CharacterProfile, val builtin: Boolean)

    fun list(): List<Entry> {
        val builtins = listOf(Entry(DefaultCharacters.cinnamonRoll(), true))
        val imported = root.listFiles().orEmpty().filter { it.isDirectory }.mapNotNull { dir ->
            runCatching { Entry(WorldJson.json.decodeFromString(CharacterProfile.serializer(), File(dir, "profile.json").readText()), false) }.getOrNull()
        }.sortedBy { it.profile.name }
        return builtins + imported
    }

    fun profile(id: String): CharacterProfile? = list().firstOrNull { it.profile.id.value == id }?.profile

    /** 儲存匯入的角色：外觀（圖片＋規格）與人格資料分開存放（§1.3）。 */
    fun saveImported(profile: CharacterProfile, image: Bitmap, appearanceJson: String) {
        val dir = File(root, profile.id.value).apply { mkdirs() }
        File(dir, "full.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
        File(dir, "appearance.json").writeText(appearanceJson)
        saveProfile(profile)
    }

    fun saveProfile(profile: CharacterProfile) {
        val dir = File(root, profile.id.value)
        if (!dir.isDirectory) return // 內建角色的範本不可覆寫
        val tmp = File(dir, "profile.json.tmp")
        tmp.writeText(WorldJson.json.encodeToString(CharacterProfile.serializer(), profile))
        tmp.renameTo(File(dir, "profile.json"))
    }

    fun delete(id: String) { File(root, id).takeIf { it.isDirectory }?.deleteRecursively() }

    /** 外觀素材的開啟方式：匯入的角色在檔案裡，內建角色在 assets 裡。 */
    fun open(path: String): InputStream {
        val f = File(root.parentFile, path)
        return if (f.isFile) f.inputStream() else assets.open(path)
    }
}
