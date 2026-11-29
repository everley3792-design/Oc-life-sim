/**
 * 生活活動：由地點設施（amenities）決定能做什麼，每個活動都有時間、需求變化與技能影響。
 * 採集與釣魚有每日上限、季節與時段條件，防止無限刷資源。
 */
import type { Ctx } from '../core/context';
import { log, logCheck } from '../core/log';
import { rand, randInt, weightedPick } from '../core/rng';
import { clamp, inHourRange } from '../core/util';
import { performCheck, checkLog } from '../rules/checks';
import { discover } from '../rules/effects';
import { addItem, removeItem } from '../rules/inventory';
import { addStatus, hasStatus } from '../rules/statuses';
import { render } from '../narrative/text';
import { dateOf, dayIndex, hourFloat, minutesUntilHour } from './time';

export interface ActivityDef {
  id: string;
  label: string;
  minutes: number;
  amenity?: 'toilet' | 'wash' | 'bath' | 'bed' | 'seat' | 'water' | 'hearth';
  /** 需要有效住宿（客房）。 */
  lodging?: boolean;
  run: (ctx: Ctx) => string;
}

const need = (ctx: Ctx, k: keyof Ctx['gs']['player']['needs'], delta: number) => {
  const p = ctx.gs.player;
  p.needs[k] = clamp(p.needs[k] + delta, 0, 100);
};

export const ACTIVITIES: ActivityDef[] = [
  { id: 'toilet', label: '上廁所', minutes: 5, amenity: 'toilet', run: (ctx) => { need(ctx, 'bladder', 100); return '{我}解決了生理需求，整個人輕鬆不少。'; } },
  { id: 'wash', label: '洗手洗臉', minutes: 10, amenity: 'wash', run: (ctx) => { need(ctx, 'hygiene', 30); need(ctx, 'comfort', 5); return '冷水拍在臉上，腦袋清醒了一點。'; } },
  { id: 'bath', label: '洗澡', minutes: 40, amenity: 'bath', run: (ctx) => {
    need(ctx, 'hygiene', 100); need(ctx, 'comfort', 25); ctx.gs.player.stress = clamp(ctx.gs.player.stress - 8, 0, 100);
    ctx.gs.player.statuses = ctx.gs.player.statuses.filter((s) => s.id !== 'wet');
    return '熱水從頭淋到腳，連日的塵土跟著流進排水口。{我}換上乾淨衣服，覺得自己重新變回一個人。';
  } },
  { id: 'drink_water', label: '喝水', minutes: 3, amenity: 'water', run: (ctx) => { need(ctx, 'thirst', 45); return '{我}喝了幾大口冰涼的水。'; } },
  { id: 'sit', label: '坐下休息', minutes: 30, amenity: 'seat', run: (ctx) => { need(ctx, 'comfort', 35); need(ctx, 'energy', 4); return '{我}找了個位子坐下，讓腿休息一會兒。'; } },
  { id: 'warm', label: '烤火取暖', minutes: 20, amenity: 'hearth', run: (ctx) => {
    need(ctx, 'comfort', 25); ctx.gs.player.statuses = ctx.gs.player.statuses.filter((s) => s.id !== 'wet');
    ctx.gs.player.stress = clamp(ctx.gs.player.stress - 3, 0, 100);
    return '火光把指尖烘得發燙，濕冷一點一點被逼出衣服。';
  } },
  { id: 'nap', label: '小睡一小時', minutes: 60, amenity: 'bed', lodging: true, run: (ctx) => { need(ctx, 'energy', 14); need(ctx, 'comfort', 20); return '{我}和衣躺下，短暫地睡了一覺。'; } },
];

export function lodgingValid(ctx: Ctx): boolean {
  const l = ctx.gs.player.lodging;
  return !!l && l.location === ctx.gs.player.location && l.paidUntil > ctx.gs.time;
}

export function activityBlocker(ctx: Ctx, a: ActivityDef): string | null {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  if (a.amenity && !loc.amenities.includes(a.amenity)) {
    const where = [...ctx.db.locations.values()]
      .filter((l) => l.amenities.includes(a.amenity!) && l.exits.length > 0 && (ctx.gs.discoveries.location[l.id] ?? 0) > 0)
      .map((l) => l.name);
    return `這裡沒有可以「${a.label}」的地方。${where.length ? `可以去：${where.join('、')}。` : ''}`;
  }
  if (a.lodging && loc.kind === 'room' && !lodgingValid(ctx)) return '房間沒有付錢，不能用床。';
  return null;
}

export function runActivity(ctx: Ctx, id: string): { minutes: number; mode: 'awake' | 'rest' } | { error: string } {
  const a = ACTIVITIES.find((x) => x.id === id);
  if (!a) return { error: '不認得這個活動。' };
  const block = activityBlocker(ctx, a);
  if (block) return { error: block };
  log(ctx, 'narration', render(ctx, a.run(ctx)));
  return { minutes: a.minutes, mode: a.id === 'sit' || a.id === 'nap' ? 'rest' : 'awake' };
}

/** 睡覺：睡到早上 7 點（最多 10 小時）。需要床；客房需要有效住宿。 */
export function sleepBlocker(ctx: Ctx): string | null {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  if (!loc.amenities.includes('bed')) return '這裡沒有床。可以回旅店租房間，或在野外紮營（尚未開放）。';
  if (loc.kind === 'room' && !lodgingValid(ctx)) return '房間的租期已經到了，先到樓下向老闆續租。';
  if (ctx.gs.player.needs.energy > 85) return '現在一點都不睏。';
  return null;
}

export function sleepMinutes(ctx: Ctx): number {
  return Math.min(600, Math.max(120, minutesUntilHour(ctx.gs.time, 7)));
}

export function afterSleep(ctx: Ctx, slept: number): void {
  const p = ctx.gs.player;
  if (slept >= 420 && p.needs.comfort > 30 && p.stress < 70) {
    addStatus(ctx, 'well_rested', 8);
    log(ctx, 'narration', render(ctx, '{我}睡得很沉，醒來時窗外已經透出天光。身體輕盈得像是被洗過一遍。'));
  } else if (slept >= 360) {
    log(ctx, 'narration', render(ctx, '{我}睜開眼。睡是睡了，但總覺得還差一點什麼。'));
  } else {
    log(ctx, 'narration', render(ctx, '{我}醒了過來，眼皮仍然沉重。'));
  }
}

// ───────────── 採集 ─────────────
export function gatherBlocker(ctx: Ctx, nodeId: string): string | null {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  const node = loc.gather.find((n) => n.id === nodeId);
  if (!node) return '這裡沒有這種東西可以採。';
  const season = dateOf(ctx.gs.time, ctx.db.calendar).season;
  if (node.seasons && !node.seasons.includes(season)) return '現在不是這個季節。';
  if (node.hours && !inHourRange(hourFloat(ctx.gs.time), node.hours[0], node.hours[1])) return `只有 ${node.hours[0]}:00–${node.hours[1]}:00 才找得到。`;
  const key = `${loc.id}:${node.id}`;
  const used = ctx.gs.gatherUses[key];
  if (used && used.day === dayIndex(ctx.gs.time) && used.uses >= node.dailyLimit) return '今天能採的都採完了，明天再來。';
  return null;
}

export function gather(ctx: Ctx, nodeId: string): { minutes: number } | { error: string } {
  const block = gatherBlocker(ctx, nodeId);
  if (block) return { error: block };
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  const node = loc.gather.find((n) => n.id === nodeId)!;
  const key = `${loc.id}:${node.id}`;
  const today = dayIndex(ctx.gs.time);
  const used = ctx.gs.gatherUses[key];
  ctx.gs.gatherUses[key] = { day: today, uses: used && used.day === today ? used.uses + 1 : 1 };
  log(ctx, 'narration', render(ctx, node.text));
  const res = performCheck(ctx, { ability: node.ability, skill: node.skill, dc: node.dc, routine: true, tags: ['labor'] });
  logCheck(ctx, checkLog(res));
  let qty = 0;
  if (res.tier === 'critSuccess') qty = node.qty[1] + 1;
  else if (res.tier === 'success') qty = randInt(ctx.gs, node.qty[0], node.qty[1]);
  else if (res.tier === 'partial') qty = node.qty[0];
  const item = ctx.db.items.get(node.item)!;
  if (qty > 0) { addItem(ctx, node.item, qty); log(ctx, 'system', `採到「${item.name}」×${qty}。`); }
  else log(ctx, 'narration', '翻找了半天，什麼像樣的都沒有。');
  need(ctx, 'energy', -3);
  need(ctx, 'hygiene', -4);
  return { minutes: node.minutes };
}

// ───────────── 釣魚 ─────────────
export const FISHING_ROD = 'item.fishing_rod';
export const BAIT = 'item.bait';

export function fishBlocker(ctx: Ctx): string | null {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  if (!loc.fishing?.length) return '這裡沒有可以釣魚的水。';
  if ((ctx.gs.player.inventory[FISHING_ROD] ?? 0) < 1) return '需要一根釣竿。';
  const used = ctx.gs.gatherUses[`${loc.id}:fishing`];
  if (used && used.day === dayIndex(ctx.gs.time) && used.uses >= 6) return '這片水域今天被你釣得差不多了。';
  return null;
}

export function fish(ctx: Ctx): { minutes: number } | { error: string } {
  const block = fishBlocker(ctx);
  if (block) return { error: block };
  const { gs } = ctx;
  const loc = ctx.db.locations.get(gs.player.location)!;
  const today = dayIndex(gs.time);
  const k = `${loc.id}:fishing`;
  const used = gs.gatherUses[k];
  gs.gatherUses[k] = { day: today, uses: used && used.day === today ? used.uses + 1 : 1 };
  const season = dateOf(gs.time, ctx.db.calendar).season;
  const h = hourFloat(gs.time);
  const pool = loc.fishing!.filter((f) =>
    (!f.seasons || f.seasons.includes(season)) && (!f.hours || inHourRange(h, f.hours[0], f.hours[1])) && (!f.weather || f.weather.includes(gs.weather.kind)));
  const baited = removeItem(ctx, BAIT, 1);
  log(ctx, 'narration', render(ctx, baited ? '{我}掛上魚餌，甩竿。浮標在水面上輕輕晃著。' : '{我}沒有魚餌，只能用麵包屑將就著甩竿。'));
  if (pool.length === 0 || rand(gs) < 0.12) {
    log(ctx, 'narration', '等了很久，浮標一動也不動。');
    return { minutes: 40 };
  }
  const entry = weightedPick(gs, pool, (f) => f.weight);
  const res = performCheck(ctx, { ability: 'dex', skill: 'skill.fishing', dc: entry.dc - (baited ? 2 : 0), tags: ['labor'] });
  logCheck(ctx, checkLog(res));
  const item = ctx.db.items.get(entry.item)!;
  if (res.tier === 'success' || res.tier === 'critSuccess' || res.tier === 'partial') {
    const n = res.tier === 'critSuccess' ? 2 : 1;
    addItem(ctx, entry.item, n);
    log(ctx, 'narration', render(ctx, `浮標猛地一沉——{我}收線，釣起了${item.name}${n > 1 ? '，而且一口氣上鉤了兩條' : ''}！`));
    if (entry.creature) discover(ctx, 'creature', entry.creature, 1);
  } else {
    log(ctx, 'narration', `有什麼東西咬了鉤，但在最後一刻掙脫了。看那影子，像是${item.name}。`);
  }
  if (!hasStatus(ctx, 'wet') && (gs.weather.kind === 'rain' || gs.weather.kind === 'storm')) addStatus(ctx, 'wet', 3);
  return { minutes: 45 };
}
