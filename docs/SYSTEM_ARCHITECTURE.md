# SYSTEM ARCHITECTURE

```
content/*.json ──(zod: schema.ts)──► ContentDB ──(validator.ts 跨檔驗證)
                                        │
UI (React) ── Command ──► Game.act() ───┤──► GameState（唯一、可序列化）──► SaveManager ──► IndexedDB
     ▲                       │          │
     └──── view.ts（唯讀衍生資料）◄──────┘
```

## 目錄
| 路徑 | 責任 |
|---|---|
| `src/engine/content/` | `schema.ts`（所有內容型別）、`loader.ts`（JSON → ContentDB＋索引）、`validator.ts`（跨檔案一致性）、`bundle.ts`（Vite 打包內容） |
| `src/engine/state.ts` | `GameState` 與存檔結構版本 |
| `src/engine/game.ts` | 指令分派與 `flush()` 協調（時間→移動→戰鬥→開店→後續事件→任務） |
| `src/engine/core/` | 決定性亂數、日誌、工具 |
| `src/engine/rules/` | 條件 DSL、效果 DSL、D20、技能、狀態、物品、角色創建 |
| `src/engine/world/` | 時間、天氣、世界推進 `advanceTime`、生活活動、採集、釣魚、移動與路徑 |
| `src/engine/npc/` | 行程與分層模擬、關係、記憶、對話 |
| `src/engine/events/` | 事件挑選與選項解析（事件、物件、對話分支共用） |
| `src/engine/economy/` | 商店、動態價格、打工 |
| `src/engine/combat/` | 回合制戰鬥 |
| `src/engine/quests/` | 任務階段機 |
| `src/engine/save/` | 序列化、校驗、備份、遷移 |
| `src/engine/view.ts` | 給 UI 的衍生資料（行動清單、商店、戰鬥、人物） |
| `src/platform/` | 儲存（IndexedDB／localStorage／記憶體）、偏好、檔案下載 |
| `src/ui/` | React：`session.ts`（訂閱、自動存檔、日誌→節拍）、screens、panels、components |
| `src/ui/art/` | 程式繪製的向量美術：`SceneArt`（17 種場景、天空／天氣／季節）、`Portrait`（立繪與表情）、`palette`（色票與玩家立繪） |
| `tools/` | 內容驗證 CLI |
| `tests/engine/` | 單元、整合、通關、長跑測試 |
| `android/` | Capacitor 6 Android 專案 |

## 依賴方向
`ui → engine/view, engine/game`；`game → 各系統`；系統之間只透過 `Ctx`（狀態＋內容）與 `EffectOutput` 溝通。效果執行器不直接呼叫移動、戰鬥或事件：它把要求放進 `EffectOutput`，由 `Game.flush()` 依序處理，避免遞迴與循環呼叫。`flush` 有 25 次迴圈上限，任務自動推進每個任務每次最多 5 步，事件自動連鎖由驗證器禁止成環。

## 模擬分層
| 層 | 對象 | 頻率 | 內容 |
|---|---|---|---|
| Active | 與玩家同地點 | 每小時＋每次行動後 | 心情、NPC 場景文字、對話可用性 |
| Regional | 同區域 | 每小時 | 行程解析、NPC 之間互動（影響彼此關係） |
| Background | 其他區域 | 每日結算 | 記憶淡化、每日重設（目前只有一個區域，此層尚無對象） |

行程解析是純函式（時間＋星期＋天氣＋條件 → 地點），所以睡 8 小時不需要逐分鐘模擬。

## 時間推進
`advanceTime(minutes, mode)`：切成「到下一個整點」的小段 → 需求衰減 → 整點：天氣、NPC 每小時模擬、狀態到期 → 跨日：每日結算（NPC 重設、記憶淡化、補貨、市場恢復、生日、住宿到期、`daily.*` 計數器歸零）→ 最後重新放置 NPC。

## 效能
- 每次行動只處理 12 名 NPC 與受影響的事件索引（事件依「觸發:地點」預先分組）。
- 日誌上限 400 筆、日記 300 筆、NPC 記憶 24 筆，存檔大小有測試上限。
- 長跑測試：14 個遊戲日 × 3 種子，每一步檢查不變量。
