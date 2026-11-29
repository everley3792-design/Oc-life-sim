# DATABASE SCHEMA

型別的唯一事實來源是 `src/engine/content/schema.ts`（內容）與 `src/engine/state.ts`（存檔）。本文件是導覽。

## ID 規則
`種類.名稱`，小寫、底線：`npc.orm`、`loc.tavern`、`item.bread`、`ev.dock_smuggler`、`q.bells`、`cr.mist_wolf`、`enc.hush_beast`、`shop.freya`、`job.dock_haul`、`obj.notice_board`、`lore.hush`。同種類內 ID 不可重複（載入時檢查）。旗標與計數器用寬鬆的鍵；`daily.` 開頭的計數器每天歸零。

## 內容檔案（`content/`）
| 檔案 | 型別 | 說明 |
|---|---|---|
| `manifest.json` | — | 內容版本 |
| `rules/skills.json` | SkillDef[] | 技能、類別、主屬性 |
| `rules/races.json` | RaceDef[] | 加值、需求速率、檢定修正、特性、外觀選項、亞種 |
| `rules/classes.json` | ClassDef[] | 生命／體力／魔力、起始技能與裝備、戰鬥技能 |
| `rules/backgrounds.json` | BackgroundDef[] | 金錢、物品、技能、旗標、初始關係 |
| `rules/traits.json` | TraitDef[] | 互斥（必須雙向）、修正 |
| `rules/calendar.json` | CalendarDef | 月份、星期、月相、日出日落、節日 |
| `world/regions.json` | RegionDef[] | 季節氣候權重 |
| `world/locations.json` | LocationDef[] | 描述（條件變體）、出口、物件與互動、設施、營業時間、採集、魚種、環境文字 |
| `world/lore.json` | LoreDef[] | 圖鑑知識 |
| `items/*.json` | ItemDef[] | 類別、價值（0＝不可買賣）、標籤、使用效果、裝備數值 |
| `npcs/*.json` | NpcDef | 一人一檔 |
| `npcs/npc_scenes.json` | NpcScene[] | NPC 之間的互動 |
| `events/*.json` | EventDef[] | 事件 |
| `economy/shops.json`、`jobs.json` | ShopDef[]、JobDef[] | |
| `bestiary/creatures.json`、`encounters.json` | | 生物（可無戰鬥數值）、遭遇 |
| `quests/*.json` | QuestDef[] | |

## 條件 DSL（`Condition`）
`all/any/not`、`flag`、`counter`、`item`、`equipped`、`money`、`hour`（可跨午夜）、`dayOfWeek`、`season`、`weather`、`location`、`race/class/background`、`trait`、`ability`、`skill`、`need`、`vital`、`npcHere`（同地點且可交談）、`npcAt`、`rel`、`npcMemory`、`quest`（狀態＋階段）、`eventSeen`、`discovered`、`adult`、`age`、`day`、`chance`、`status`、`party`（夥伴在隊中）、`partySize`。數值比較欄位：`gte/lte/gt/lt/eq`。

## 效果 DSL（`Effect`）
`money`、`item`、`flag`、`counter`、`need`、`stress`、`vital`、`rel`、`npcRel`、`npcMood`、`memory`、`quest`（start/stage/complete/fail）、`xp`、`time`、`move`、`combat`、`event`、`journal`、`discover`、`openShop`、`status`、`clearStatus`、`party`（join/leave）、`card`（章節卡片）、`npcOverride`、`lodging`。金錢與物品不會變成負數。

## 選項（`Choice`）
`when`（不成立就隱藏）、`require`＋`lockedHint`（顯示為停用）、`timeMinutes`、`check`＋`outcomes`（五級）或 `result`、`once`、`stay`。

## 文字（`Text`）
字串，或 `{ when?, text, weight? }[]`：有條件且成立的變體優先，避免與上次相同。模板：`{我}` `{我的}` `{名}` `{n:npc.x}` `{代:npc.x}` `{種族}` `{職業}` `{時段}` `{天氣}`。未知模板會被驗證器擋下。

## NPC 的 `look`、`companion`、`banter`
- `look`（必填）：立繪參數（膚色、髮色、髮型、眼色、耳型、鬍鬚、服裝、點綴色、特徵、身高比例）。
- `companion`（選填）：有它才能被 `party join`；戰鬥數值、支援技能、加入／離隊台詞。
- `banter[]`：同行時進入地點的隨口一句，可指定地點、條件與冷卻。

## 存檔（`GameState`，結構版本 2）
信封：`{ format: "elysium-save", schema, savedAt, summary, checksum(FNV-1a of state JSON), state }`。
`state` 主要欄位（v2 新增 `party`、`cards`、`chapter`）：`time`（遊戲分鐘）、`seed`/`rng`、`player`、`npcs`（位置、關係、記憶、每日互動、完成話題）、`flags`、`counters`、`weather`、`quests`、`events`（次數、最後時間、已用選項、文字變體紀錄）、`shops`（庫存、補貨日、議價）、`market`、`discoveries`、`gatherUses`、`jobLog`、`failedChecks`、`scene`、`eventQueue`、`combat`、`log`、`journal`、`stats`、`settings`。
儲存鍵：`elysium:{auto|slot1|slot2|slot3}` 與 `.bak`。

## 遷移
`src/engine/save/migrations.ts`：`MIGRATIONS[v] = (state_v) => state_{v+1}`。較新版本的存檔會被拒絕並顯示原因。
