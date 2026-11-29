/**
 * 技能成長：實際使用才會成長；同一天重複練同一個技能，收益以 0.6 倍遞減，
 * 防止原地刷技能。等級上限 10。
 */
import type { Ctx } from '../core/context';
import { log } from '../core/log';
import { dayIndex } from '../world/time';

export const MAX_RANK = 10;
export const xpForNext = (rank: number) => 60 + rank * 50;

export function skillRank(ctx: Ctx, skill: string): number {
  return ctx.gs.player.skills[skill]?.rank ?? 0;
}

export function gainXp(ctx: Ctx, skill: string, base: number): number {
  const p = ctx.gs.player;
  const today = dayIndex(ctx.gs.time);
  const s = (p.skills[skill] ??= { rank: 0, xp: 0, usesToday: 0, day: today });
  if (s.day !== today) { s.day = today; s.usesToday = 0; }
  if (s.rank >= MAX_RANK) return 0;
  const gained = Math.max(1, Math.round(base * Math.pow(0.6, s.usesToday)));
  s.usesToday += 1;
  s.xp += gained;
  while (s.rank < MAX_RANK && s.xp >= xpForNext(s.rank)) {
    s.xp -= xpForNext(s.rank);
    s.rank += 1;
    const name = ctx.db.skills.get(skill)?.name ?? skill;
    log(ctx, 'system', `【${name}】提升到 ${s.rank} 級。`);
  }
  return gained;
}
