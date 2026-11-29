/**
 * NPC 記憶：分層保存。
 *  重要性 1：一週後淡忘   2：一個月   3：四個月   4–5：永久
 * 同一個標籤重複發生時更新時間並提高重要性，而不是無限新增。
 */
import type { Ctx } from '../core/context';
import { MEMORY_LIMIT_PER_NPC, type Memory } from '../state';
import { MIN_PER_DAY } from '../world/time';

const RETENTION_DAYS: Record<number, number> = { 1: 7, 2: 30, 3: 120 };

export function addMemory(ctx: Ctx, npc: string, tag: string, importance: number, valence: number, text?: string): void {
  const s = ctx.gs.npcs[npc];
  if (!s) return;
  const ex = s.memories.find((m) => m.tag === tag);
  if (ex) {
    ex.time = ctx.gs.time;
    ex.importance = Math.min(5, Math.max(ex.importance, importance) + (importance >= 3 ? 0 : 0));
    ex.valence = Math.round((ex.valence + valence) / 2);
    if (text) ex.text = text;
  } else {
    s.memories.push({ tag, time: ctx.gs.time, importance, valence, ...(text ? { text } : {}) });
  }
  if (s.memories.length > MEMORY_LIMIT_PER_NPC) {
    // 擠掉「最不重要、最舊」的一筆。
    const score = (m: Memory) => m.importance * 1000 + m.time / MIN_PER_DAY;
    s.memories.sort((a, b) => score(b) - score(a));
    s.memories.length = MEMORY_LIMIT_PER_NPC;
  }
}

export function decayMemories(ctx: Ctx): void {
  const now = ctx.gs.time;
  for (const s of Object.values(ctx.gs.npcs)) {
    s.memories = s.memories.filter((m) => {
      const keep = RETENTION_DAYS[m.importance];
      return keep === undefined || now - m.time < keep * MIN_PER_DAY;
    });
  }
}

/** NPC 對玩家的整體記憶傾向（-5–5），影響見面時的心情。 */
export function memoryValence(ctx: Ctx, npc: string): number {
  const s = ctx.gs.npcs[npc];
  if (!s || s.memories.length === 0) return 0;
  const w = s.memories.reduce((acc, m) => acc + m.importance, 0);
  return s.memories.reduce((acc, m) => acc + m.valence * m.importance, 0) / w;
}
