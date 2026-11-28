# D. 全新遊戲系統架構與模組關係

技術選型的比較與理由見 [F](F-android.md)。本文件描述選定方案：**Kotlin 全端＋純 Kotlin/JVM 模擬核心＋自研 2D 渲染層＋Jetpack Compose 介面**。

## D.1 分層總覽

```mermaid
flowchart TB
  subgraph Android["Android 整合層"]
    ACT[GameActivity<br/>Compose UI]
    OVL[PetOverlayService<br/>前景服務＋懸浮窗]
    WID[App Widget / 動態桌布]
    NTF[通知與提醒]
  end
  subgraph Host["SimHost（app 行程內唯一實例）"]
    CMD[指令佇列]
    SNAP[唯讀快照 StateFlow]
  end
  subgraph Core["純 Kotlin 核心（無 Android 依賴，可 JVM 測試）"]
    SIM[Simulation<br/>AI・社交・事件・劇情導演]
    MODEL[Game Core 模型<br/>世界・角色・需求・關係・記憶]
    CONTENT[Content<br/>Schema・載入・事件 DSL 直譯器]
    TEXT[Text<br/>文案文法・說話風格・觀察日誌]
    PERSIST[Persistence 介面]
  end
  subgraph Engine["2D 引擎層（Android）"]
    R2D[Render2D<br/>Canvas/RenderNode 渲染器]
    ANIM[動畫執行期＋Adapter<br/>PNG序列/Sheet/GIF/WebP/Spine]
    ASSET[資產管理<br/>圖集・快取・解碼]
  end
  DB[(每世界一個 SQLite<br/>WAL)]
  WS[Workshop 工坊]

  ACT -- 指令 --> CMD
  OVL -- 指令 --> CMD
  CMD --> SIM
  SIM --> MODEL
  SIM --> CONTENT
  SIM --> TEXT
  MODEL --> SNAP
  SNAP --> ACT
  SNAP --> OVL
  SNAP --> WID
  SIM --> NTF
  MODEL --> PERSIST --> DB
  ACT --> R2D
  OVL --> R2D
  R2D --> ANIM --> ASSET
  WS --> CONTENT
  WS --> ASSET
```

**關鍵原則：遊戲畫面與桌寵是同一個模擬的兩個視窗。** 模擬狀態只有一份，存在 SimHost；Activity 與懸浮窗服務都只讀快照、只送指令。這從架構上消滅規格 §26.3 擔心的「兩個模式各存一份互相矛盾的狀態」。

## D.2 Gradle 模組

| 模組 | 類型 | 內容 | 依賴 |
|---|---|---|---|
| `:core:model` | Kotlin/JVM | 資料類別、ID、數值型別、世界狀態容器 | 無 |
| `:core:content` | Kotlin/JVM | JSON/YAML Schema、內容包載入、驗證、事件 DSL 直譯器 | model |
| `:core:text` | Kotlin/JVM | 文案文法引擎、說話風格轉換、觀察日誌敘事器 | model, content |
| `:core:sim` | Kotlin/JVM | 時間、需求、AI、社交、事件、劇情導演、離線補算 | model, content, text |
| `:core:persist` | Kotlin/JVM | SQLDelight Schema、存檔、遷移、匯入匯出 | model |
| `:engine:render2d` | Android lib | 場景圖、相機、深度排序、光影、粒子 | — |
| `:engine:anim` | Android lib | 內部動畫描述格式、狀態機、各格式 Adapter、自動偶動畫 | render2d |
| `:app` | Android app | Compose UI、SimHost、導覽 | 全部 |
| `:feature:workshop` | Android lib | 繪圖、動畫編輯、物品／事件編輯器 | content, anim |
| `:android:pet` | Android lib | 懸浮窗服務、桌寵物理、權限流程 | render2d, anim |
| `:android:widget` | Android lib | Glance 小工具、動態桌布 | render2d |
| `:tools:contentlint` | JVM CLI | 內容包靜態檢查、重複度檢查、覆蓋率報告 | content |

`:core:*` 禁止引用 `android.*`，以 Gradle 規則強制。這讓 90% 的遊戲邏輯可以在雲端以 JVM 無頭測試、跑長時間壓力模擬。

## D.3 模擬迴圈與時間

| 項目 | 規格 |
|---|---|
| 模擬執行緒 | 單一專用執行緒（單執行緒協程 dispatcher），所有狀態寫入只在這裡發生 |
| 模擬步長 | 固定步長 1 遊戲分鐘；需求、心情、關係衰減以遊戲分鐘計 |
| 時間流速 | 現實同步（1:1）、悠閒（1 遊戲分 = 2 秒）、標準（1 遊戲分 = 1 秒）、快轉 ×3、×10、暫停 |
| 渲染 | 60fps，對角色位置做步間插值；模擬與渲染完全解耦 |
| 決策頻率 | 角色只在「閒置」「行為完成」「被中斷」「每 15 遊戲分鐘一次的重新評估」時做決策，不是每幀 |
| 亂數 | 每世界一個種子，每個子系統獨立分流（AI／天氣／事件），確保可重現與可測試 |
| LOD | 鏡頭內地點：完整模擬；同世界其他地點：粗粒度（以 15 分鐘活動區塊推進）；App 不在前景：停止，回來時離線補算 |

### 離線補算

回到遊戲時，以「小時」為單位做確定性粗模擬：需求以解析式推進、作息依排程、社交與事件以機率抽樣並套用同一套條件規則。上限 7 遊戲日（可設定），只把重要度 ≥ 3 的結果寫成記憶，並產生「你不在的時候」摘要卡。桌寵運行中則不需補算，因為 SimHost 一直在跑（低頻模式）。

## D.4 AI 行為架構

規格要求 Utility AI、Behavior Tree、State Machine、GOAP、Scheduler 並存且不重複控制角色。做法是**每層只負責一件事，資料單向往下流**：

```mermaid
flowchart TB
  DIR[L5 劇情導演 Story Director<br/>世界層：事件節奏與張力] -->|注入事件機會| PLAN
  GOAL[L4 目標配方 Goal Recipes<br/>願望拆解成子目標] -->|加權偏好| UTIL
  PLAN[L3 日程規劃 Scheduler<br/>作息・工作・約定・傳統] -->|時間區塊與硬約束| UTIL
  UTIL[L2 效用選擇 Utility Selector<br/>選出「現在最想做什麼」] -->|一個互動| RUN
  RUN[L1 互動執行器 Interaction Runner<br/>行為樹式步驟：預約→走過去→進入→循環→離開→釋放] -->|姿勢意圖| FSM
  FSM[L0 動畫狀態機<br/>只負責畫面，不做決策]
```

### L2 效用選擇：每個候選互動的分數

```
score = Σ_need( urgency(need) × advertisedGain(need) )      ← 需求驅動
      × traitMod × moodMod × relationshipMod(對象)           ← 人格、心情、關係
      × scheduleFit × goalBonus                              ← 日程與願望
      × noveltyPenalty(最近做過) × distanceCost              ← 防重複、距離
```

- 候選來源：家具與物件「廣告」自己提供的互動（Smart Object），角色只查附近 N 個廣告，成本與家具總數無關。
- 選擇方式：取前 K 名，以人格中的「衝動程度」決定 softmax 溫度。衝動角色常做次佳選擇，守序角色幾乎總是選最高分。**行為差異來自人格，不是骰子。**
- 「為什麼？」決策透視直接讀取這份分數拆解。

### L1 互動執行器：防卡死協議

觀察屋更新日誌裡「睡到別人床上」「連續幾天不睡」「被叫走後沒回來」正是這層沒設計好的症狀。我們的規則：

1. **預約**：開始前預約家具使用位（slot）。預約失敗即放棄，不排隊卡住。
2. **所有權**：家具與床位有 `owner` 與 `allowedUsers`；夜間睡眠只會選自己的床，除非事件明確授權。
3. **每一步都有離開路徑**：任何步驟被中斷，都會先執行該互動的 `exit` 動畫再釋放；沒有 `exit` 的步驟由執行器補上通用離場。
4. **可恢復**：被高優先級打斷的互動進入「待續」堆疊，處理完後若條件仍成立就回去接著做。
5. **看門狗**：同一步驟超過預期時長 3 倍、路徑失敗 3 次、動畫狀態與互動狀態不一致 → 強制安全重置並記錄診斷。
6. **需求下限**：睡眠、飢餓低於臨界值時進入「危急」頻帶，只有危急與玩家直接指令可以壓過。

### 行為優先頻帶（對應規格 §6.2）

| 頻帶 | 內容 | 可被誰打斷 |
|---|---|---|
| P0 危急 | 極度睏倦、極度飢餓、受驚 | 無（玩家指令除外） |
| P1 強烈需求 | 需求 < 20% | P0 |
| P2 承諾 | 約定、工作、已接受的邀請 | P0–P1 |
| P3 社交邀請 | 他人發起的互動 | P0–P2，且由受邀者人格決定是否接受 |
| P4 任務／目標 | 願望配方步驟 | P0–P3 |
| P5 習慣 | 固定儀式、作息習慣 | P0–P4 |
| P6 娛樂 | 一般效用選擇結果 | 全部 |
| P7 小動作 | 待機中的微動作，可與移動並行 | 全部 |

被邀請時的回應（立即答應／等一下／拒絕／改約／因心情拒絕）由 `acceptance(邀請者關係, 受邀者人格, 目前互動頻帶與進度, 心情)` 決定，且每種結果都有對應台詞與後續（改約會寫入日程）。

### L4 目標配方取代完整 GOAP（取捨紀錄）

完整 GOAP 在每次規劃時做 A* 搜尋，8 名以上角色在中低階手機上成本難以預測，而且生成的計畫難以被內容作者控制。改用 **HTN 式目標配方**：作者為每個願望寫出可分歧的子目標樹（「學會做蛋糕」→ 取得食譜 → 練習烘焙 ×3 → 做給朋友吃），執行時只在當前節點附近展開，成本固定，敘事可控。若日後確定需要 GOAP，可作為某些配方節點的求解器插入，不影響其他層。

### 社交引擎

- 社交互動也是互動，只是需要 2 名以上參與者，雙方各自算接受度。
- 結果分四級：融洽／普通／尷尬／被拒，每級都有不同的關係變化、台詞與記憶。
- 化學反應：每對角色有一組由雙方特質組合推導的「相性修正」（例：兩個害羞 → 互動前猶豫機率高、但成功時親密度加成大），可被玩家在關係設定中鎖定或覆寫。

### 認知與傳聞

每個角色有自己的 `KnowledgeBase`：`fact(主體, 內容, 來源類型, 可信度, 取得時間)`。來源只能是「親眼見聞（同一房間）」「當事人告知」「轉述（可信度遞減）」「社群貼文」「猜測」。對話與事件只能引用角色**知道**的事實。這同時支撐傳聞、秘密、誤會、小鎮新聞（新聞只從已發生的事件生成）。

### L5 劇情導演

- 維護世界「張力值」與「今日事件預算」，依世界設定的事件頻率調整。
- 平淡太久 → 提高小事件機率；剛發生大事件 → 進入冷卻，讓角色消化（產生後續對話、回憶）。
- 負責推進長期故事線（友情、夢想、感情）的節點，但只提供「機會」，實際是否發生仍由角色的人格與關係決定。

## D.5 需求、情緒與心情小卡的計算

- 需求：`value ∈ [0,100]`，衰減率 = 基礎率 × 種族／特質修正 × 活動修正；「緊迫度」用 S 形曲線，讓 60% 與 30% 的差別遠小於 30% 與 10%。
- 情緒：12 個情緒通道（開心、平靜、興奮、害羞、驕傲、無聊、煩躁、難過、焦慮、生氣、孤單、感動），每張心情小卡向數個通道貢獻強度；**主情緒**取最高者，其他高於門檻者為「副情緒」並可影響動作疊加（開心地小跳步＋睏倦地打哈欠）。
- 心情小卡：資料驅動，每張含 ID、觸發、持續、疊加規則（取代／延長／累加至上限）、對動作／台詞／社交的修正。

## D.6 資料模型

### ID 規則

- **內容資料**（定義，隨內容包發佈）：`命名空間:類型/名稱`，例 `core:furniture/bookshelf_oak`、`mypack:event/rainy_tea`。
- **實例資料**（世界中實際存在的東西）：ULID，例 `char_01JF…`。
- 實例永遠以 ID 引用內容；內容包移除時，實例保留並標記為「缺少素材」，改以替代圖示顯示，不崩潰、不刪資料。

### 主要實體（節錄關鍵欄位）

| 實體 | 關鍵欄位 |
|---|---|
| World | id, name, lore, styleTags[], timeScale, seasonRule, weatherRule, economyRule, autonomyLevel, eventFrequency, residentCap, contentBoundaries, seed, schemaVersion |
| Character（人格資料，與外觀分離） | id, names, pronouns, ageStage, species[], identity[], jobId, backstory, personality(24 維), traits[], habits[], likes/dislikes, tastes, speechStyle, chronotype, homeId, bedId, appearanceRef |
| Appearance（外觀素材，可替換） | id, level(L0–L3), anchors, animSet, expressionSet, outfits[], voiceSet |
| NeedState / MoodState | 每需求數值與衰減修正；活躍心情小卡與剩餘時間 |
| Relationship（有向，A→B 與 B→A 各一筆） | 14 軸數值、type、customLabels[], locked, romanceAllowed（受年齡閘門強制）, history[] |
| Memory | id, sourceEventId, time, participants[], locationId, emotionTags, importance(1–5), itemRefs, decay, shared(bool) |
| Fact（認知） | holder, subject, content, sourceType, confidence, acquiredAt |
| Secret | id, owners[], kind, content, knownBy[], revealRisk |
| Habit / Tradition | trigger, action, strength, formedFrom, lastFulfilled |
| Schedule | 時間區塊、承諾、約定 |
| Job / Skill | 等級、經驗、職涯階段、工作事件池 |
| Item / Furniture（定義） | id, assets, category, size, placement, useSlots[], advertisements[], effects, durability, price, rarity |
| ItemInstance | id, defId, ownerId, sentimentalValue, giftedBy, location/container |
| Interaction / Event / Story（定義） | 見 D.7 |
| ActionLog | 每個互動的開始、結束、結果；觀察日誌與回放的唯一來源 |
| Photo | 事件快照資料（不存整張截圖，存可重繪的場景描述＋縮圖） |

## D.7 互動與事件 DSL

內容作者（包括玩家）寫的是**資料**，由受限直譯器執行，永遠不執行任意程式碼。

```yaml
id: core:event/share_umbrella
schema: 1
category: duo
participants:
  a: { select: { atLocation: outdoor, hasItem: core:item/umbrella } }
  b: { select: { atLocation: outdoor, hasItem: { not: core:item/umbrella } } }
conditions:
  all:
    - weather: [rain, heavy_rain]
    - relation: { from: a, to: b, affinity: { gte: 30 } }
    - not: { ageGate: romance }        # 只是示範：本事件不含戀愛元素則不需閘門
chance: 0.35
cooldown: { pair: 3d, world: 6h }
steps:
  - anim: { a: offer_item, b: surprise }
  - say: { who: a, line: text:offer_umbrella }        # 指向文案文法節點
  - branch:
      - when: { trait: { who: b, has: core:trait/shy } }
        then:
          - anim: { b: shy }
          - say: { who: b, line: text:shy_accept }
      - else:
          - say: { who: b, line: text:accept_casual }
  - walkTogether: { a, b, durationMin: 10 }
effects:
  - relation: { pair: [a, b], affinity: +4, intimacy: +3 }
  - mood: { who: [a, b], add: core:moodlet/shared_umbrella }
  - memory: { shared: [a, b], importance: 3, tags: [rain, kindness] }
followUps:
  - { event: core:event/umbrella_return, after: 1d, chance: 0.6 }
```

沙盒限制：每事件最多 64 步、連鎖深度 ≤ 6、單一遊戲小時同一連鎖最多觸發 3 次、`effects` 只能使用白名單動詞、數值變化有每事件上限。直譯器另有逐步預覽與「乾跑」模式供工坊測試。

## D.8 文案生成

- **文法引擎**：節點＋槽位＋條件式選項（依人格、關係、心情、時間、地點、近期記憶），近似 Tracery 但帶條件與權重。
- **說話風格轉換**：同一個語意節點經過角色的 `speechStyle`（禮貌度、直接度、語速、幽默、口頭禪及出現率上限、對特定角色的稱呼）產生最終文字。
- **防重複**：每角色記住最近 50 條使用過的節點，冷卻期間降權。
- **觀察日誌**：只從 `ActionLog`＋`Memory` 敘事化，**不得生成沒發生的行為**；每句日誌都能回溯到一筆動作紀錄。
- **可選擴充**：未來可接裝置端模型潤飾文字，但規則式必須獨立成立，且預設關閉。

## D.9 動畫架構

- 內部統一格式 `AnimDescriptor`：`clips{ name → frames | mesh-keys | spine-ref }`、`fps`、`loop/enter/exit` 分段、事件標記（腳步、拿起物品）、錨點、層級。
- 疊加層：`body → breath → blink → face → hands → tail/ears → emotion fx → held item → fx`，每層獨立時間軸。睡眠狀態關閉 blink 層、保留 breath 層。
- 狀態機：每個互動要求一個「姿勢意圖」（坐、讀、吃…）；狀態機負責找可用片段，找不到就退化到 L0 自動偶動畫的同類姿勢，保證任何 OC 都有反應。
- Adapter：PNG／PNG 序列／Sprite Sheet 直接讀；GIF 與動畫 WebP 在**匯入時**轉為內部幀格式（執行時不解碼 GIF）；Spine 透過官方 Android 執行期；Live2D 延後（理由見 F）。

## D.10 存檔架構

```
files/worlds/<worldId>/
  world.db          ← SQLite（WAL），世界所有實例資料
  assets/           ← 該世界專屬素材（玩家匯入的 OC 等）
  thumbs/
  backups/<時間>.zip
files/library/      ← 跨世界共用的角色模板與內容包（玩家明確複製才進入世界）
```

- 自動存檔：髒資料每 60 秒以單一交易寫入；重要事件（告白、結婚、角色離開）前後強制寫入。
- 備份：`VACUUM INTO` 產生一致快照再壓縮；保留最近 5 份＋每週 1 份。
- 匯出格式：ZIP＝`manifest.json`（schema 版本、依賴內容包、校驗碼）＋`world.json`＋素材。
- 遷移：每次 schema 變更附遷移腳本與自動化測試；遷移前先備份。
- 完整性：開啟世界時做 `PRAGMA integrity_check`（背景）與 manifest 校驗；損壞時提供從最近備份還原。

## D.11 匯入管線

`選擇 ZIP/檔案 → 解壓到暫存區（路徑正規化，拒絕 ../ 與絕對路徑）→ 大小與數量限制 → Schema 驗證 → ID 衝突檢查（提供改名／覆蓋／略過）→ 素材解碼測試 → 預覽 → 確認 → 以交易寫入 → 成功才搬移素材；任一步失敗整批回滾`。原有世界在確認前完全不被觸碰。
