/**
 * 關係：每位 NPC 對玩家有 9 軸有向關係（不對稱：NPC 怎麼看你 ≠ 你做了什麼）。
 * 正向成長會遞減：越接近上限越難再加；負向變化不遞減（信任碎掉比建立快）。
 */
import type { RelAxis } from '../content/schema';
import type { Ctx } from '../core/context';
import { clamp, round1 } from '../core/util';
import { AXIS_RANGE, type Axes } from '../state';

export function scaledDelta(current: number, delta: number, axis: RelAxis, sociability = 0.5): number {
  if (delta <= 0) return delta;
  const hi = AXIS_RANGE[axis][1];
  const room = Math.max(0, (hi - current) / (hi + 10));
  const social = axis === 'affinity' || axis === 'familiarity' ? 0.75 + sociability * 0.5 : 1;
  return delta * room * social;
}

export function canRomance(ctx: Ctx, npc: string): boolean {
  const def = ctx.db.npcs.get(npc);
  return !!def && def.romanceable && def.age >= 18 && ctx.gs.player.age >= 18;
}

export function adjustRel(ctx: Ctx, npc: string, axis: RelAxis, delta: number): number {
  const s = ctx.gs.npcs[npc];
  const def = ctx.db.npcs.get(npc);
  if (!s || !def) return 0;
  // 年齡閘門在核心層：任何內容都無法讓未成年角色或對未成年玩家產生戀愛數值。
  if (axis === 'romance' && delta > 0 && !canRomance(ctx, npc)) return 0;
  const before = s.rel[axis];
  const [lo, hi] = AXIS_RANGE[axis];
  s.rel[axis] = round1(clamp(before + scaledDelta(before, delta, axis, def.sociability), lo, hi));
  return s.rel[axis] - before;
}

export function adjustNpcRel(ctx: Ctx, a: string, b: string, axis: RelAxis, delta: number): void {
  const s = ctx.gs.npcs[a];
  if (!s) return;
  const cur = (s.npcRel[b] ??= {});
  const before = cur[axis] ?? 0;
  const [lo, hi] = AXIS_RANGE[axis];
  cur[axis] = round1(clamp(before + scaledDelta(before, delta, axis), lo, hi));
}

/** 綜合態度，用於 NPC 語氣與 UI 標籤。 */
export function attitude(rel: Axes): number {
  return rel.affinity * 0.5 + rel.trust * 0.3 + rel.respect * 0.2 - rel.hostility * 0.8;
}

export function relationLabel(ctx: Ctx, npc: string): string {
  const s = ctx.gs.npcs[npc];
  if (!s) return '';
  const r = s.rel;
  if (r.hostility > 50) return '敵視';
  if (r.romance > 60 && r.intimacy > 50) return '戀人';
  if (r.romance > 30) return '心動';
  if (r.familiarity < 5) return '陌生人';
  const a = attitude(r);
  if (a > 55 && r.intimacy > 40) return '摯友';
  if (a > 35) return '朋友';
  if (a > 12) return '熟人';
  if (a < -25) return '厭惡';
  if (a < -8) return '冷淡';
  return '點頭之交';
}
