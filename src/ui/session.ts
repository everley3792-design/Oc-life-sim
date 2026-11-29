/**
 * GameSession：UI 與引擎之間唯一的橋。持有 Game、通知 React 重繪、負責自動存檔。
 * React 透過 useSyncExternalStore 訂閱版本號；任何改變世界的動作都必須走 act()。
 */
import { useSyncExternalStore } from 'react';
import type { ContentDB } from '../engine/content/schema';
import { Game, type ActResult, type Command } from '../engine/game';
import { SaveManager, type SlotId } from '../engine/save/save';
import type { CheckLog, GameState, LogEntry } from '../engine/state';

/** 敘事節拍：玩家一次讀一段，像 DM 一句一句說。 */
export interface Beat {
  kind: 'text' | 'dialogue' | 'check' | 'combat';
  text: string;
  speaker?: string;
  check?: CheckLog;
  lines?: string[];
  /** 附在這一拍後面的系統提示（獲得物品、任務更新…）。 */
  notes: string[];
  world?: boolean;
}

export function compileBeats(entries: LogEntry[]): Beat[] {
  const beats: Beat[] = [];
  for (const e of entries) {
    const last = beats[beats.length - 1];
    switch (e.kind) {
      case 'narration': case 'world': beats.push({ kind: 'text', text: e.text, notes: [], world: e.kind === 'world' }); break;
      case 'dialogue': beats.push({ kind: 'dialogue', text: e.text, ...(e.speaker ? { speaker: e.speaker } : {}), notes: [] }); break;
      case 'check': beats.push({ kind: 'check', text: e.text, ...(e.check ? { check: e.check } : {}), notes: [] }); break;
      case 'combat':
        if (last?.kind === 'combat') last.lines!.push(e.text); else beats.push({ kind: 'combat', text: '', lines: [e.text], notes: [] });
        break;
      case 'system': case 'travel': {
        if (e.kind === 'travel') break;
        if (last) last.notes.push(e.text); else beats.push({ kind: 'text', text: e.text, notes: [] });
        break;
      }
      default: break;
    }
  }
  return beats;
}

export class GameSession {
  private listeners = new Set<() => void>();
  private version = 0;
  game: Game | null = null;
  private lastAutosaveLoc = '';
  private actionsSinceSave = 0;
  autosave = true;
  lastSaveError: string | null = null;
  beats: Beat[] = [];
  beatIdx = 0;

  constructor(readonly db: ContentDB, readonly saves: SaveManager) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getVersion = () => this.version;
  bump() { this.version++; for (const l of this.listeners) l(); }

  start(state: GameState, fresh: boolean) {
    this.game = new Game(this.db, state);
    if (fresh) this.game.begin();
    this.lastAutosaveLoc = state.player.location;
    this.beats = fresh ? compileBeats(state.log) : [];
    this.beatIdx = 0;
    this.bump();
    if (fresh) void this.save('auto');
  }

  /** 還有沒讀完的節拍：選項要等讀完才出現。 */
  get reading(): boolean { return this.beatIdx < this.beats.length - 1 || (this.beats.length > 0 && this.beats[this.beatIdx]?.kind === 'check' && !this.diceDone); }
  diceDone = false;
  nextBeat() { if (this.beatIdx < this.beats.length - 1) { this.beatIdx++; this.diceDone = false; } this.bump(); }
  skipBeats() { this.beatIdx = Math.max(0, this.beats.length - 1); this.diceDone = true; this.bump(); }

  close() { this.game = null; this.bump(); }

  act(cmd: Command): ActResult {
    if (!this.game) return { ok: false, error: '沒有進行中的遊戲。' };
    const before = this.game.gs.time;
    const seq = this.game.gs.logSeq;
    const r = this.game.act(cmd);
    const fresh = this.game.gs.log.filter((e) => e.id > seq);
    if (cmd.t !== 'dismissCard') { this.beats = compileBeats(fresh); this.beatIdx = 0; }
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
