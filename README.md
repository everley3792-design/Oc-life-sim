# OC Life Sim

純 2D 的 OC 自主生活模擬 × Android 桌寵。

- 規劃文件：[`docs/plan/`](docs/plan/README.md)
- 開發紀錄：[`docs/dev/progress.md`](docs/dev/progress.md)

## 建置

需要 JDK 17 以上與 Android SDK（platform 36）。

```bash
./gradlew test            # 全部測試（核心模擬為純 JVM，可無頭執行）
./gradlew :app:assembleDebug
# APK：app/build/outputs/apk/debug/app-debug.apk
```

## 模組

| 模組 | 內容 |
|---|---|
| `core:model` | 資料模型（無 Android 依賴） |
| `core:content` | 內容包定義、驗證、內建內容（`resources/content/core.json`） |
| `core:text` | 觀察日誌敘事 |
| `core:sim` | 模擬：需求、心情、效用 AI、互動執行器、天氣、撫摸、離線補算 |
| `core:persist` | 世界存檔 |
| `engine:render2d` | 2D 場景渲染、自動偶動畫 |
| `app` | Android App |
