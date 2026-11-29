/**
 * 存檔：信封（格式、版本、摘要、校驗碼）＋ GameState。
 *  - 寫入：先把舊檔移到 .bak，再寫新檔（損壞時可以退回上一份）。
 *  - 讀取：校驗碼 → 遷移 → 基本結構檢查；失敗時嘗試備份。
 *  - 匯出／匯入：同一個信封的 JSON 字串。
 */
import type { ContentDB } from '../content/schema';
import { fnv1a } from '../core/util';
import { SAVE_SCHEMA_VERSION, type GameState } from '../state';
import { dateText, clockText } from '../world/time';
import { migrate } from './migrations';

export const SAVE_FORMAT = 'elysium-save';
export const SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SlotId = (typeof SLOTS)[number];

export interface SaveSummary { name: string; race: string; cls: string; location: string; date: string; savedAt: number; days: number }
export interface SaveEnvelope { format: typeof SAVE_FORMAT; schema: number; savedAt: number; summary: SaveSummary; checksum: string; state: GameState }

/** 平台儲存介面：瀏覽器／Android 用 IndexedDB，測試用記憶體。 */
export interface SaveStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryStorage implements SaveStorage {
  readonly map = new Map<string, string>();
  async get(k: string) { return this.map.get(k) ?? null; }
  async set(k: string, v: string) { this.map.set(k, v); }
  async remove(k: string) { this.map.delete(k); }
  async keys() { return [...this.map.keys()]; }
}

export function summarize(db: ContentDB, gs: GameState): SaveSummary {
  return {
    name: gs.player.name,
    race: db.races.get(gs.player.race)?.name ?? '',
    cls: db.classes.get(gs.player.cls)?.name ?? '',
    location: db.locations.get(gs.player.location)?.name ?? '',
    date: `${dateText(gs.time, db.calendar)} ${clockText(gs.time)}`,
    savedAt: Date.now(),
    days: gs.stats.daysLived,
  };
}

export function serialize(db: ContentDB, gs: GameState, now = Date.now()): string {
  const stateJson = JSON.stringify(gs);
  const env = { format: SAVE_FORMAT, schema: SAVE_SCHEMA_VERSION, savedAt: now, summary: { ...summarize(db, gs), savedAt: now }, checksum: fnv1a(stateJson) };
  // 手動組字串：確保校驗的就是寫進去的那段文字。
  return `${JSON.stringify(env).slice(0, -1)},"state":${stateJson}}`;
}

const REQUIRED: (keyof GameState)[] = ['schema', 'time', 'player', 'npcs', 'flags', 'quests', 'shops', 'events', 'log', 'weather'];

export function deserialize(db: ContentDB, text: string): GameState {
  let env: Record<string, unknown>;
  try { env = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error('存檔不是有效的 JSON。'); }
  if (env.format !== SAVE_FORMAT) throw new Error('這不是 ELYSIUM 的存檔。');
  const state = env.state as Record<string, unknown> | undefined;
  if (!state) throw new Error('存檔缺少遊戲狀態。');
  if (typeof env.checksum === 'string' && fnv1a(JSON.stringify(state)) !== env.checksum) throw new Error('存檔校驗失敗：檔案可能已損壞或被修改。');
  const migrated = migrate(state) as unknown as GameState;
  for (const k of REQUIRED) if (migrated[k] === undefined) throw new Error(`存檔缺少欄位：${String(k)}`);
  // 內容更新後，新增的 NPC／商店要補上初始狀態；被移除的內容保留原資料但不再使用。
  for (const id of db.npcs.keys()) if (!migrated.npcs[id]) throw new Error(`存檔缺少 NPC ${id} 的狀態（內容版本不相容）。`);
  if (!db.locations.has(migrated.player.location)) migrated.player.location = 'loc.tavern';
  migrated.contentVersion = db.version;
  return migrated;
}

export class SaveManager {
  constructor(private readonly storage: SaveStorage, private readonly db: ContentDB) {}

  private key(slot: SlotId) { return `elysium:${slot}`; }

  async save(slot: SlotId, gs: GameState): Promise<void> {
    const text = serialize(this.db, gs);
    const prev = await this.storage.get(this.key(slot));
    if (prev) await this.storage.set(`${this.key(slot)}.bak`, prev);
    await this.storage.set(this.key(slot), text);
  }

  /** 讀檔：主檔壞了就退回備份；兩者都壞才失敗。 */
  async load(slot: SlotId): Promise<{ state: GameState; fromBackup: boolean }> {
    const main = await this.storage.get(this.key(slot));
    let firstError: unknown = null;
    if (main) {
      try { return { state: deserialize(this.db, main), fromBackup: false }; } catch (e) { firstError = e; }
    }
    const bak = await this.storage.get(`${this.key(slot)}.bak`);
    if (bak) {
      try { return { state: deserialize(this.db, bak), fromBackup: true }; } catch { /* fallthrough */ }
    }
    throw firstError instanceof Error ? firstError : new Error('這個欄位沒有存檔。');
  }

  async list(): Promise<{ slot: SlotId; summary: SaveSummary | null; error?: string }[]> {
    const out = [];
    for (const slot of SLOTS) {
      const t = await this.storage.get(this.key(slot));
      if (!t) { out.push({ slot, summary: null }); continue; }
      try { out.push({ slot, summary: (JSON.parse(t) as SaveEnvelope).summary }); }
      catch { out.push({ slot, summary: null, error: '存檔損壞' }); }
    }
    return out;
  }

  async remove(slot: SlotId): Promise<void> {
    await this.storage.remove(this.key(slot));
    await this.storage.remove(`${this.key(slot)}.bak`);
  }

  async exportSlot(slot: SlotId): Promise<string | null> { return this.storage.get(this.key(slot)); }

  async importTo(slot: SlotId, text: string): Promise<GameState> {
    const state = deserialize(this.db, text); // 先驗證，壞檔不會覆蓋任何東西
    await this.save(slot, state);
    return state;
  }
}
