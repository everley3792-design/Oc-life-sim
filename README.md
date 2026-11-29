# PROJECT ELYSIUM

原創奇幻開放世界文字 RPG × 生活模擬。Android、繁體中文、完全離線。

> 舊專案「OC Life Sim」（Kotlin 桌寵）已由本專案取代，完整保留於 git 歷史 `cc4d28e`。

## 快速開始

需要 Node 22+。建置 Android 另需 JDK 17–21 與 Android SDK（platform 34、build-tools 34）。

```bash
npm install
npm run dev               # 瀏覽器開發（http://localhost:5173）
npm test                  # 全部測試（引擎、內容、通關、長跑）
npm run validate:content  # 內容跨檔案驗證與統計
npm run typecheck && npm run lint
npm run android:apk       # → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:aab       # → android/app/build/outputs/bundle/release/app-release.aab（未簽章）
```

`android/local.properties` 需指向 SDK：`sdk.dir=/path/to/android-sdk`（此檔不進版控）。

## 目前內容（垂直切片 v0.1.0：白蘆渡）

4 種族｜4 職業｜4 背景｜16 個性｜39 技能｜20 地點｜35 可互動物件｜12 名 NPC（各有行程、記憶、關係網、立繪）｜3 位可招募同伴（賽倫、卡爾、莉拉）｜58 事件｜12 任務（含一條巫師式調查委託）｜6 商店｜13 種生物｜65 種物品

## 文件

| 文件 | 內容 |
|---|---|
| [MASTER_PLAN](docs/MASTER_PLAN.md) | 願景、決策紀錄、目前階段 |
| [GAME_DESIGN](docs/GAME_DESIGN.md) | 已實作的規則與數值 |
| [WORLD_BIBLE](docs/WORLD_BIBLE.md) | 世界觀、歷史、地理、人物 |
| [SYSTEM_ARCHITECTURE](docs/SYSTEM_ARCHITECTURE.md) | 模組、資料流、模擬分層 |
| [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md) | 內容資料與存檔格式 |
| [CONTENT_GUIDELINES](docs/CONTENT_GUIDELINES.md) | 撰寫事件、NPC、任務的規範 |
| [ROADMAP](docs/ROADMAP.md) | R0–R7 進度 |
| [CHANGELOG](docs/CHANGELOG.md) | 版本紀錄 |
| [KNOWN_ISSUES](docs/KNOWN_ISSUES.md) | 已知問題與未完成功能 |
| [CLAUDE.md](CLAUDE.md) | 開發代理的工作守則 |
