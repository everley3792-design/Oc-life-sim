# CLAUDE.md — PROJECT ELYSIUM 開發守則

## 指令
- `npm test`：全部測試，提交前必跑。長跑測試約 30 秒。
- `npm run validate:content`：改任何 `content/` 檔案後必跑，必須 0 錯誤。
- `npm run typecheck`、`npm run lint`：必須乾淨。
- `npm run build`：產出 `dist/`；`npm run android:apk` 產出 APK（需 `android/local.properties` 的 `sdk.dir`）。

## 架構不可違反的規則
1. **UI 只能透過 `Game.act(Command)` 改變世界**，讀取用 `src/engine/view.ts`。不要在元件裡直接改 `GameState`（設定頁的敘事視角與成人分級是唯二例外，之後應改為指令）。
2. **內容只用 ID 引用**。新增種類或欄位：先改 `src/engine/content/schema.ts`，再改 `validator.ts`，再改 `docs/DATABASE_SCHEMA.md`。
3. **存檔欄位變動**：`SAVE_SCHEMA_VERSION` 加一＋`save/migrations.ts` 加遷移＋測試。不可讓舊存檔失效。
4. **時間只在 `advanceTime` 推進**；開選單、看資料、存檔不得花時間。
5. **亂數只用 `core/rng.ts`**（狀態在存檔裡）。天氣等「與玩家無關」的隨機用 `hashRand`。
6. **不做假功能**：沒有系統支撐的按鈕、文字、服務一律不放；未完成的寫進 `docs/KNOWN_ISSUES.md`。
7. **年齡閘門在核心**：`npc/relations.ts` 的 `canRomance`；任何內容都不能繞過。
8. **沒有文字輸入框**：這不是 AI 遊戲。所有互動都是情境給出的有限選項（選項帶技能標籤與成功率），玩家永遠不能輸入任意文字。
9. 敘事一次一段：UI 以「節拍」（`session.ts` 的 `compileBeats`）呈現日誌，擲骰是 `LogEntry.check` 結構，不要再從文字解析。

## 內容撰寫
- 繁體中文（台灣）。玩家主詞一律寫 `{我}`／`{我的}`，NPC 稱呼用 `{n:npc.id}`。規範見 `docs/CONTENT_GUIDELINES.md`。
- 每個任務至少一種非戰鬥解法；每個檢定的失敗都要有後果或替代路徑。

## 工作流程
檢視 → 計畫 → 小範圍實作 → 測試（含實際操作）→ 更新文件（CHANGELOG、ROADMAP、KNOWN_ISSUES）→ 回報。
