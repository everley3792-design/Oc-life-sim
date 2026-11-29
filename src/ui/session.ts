/**
 * GameSession：UI 與引擎之間唯一的橋。持有 Game、通知 React 重繪、負責自動存檔。
 * React 透過 useSyncExternalStore 訂閱版本號；任何改變世界的動作都必須走 act()。
 */
import { useSyncExternalStore } from 'react';
import type { ContentDB } from '../engine/content/schema';
import { Game, type ActResult, type Command } from '../engine/game';
import { SaveManager, type SlotId } from '../engine/save/save';
import type { GameState } from '../engine/state';

export class GameSession {
  private listeners = new Set<() => void>();
  private version = 0;
  game: Game | null = null;
  private lastAutosaveLoc = '';
  private actionsSinceSave = 0;
  autosave = true;
  lastSaveError: string | null = null;

  constructor(readonly db: ContentDB, readonly saves: SaveManager) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getVersion = () => this.version;
  bump() { this.version++; for (const l of this.listeners) l(); }

  start(state: GameState, fresh: boolean) {
    this.game = new Game(this.db, state);
    if (fresh) this.game.begin();
    this.lastAutosaveLoc = state.player.location;
    this.bump();
    if (fresh) void this.save('auto');
  }

  close() { this.game = null; this.bump(); }

  act(cmd: Command): ActResult {
    if (!this.game) return { ok: false, error: '沒有進行中的遊戲。' };
    const before = this.game.gs.time;
    const r = this.game.act(cmd);
    this.actionsSinceSave++;
    this.bump();
    const gs = this.game.gs;
    // 自動存檔時機：換地點、睡覺（時間跳很多）、每 15 個行動；戰鬥與事件選擇中不存。
    const moved = gs.player.location !== this.lastAutosaveLoc;
    const slept = gs.time - before >= 300;
    if (this.autosave && !gs.combat && gs.scene?.kind !== 'event' && (moved || slept || this.actionsSinceSave >= 15)) {
      this.lastAutosaveLoc = gs.player.location;
      void this.save('auto');
    }
    return r;
  }

  async save(slot: SlotId): Promise<boolean> {
    if (!this.game) return false;
    try {
      await this.saves.save(slot, this.game.gs);
      this.actionsSinceSave = 0;
      this.lastSaveError = null;
      return true;
    } catch (e) {
      this.lastSaveError = e instanceof Error ? e.message : String(e);
      this.bump();
      return false;
    }
  }
}

export function useSession(s: GameSession): number {
  return useSyncExternalStore(s.subscribe, s.getVersion);
}
