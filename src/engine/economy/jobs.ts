/**
 * 打工：主要的合法收入來源之一。每份工作每天只能做一班，薪水隨技能與表現變動。
 */
import type { JobDef } from '../content/schema';
import type { Ctx } from '../core/context';
import { log, logCheck } from '../core/log';
import { clamp } from '../core/util';
import { evalCond, npcAvailable } from '../rules/conditions';
import { performCheck, checkLog } from '../rules/checks';
import { adjustRel } from '../npc/relations';
import { moneyText } from '../rules/inventory';
import { skillRank } from '../rules/skills';
import { render } from '../narrative/text';
import { dayIndex, hourFloat } from '../world/time';
import { inHourRange } from '../core/util';

export function jobBlocker(ctx: Ctx, job: JobDef): string | null {
  const { gs } = ctx;
  if (gs.player.location !== job.location) return '不在工作地點。';
  if (!inHourRange(hourFloat(gs.time), job.hours[0], job.hours[1])) return `這份工作的時間是 ${job.hours[0]}:00–${job.hours[1]}:00。`;
  if (!npcAvailable(ctx, job.employer)) return '雇主不在。';
  if (gs.jobLog[job.id] === dayIndex(gs.time)) return '今天已經上過這份工了。';
  if (gs.player.needs.energy < 25) return '太累了，撐不完一整班。';
  if (job.when && !evalCond(ctx, job.when)) return '雇主還不打算讓你做這份工作。';
  return null;
}

const PAY_MULT: Record<string, number> = { critSuccess: 1.35, success: 1, partial: 0.8, failure: 0.5, critFailure: 0.3 };

export function work(ctx: Ctx, job: JobDef): { minutes: number } | { error: string } {
  const block = jobBlocker(ctx, job);
  if (block) return { error: block };
  const { gs } = ctx;
  gs.jobLog[job.id] = dayIndex(gs.time);
  const res = performCheck(ctx, { ability: job.ability, skill: job.skill, dc: job.dc, tags: ['labor'] });
  logCheck(ctx, checkLog(res));
  const pay = Math.round(job.basePay * (1 + skillRank(ctx, job.skill) * 0.08) * PAY_MULT[res.tier]!);
  const key = res.tier === 'critSuccess' || res.tier === 'success' ? 'success' : res.tier === 'partial' ? 'partial' : 'failure';
  log(ctx, 'narration', render(ctx, job.text[key]));
  gs.player.money += pay;
  gs.stats.moneyEarned += pay;
  log(ctx, 'system', `工資 ${moneyText(pay)}。`);
  for (const [n, delta] of Object.entries(job.needs)) {
    const k = n as keyof typeof gs.player.needs;
    gs.player.needs[k] = clamp(gs.player.needs[k] + delta, 0, 100);
  }
  adjustRel(ctx, job.employer, 'respect', key === 'success' ? 2 : key === 'partial' ? 0.5 : -1);
  adjustRel(ctx, job.employer, 'familiarity', 2);
  return { minutes: job.shiftHours * 60 };
}
