/**
 * D20 判定：d20 + 能力修正 + 技能等級 + 情境修正 vs DC。
 * 五級結果：大成功／成功／部分成功／失敗／大失敗。
 * 不是所有事都要擲骰：routine 檢定在「取 10」就能過時直接成功。
 */
import type { AbilityId, Check } from '../content/schema';
import type { Ctx } from '../core/context';
import { d } from '../core/rng';
import { abilityMod, signed } from '../core/util';
import { evalCond } from './conditions';
import { gainXp, skillRank } from './skills';
import { STATUS_DEFS } from './statuses';

export type Tier = 'critSuccess' | 'success' | 'partial' | 'failure' | 'critFailure';

export const TIER_LABEL: Record<Tier, string> = {
  critSuccess: '大成功', success: '成功', partial: '部分成功', failure: '失敗', critFailure: '大失敗',
};

export const ABILITY_LABEL: Record<AbilityId, string> = {
  str: '力量', dex: '敏捷', con: '體質', int: '智力', wis: '感知', cha: '魅力',
};

export interface Mod { label: string; value: number }

export interface CheckResult {
  tier: Tier;
  roll: number | null;
  total: number;
  dc: number;
  mods: Mod[];
  line: string;
  label: string;
}

/** 依標籤收集來自種族、職業、個性、狀態、需求、裝備的修正。 */
export function situationalMods(ctx: Ctx, tags: string[], skill?: string): Mod[] {
  const { gs, db } = ctx;
  const p = gs.player;
  const mods: Mod[] = [];
  const tagHit = (t: string[] | '*') => t === '*' || t.some((x) => tags.includes(x));
  const race = db.races.get(p.race);
  for (const m of race?.checkMods ?? []) if (tagHit(m.tags)) mods.push({ label: m.label, value: m.mod });
  const cls = db.classes.get(p.cls);
  for (const m of cls?.checkMods ?? []) if (tagHit(m.tags)) mods.push({ label: m.label, value: m.mod });
  for (const t of p.traits) {
    for (const m of db.traits.get(t)?.checkMods ?? []) if (tagHit(m.tags)) mods.push({ label: m.label, value: m.mod });
  }
  for (const s of p.statuses) {
    if (s.until <= gs.time) continue;
    const def = STATUS_DEFS[s.id];
    for (const m of def?.checkMods ?? []) if (tagHit(m.tags)) mods.push({ label: def!.label, value: m.mod });
  }
  if (p.needs.energy < 15) mods.push({ label: '極度疲倦', value: -2 });
  else if (p.needs.energy < 30) mods.push({ label: '疲倦', value: -1 });
  if (p.needs.hunger < 15) mods.push({ label: '飢餓', value: -1 });
  if (p.needs.thirst < 15) mods.push({ label: '口渴', value: -1 });
  if (p.stress > 75) mods.push({ label: '壓力過大', value: -1 });
  if (tags.includes('social') && p.needs.hygiene < 20) mods.push({ label: '儀容不整', value: -2 });
  if (tags.includes('stealth')) {
    const body = p.equipment.body ? db.items.get(p.equipment.body) : undefined;
    if (body?.equip?.stealthPenalty) mods.push({ label: `${body.name}太吵`, value: -body.equip.stealthPenalty });
  }
  if (skill) {
    for (const slot of Object.values(p.equipment)) {
      if (!slot) continue;
      const b = db.items.get(slot)?.equip?.checkBonus?.[skill];
      if (b) mods.push({ label: db.items.get(slot)!.name, value: b });
    }
  }
  return mods;
}

export function checkModifiers(ctx: Ctx, check: Check): { mods: Mod[]; dc: number } {
  const { db, gs } = ctx;
  const mods: Mod[] = [{ label: ABILITY_LABEL[check.ability], value: abilityMod(gs.player.abilities[check.ability]) }];
  if (check.skill) {
    const rank = skillRank(ctx, check.skill);
    const race = db.races.get(gs.player.race);
    const raceBonus = race?.skillBonus[check.skill] ?? 0;
    const sub = race?.subraces.find((s) => s.id === gs.player.subrace);
    const subBonus = sub?.skillBonus[check.skill] ?? 0;
    mods.push({ label: db.skills.get(check.skill)?.name ?? check.skill, value: rank + raceBonus + subBonus });
  }
  const tags = [...(check.tags ?? []), ...(check.skill ? [check.skill.split('.')[1]!] : [])];
  mods.push(...situationalMods(ctx, tags, check.skill));
  // 情境 DC 修正直接改 DC（不放進加值清單，避免重複計算）。
  let dc = check.dc;
  for (const m of check.dcMods ?? []) if (evalCond(ctx, m.when)) dc += m.mod;
  return { mods: mods.filter((m) => m.value !== 0 || m.label === ABILITY_LABEL[check.ability]), dc };
}

export function classify(roll: number, total: number, dc: number): Tier {
  let tier: Tier;
  if (total >= dc + 10 || (roll === 20 && total >= dc)) tier = 'critSuccess';
  else if (total >= dc) tier = 'success';
  else if (total >= dc - 3) tier = 'partial';
  else if (roll === 1 || total <= dc - 10) tier = 'critFailure';
  else tier = 'failure';
  // 天然 20 在沒過的時候也會把結果往上推一級；天然 1 往下推一級。
  if (roll === 20 && tier === 'failure') tier = 'partial';
  else if (roll === 20 && tier === 'partial') tier = 'success';
  if (roll === 1 && tier === 'success') tier = 'partial';
  else if (roll === 1 && tier === 'partial') tier = 'failure';
  return tier;
}

export function performCheck(ctx: Ctx, check: Check, label?: string): CheckResult {
  const { mods, dc } = checkModifiers(ctx, check);
  const bonus = mods.reduce((s, m) => s + m.value, 0);
  const skillName = check.skill ? ctx.db.skills.get(check.skill)?.name : undefined;
  const title = label ?? `${ABILITY_LABEL[check.ability]}${skillName ? `・${skillName}` : ''}`;
  const head = `【${title}檢定 DC ${dc}】`;
  const modText = mods.map((m) => `${m.label}${signed(m.value)}`).join('、');
  ctx.gs.stats.checks += 1;
  if (check.routine && 10 + bonus >= dc) {
    const total = 10 + bonus;
    if (check.skill) gainXp(ctx, check.skill, 4);
    return { tier: 'success', roll: null, total, dc, mods, label: title, line: `${head}熟練處理（取 10，${modText}）= ${total} → 成功` };
  }
  const roll = d(ctx.gs, 20);
  const total = roll + bonus;
  const tier = classify(roll, total, dc);
  if (tier === 'critSuccess') ctx.gs.stats.crits += 1;
  if (tier === 'critFailure') ctx.gs.stats.fumbles += 1;
  if (check.skill) gainXp(ctx, check.skill, tier === 'critSuccess' || tier === 'success' ? 12 : 8);
  return { tier, roll, total, dc, mods, label: title, line: `${head}擲出 ${roll}（${modText}）= ${total} → ${TIER_LABEL[tier]}` };
}

/** 預估成功率（給 UI 顯示），不擲骰。 */
/** 轉成可寫入日誌的結構（UI 用它播放擲骰動畫）。 */
export function checkLog(r: CheckResult) {
  return { label: r.label, roll: r.roll, total: r.total, dc: r.dc, tier: r.tier, tierLabel: TIER_LABEL[r.tier], mods: r.mods, line: r.line };
}

export function successChance(ctx: Ctx, check: Check): number {
  const { mods, dc } = checkModifiers(ctx, check);
  const bonus = mods.reduce((s, m) => s + m.value, 0);
  if (check.routine && 10 + bonus >= dc) return 1;
  let ok = 0;
  for (let r = 1; r <= 20; r++) {
    const t = classify(r, r + bonus, dc);
    if (t === 'success' || t === 'critSuccess') ok++;
  }
  return ok / 20;
}

export function describeCheck(ctx: Ctx, check: Check): string {
  const skillName = check.skill ? ctx.db.skills.get(check.skill)?.name : undefined;
  const pct = Math.round(successChance(ctx, check) * 100);
  return `${ABILITY_LABEL[check.ability]}${skillName ? `·${skillName}` : ''} DC${checkModifiers(ctx, check).dc}｜約 ${pct}%`;
}
