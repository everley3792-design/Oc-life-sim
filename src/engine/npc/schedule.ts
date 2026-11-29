/**
 * NPC 行程與分層模擬（Simulation tiers）：
 *  - Active：與玩家同地點。每小時更新心情、可能被玩家目擊 NPC 之間的互動。
 *  - Regional：與玩家同區域。每小時解析行程、在背景發生 NPC 之間的互動（結果會影響關係，玩家之後聽得到傳聞）。
 *  - Background：其他區域。不逐小時模擬，只在每日結算時做抽象更新（心情回歸、記憶淡化）。
 * 行程解析是純函式（時間＋天氣＋條件→地點），所以跳過好幾小時也能直接得到正確位置。
 */
import type { ContentDB, NpcDef } from '../content/schema';
import type { Ctx } from '../core/context';
import { hashRand, rand } from '../core/rng';
import { clamp, inHourRange } from '../core/util';
import { log } from '../core/log';
import { evalCond } from '../rules/conditions';
import { applyEffects, type EffectOutput } from '../rules/effects';
import { pickText } from '../narrative/text';
import { dayIndex, hourFloat } from '../world/time';
import type { GameState } from '../state';

export interface Placement { location: string; activity: string; available: boolean }

export function resolveSchedule(ctx: Ctx, def: NpcDef): Placement {
  const { gs } = ctx;
  const st = gs.npcs[def.id];
  if (gs.party.includes(def.id)) return { location: gs.player.location, activity: '同行', available: true };
  if (st?.override && st.override.until > gs.time) {
    return { location: st.override.location, activity: st.override.activity, available: true };
  }
  const hour = hourFloat(gs.time);
  const weekday = dayIndex(gs.time) % 7;
  // 有限定條件（星期、天氣、條件）的行程優先於一般行程，與在清單中的順序無關。
  const specific = (e: NpcDef['schedule'][number]) => !!(e.days || e.weather || e.when);
  const ordered = [...def.schedule.filter(specific), ...def.schedule.filter((e) => !specific(e))];
  for (const e of ordered) {
    if (!inHourRange(hour, e.from, e.to)) continue;
    if (e.days && !e.days.includes(weekday)) continue;
    if (e.weather && !e.weather.includes(gs.weather.kind)) continue;
    if (e.when && !evalCond(ctx, e.when)) continue;
    return { location: e.location, activity: e.activity, available: e.available };
  }
  return { location: def.home, activity: '在家', available: true };
}

export function regionOf(db: ContentDB, location: string): string {
  return db.locations.get(location)?.region ?? '';
}

export function placeNpcs(ctx: Ctx, all = false): void {
  const region = regionOf(ctx.db, ctx.gs.player.location);
  for (const def of ctx.db.npcs.values()) {
    const st = ctx.gs.npcs[def.id];
    if (!st || !st.alive) continue;
    if (st.override && st.override.until <= ctx.gs.time) st.override = null;
    if (!all && regionOf(ctx.db, st.location) !== region && regionOf(ctx.db, def.home) !== region) continue;
    const p = resolveSchedule(ctx, def);
    st.location = p.location;
    st.activity = p.activity;
    st.available = p.available;
  }
}

/** 每經過一個整點呼叫一次。 */
export function simulateNpcHour(ctx: Ctx, out: EffectOutput): void {
  const { gs, db } = ctx;
  placeNpcs(ctx);
  const region = regionOf(db, gs.player.location);
  for (const def of db.npcs.values()) {
    const st = gs.npcs[def.id]!;
    if (!st.alive) continue;
    // 心情慢慢回到基準；天氣喜好會推一把。
    let target = 0;
    if (def.likes.includes(`weather_${gs.weather.kind}`)) target += 15;
    if (def.dislikes.includes(`weather_${gs.weather.kind}`)) target -= 15;
    st.mood = clamp(st.mood + (target - st.mood) * 0.1, -100, 100);
  }
  // NPC 之間的互動（Regional tier）。
  for (const sc of db.npcScenes) {
    const a = gs.npcs[sc.a];
    const b = gs.npcs[sc.b];
    if (!a || !b || !a.alive || !b.alive) continue;
    if (a.location !== b.location || !a.available || !b.available) continue;
    if (regionOf(db, a.location) !== region) continue;
    const last = gs.npcScenesLast[sc.id];
    if (last !== undefined && gs.time - last < sc.cooldownHours * 60) continue;
    if (sc.when && !evalCond(ctx, sc.when)) continue;
    if (rand(gs) >= sc.chance) continue;
    gs.npcScenesLast[sc.id] = gs.time;
    applyEffects(ctx, sc.effects, out);
    if (a.location === gs.player.location) log(ctx, 'world', pickText(ctx, sc.text, `scene:${sc.id}`));
  }
}

export function npcDailyReset(gs: GameState): void {
  const today = dayIndex(gs.time);
  for (const st of Object.values(gs.npcs)) if (st.daily.day !== today) st.daily = { day: today, talks: 0, gifts: 0, topics: [] };
}

/** 給 UI：NPC 目前大概在哪（玩家「聽說」的位置，不需要在同一地點）。 */
export function whereabouts(ctx: Ctx, npc: string): string {
  const st = ctx.gs.npcs[npc];
  if (!st) return '';
  const loc = ctx.db.locations.get(st.location)?.name ?? '某處';
  return `${loc}・${st.activity}`;
}

export const _test = { hashRand };
