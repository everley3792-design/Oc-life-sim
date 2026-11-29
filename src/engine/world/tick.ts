/**
 * advanceTime：世界推進的唯一入口。逐分鐘累積、逐整點觸發模擬、逐日結算。
 * 保證：時間只會增加；長時間跳躍（睡覺）也逐小時處理，NPC、天氣、需求不會跳格。
 */
import type { NeedId } from '../content/schema';
import { NEEDS } from '../content/schema';
import type { Ctx } from '../core/context';
import { log } from '../core/log';
import { clamp, round1 } from '../core/util';
import { decayMemories } from '../npc/memory';
import { npcDailyReset, placeNpcs, simulateNpcHour } from '../npc/schedule';
import { restockShops, recoverMarket } from '../economy/shop';
import type { EffectOutput } from '../rules/effects';
import { expireStatuses, STATUS_DEFS } from '../rules/statuses';
import { dayIndex, MIN_PER_DAY } from './time';
import { updateWeather, WEATHER_LABEL } from './weather';
import { regionOf } from '../npc/schedule';
import { render } from '../narrative/text';

/** 清醒時每小時下降量（100 = 完全滿足）。 */
export const NEED_DECAY: Record<NeedId, number> = {
  hunger: 4.2, thirst: 6, energy: 4.4, hygiene: 2.2, bladder: 7.5, social: 2, fun: 2.6, comfort: 3,
};

export type TickMode = 'awake' | 'sleep' | 'work' | 'rest';

export function needRate(ctx: Ctx, need: NeedId): number {
  const p = ctx.gs.player;
  let r = ctx.db.races.get(p.race)?.needRates[need] ?? 1;
  for (const t of p.traits) r *= ctx.db.traits.get(t)?.needRates[need] ?? 1;
  return r;
}

function tickNeeds(ctx: Ctx, minutes: number, mode: TickMode): void {
  const p = ctx.gs.player;
  const h = minutes / 60;
  for (const n of NEEDS) {
    let rate = NEED_DECAY[n] * needRate(ctx, n);
    if (mode === 'sleep') {
      if (n === 'energy') rate = -12.5 * (1 / needRate(ctx, 'energy'));
      else if (n === 'comfort') rate = -6;
      else if (n === 'social' || n === 'fun') rate = 0;
      else rate *= 0.45;
    } else if (mode === 'rest') {
      if (n === 'comfort') rate = -20;
      if (n === 'energy') rate = -3;
    } else if (mode === 'work') {
      if (n === 'energy' || n === 'hunger' || n === 'thirst') rate *= 1.4;
      if (n === 'fun') rate *= 1.3;
    }
    p.needs[n] = round1(clamp(p.needs[n] - rate * h, 0, 100));
  }
  // 壓力：危急需求會累積壓力；需求都不錯時慢慢放鬆。
  const critical = NEEDS.filter((n) => p.needs[n] < 15).length;
  const good = p.needs.fun > 50 && p.needs.social > 40 && p.needs.comfort > 40;
  p.stress = round1(clamp(p.stress + (critical * 1.2 - (good ? 0.8 : 0.2) - (mode === 'sleep' ? 1 : 0)) * h, 0, 100));
  // 生命與體力
  if (p.needs.hunger <= 0) p.hp = Math.max(1, p.hp - Math.round(1 * h));
  if (p.needs.thirst <= 0) p.hp = Math.max(1, p.hp - Math.round(2 * h));
  if (p.needs.hunger > 15 && p.needs.thirst > 15) {
    const regen = mode === 'sleep' ? 2 : 1;
    p.stamina = clamp(p.stamina + 6 * regen * h, 0, p.maxStamina);
    p.mana = clamp(p.mana + 4 * regen * h, 0, p.maxMana);
    if (mode === 'sleep') p.hp = clamp(p.hp + 1.5 * h, 0, p.maxHp);
  }
  p.stamina = Math.round(p.stamina);
  p.mana = Math.round(p.mana);
  p.hp = Math.round(p.hp);
}

function dailyRollover(ctx: Ctx): void {
  const { gs } = ctx;
  gs.stats.daysLived += 1;
  // 以 daily. 開頭的計數器每天歸零（內容用它做「每天一次」的限制）。
  for (const k of Object.keys(gs.counters)) if (k.startsWith('daily.')) delete gs.counters[k];
  npcDailyReset(gs);
  decayMemories(ctx);
  restockShops(ctx);
  recoverMarket(ctx);
  // 生日：年齡隨生日增加。
  const p = gs.player;
  const di = dayIndex(gs.time);
  const cal = ctx.db.calendar;
  const doy = di % (cal.daysPerMonth * 12);
  if (doy === (p.birthday.month - 1) * cal.daysPerMonth + (p.birthday.day - 1) && di > 0) {
    p.age += 1;
    log(ctx, 'world', render(ctx, `今天是{我的}生日。{我}${p.age} 歲了。`));
  }
  if (p.lodging && p.lodging.paidUntil < gs.time) {
    log(ctx, 'system', '住宿已到期。若要繼續住，記得向旅店續租。');
    p.lodging = null;
  }
}

export interface TickReport { passedOut: boolean; accident: boolean }

export function advanceTime(ctx: Ctx, minutes: number, out: EffectOutput, mode: TickMode = 'awake'): TickReport {
  const { gs } = ctx;
  const report: TickReport = { passedOut: false, accident: false };
  if (!Number.isFinite(minutes) || minutes <= 0) return report;
  let left = Math.round(minutes);
  while (left > 0) {
    const toHour = 60 - (gs.time % 60);
    const step = Math.min(left, toHour);
    const dayBefore = dayIndex(gs.time);
    gs.time += step;
    left -= step;
    tickNeeds(ctx, step, mode);
    if (gs.time % 60 === 0) {
      const changed = updateWeather(gs, ctx.db, regionOf(ctx.db, gs.player.location) || 'region.reedvale');
      if (changed && mode !== 'sleep' && gs.time % MIN_PER_DAY !== 0) log(ctx, 'world', `天氣轉為${WEATHER_LABEL[changed]}。`);
      simulateNpcHour(ctx, out);
      for (const id of expireStatuses(ctx)) {
        const def = STATUS_DEFS[id];
        if (def && mode !== 'sleep') log(ctx, 'system', `「${def.label}」的效果消退了。`);
      }
    }
    if (dayIndex(gs.time) !== dayBefore) dailyRollover(ctx);
    const p = gs.player;
    if (p.needs.bladder <= 0 && mode !== 'sleep') { report.accident = true; p.needs.bladder = 100; }
    if (p.needs.energy <= 0 && mode !== 'sleep') { report.passedOut = true; break; }
  }
  // 行程可能在非整點切換（例如 18:30），每次推進結束都重新放置一次（12 名 NPC，成本極低）。
  placeNpcs(ctx);
  return report;
}
