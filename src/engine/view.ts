/**
 * 給 UI 的唯讀衍生資料。UI 不直接讀 ContentDB 的規則細節，避免畫面和規則各寫一套判斷。
 */
import type { Ctx } from './core/context';
import { abilityList, playerAC, weaponProfile, COMBAT_STATUS, DMG_LABEL } from './combat/combat';
import { eventChoices } from './events/events';
import { choiceView } from './events/choices';
import { topicViews } from './npc/dialogue';
import { relationLabel } from './npc/relations';
import { whereabouts } from './npc/schedule';
import { buyPrice, sellPrice, shopOpen } from './economy/shop';
import { jobBlocker } from './economy/jobs';
import { evalCond, npcPresent } from './rules/conditions';
import { STATUS_DEFS } from './rules/statuses';
import { npcName } from './narrative/text';
import type { SceneChoiceView } from './state';
import { ACTIVITIES, activityBlocker, fishBlocker, gatherBlocker, lodgingValid, sleepBlocker } from './world/activities';
import { clockText, dateOf, dateText, durationText, isDaylight, partOfDay } from './world/time';
import { exitBlocker } from './world/travel';
import { WEATHER_LABEL } from './world/weather';

export interface ActionView { id: string; label: string; enabled: boolean; hint?: string; sub?: string }

export function headerView(ctx: Ctx) {
  const { gs, db } = ctx;
  const d = dateOf(gs.time, db.calendar);
  return {
    clock: clockText(gs.time),
    part: partOfDay(d.hour),
    date: dateText(gs.time, db.calendar),
    season: { spring: '春', summer: '夏', autumn: '秋', winter: '冬' }[d.season],
    moon: d.moonPhase,
    festival: d.festival,
    weather: WEATHER_LABEL[gs.weather.kind],
    temperature: gs.weather.temperature,
    daylight: isDaylight(gs.time, db.calendar),
    location: db.locations.get(gs.player.location)?.name ?? '',
  };
}

export function moodOf(ctx: Ctx): { value: number; label: string } {
  const p = ctx.gs.player;
  const n = p.needs;
  const avg = (n.hunger + n.thirst + n.energy + n.hygiene + n.social + n.fun + n.comfort + n.bladder) / 8;
  const value = Math.round(avg - p.stress * 0.6 + p.statuses.reduce((s, x) => s + (STATUS_DEFS[x.id]?.good ? 6 : -6), 0) - 20);
  const label = value > 45 ? '愉快' : value > 25 ? '不錯' : value > 5 ? '平穩' : value > -15 ? '低落' : '很糟';
  return { value, label };
}

export function statusList(ctx: Ctx) {
  return ctx.gs.player.statuses.filter((s) => s.until > ctx.gs.time).map((s) => ({
    id: s.id, label: STATUS_DEFS[s.id]?.label ?? s.id, description: STATUS_DEFS[s.id]?.description ?? '', good: STATUS_DEFS[s.id]?.good ?? false,
    left: durationText(s.until - ctx.gs.time),
  }));
}

export function sceneChoices(ctx: Ctx): SceneChoiceView[] {
  const s = ctx.gs.scene;
  if (!s) return [];
  if (s.kind === 'event') return eventChoices(ctx, s.eventId);
  if (s.kind === 'dialogue') return topicViews(ctx, s.npc);
  if (s.kind === 'object') {
    const obj = ctx.db.objectIndex.get(s.objectId)?.object;
    return (obj?.interactions ?? []).map((c) => choiceView(ctx, `obj:${s.objectId}`, c)).filter((v): v is SceneChoiceView => !!v);
  }
  return [];
}

export function locationActions(ctx: Ctx) {
  const { gs, db } = ctx;
  const loc = db.locations.get(gs.player.location)!;
  const exits: ActionView[] = loc.exits.map((e) => {
    const block = exitBlocker(ctx, loc.id, e.to);
    return { id: e.to, label: e.label ?? db.locations.get(e.to)!.name, enabled: !block, sub: `${e.minutes} 分鐘`, ...(block ? { hint: block } : {}) };
  });
  const people = [...db.npcs.keys()].filter((id) => npcPresent(ctx, id)).map((id) => {
    const st = gs.npcs[id]!;
    return { id, label: npcName(ctx, id), enabled: st.available, sub: st.activity, ...(st.available ? {} : { hint: `正在${st.activity}` }), rel: relationLabel(ctx, id) };
  });
  const objects: ActionView[] = loc.objects.filter((o) => !o.when || evalCond(ctx, o.when)).map((o) => ({ id: o.id, label: o.name, enabled: true }));
  const activities: ActionView[] = [];
  for (const a of ACTIVITIES) {
    if (a.amenity && !loc.amenities.includes(a.amenity)) continue;
    const block = activityBlocker(ctx, a);
    activities.push({ id: `act:${a.id}`, label: a.label, enabled: !block, sub: durationText(a.minutes), ...(block ? { hint: block } : {}) });
  }
  if (loc.amenities.includes('bed')) {
    const block = sleepBlocker(ctx);
    activities.push({ id: 'sleep', label: '睡覺', enabled: !block, sub: '到早上', ...(block ? { hint: block } : {}) });
  }
  if (loc.explorable) activities.push({ id: 'explore', label: '探索', enabled: true, sub: '30 分鐘' });
  for (const g of loc.gather) {
    const block = gatherBlocker(ctx, g.id);
    activities.push({ id: `gather:${g.id}`, label: g.label, enabled: !block, sub: durationText(g.minutes), ...(block ? { hint: block } : {}) });
  }
  if (loc.fishing?.length) {
    const block = fishBlocker(ctx);
    activities.push({ id: 'fish', label: '釣魚', enabled: !block, sub: '約 45 分鐘', ...(block ? { hint: block } : {}) });
  }
  for (const j of db.jobs.values()) {
    if (j.location !== loc.id) continue;
    if (j.when && !evalCond(ctx, j.when)) continue;
    const block = jobBlocker(ctx, j);
    activities.push({ id: `work:${j.id}`, label: `打工：${j.name}`, enabled: !block, sub: `${j.shiftHours} 小時`, ...(block ? { hint: block } : {}) });
  }
  activities.push({ id: 'wait', label: '等待一小時', enabled: true, sub: '60 分鐘' });
  const shops: ActionView[] = [...db.shops.values()].filter((s) => s.location === loc.id).map((s) => {
    const open = shopOpen(ctx, s);
    return { id: s.id, label: s.name, enabled: open, ...(open ? {} : { hint: `${npcName(ctx, s.owner)}不在` }) };
  });
  return { exits, people, objects, activities, shops };
}

export function shopView(ctx: Ctx, shopId: string) {
  const { gs, db } = ctx;
  const shop = db.shops.get(shopId)!;
  const st = gs.shops[shopId]!;
  return {
    name: shop.name,
    owner: npcName(ctx, shop.owner),
    haggled: st.haggle?.day === Math.floor(gs.time / 1440),
    stock: Object.entries(st.stock).filter(([, n]) => n > 0).map(([id, n]) => ({ id, name: db.items.get(id)!.name, qty: n, price: buyPrice(ctx, shop, id), description: db.items.get(id)!.description })),
    sellable: Object.entries(gs.player.inventory).map(([id, n]) => ({ id, name: db.items.get(id)!.name, qty: n, price: sellPrice(ctx, shop, id) })).filter((x) => x.price > 0),
    services: shop.services.filter((s) => !s.when || evalCond(ctx, s.when)).map((s) => ({ id: s.id, label: s.label, price: s.price, minutes: s.minutes })),
  };
}

export function combatView(ctx: Ctx) {
  const { gs, db } = ctx;
  const c = gs.combat;
  if (!c) return null;
  const enc = db.encounters.get(c.encounter)!;
  const p = gs.player;
  return {
    name: enc.name,
    round: c.round,
    enemies: c.enemies.map((e) => {
      const st = e.creature ? db.creatures.get(e.creature)?.stats : undefined;
      return {
        key: e.key, name: e.name, hp: e.hp, maxHp: e.maxHp, down: e.hp <= 0, fled: e.fled,
        statuses: e.statuses.map((s) => COMBAT_STATUS[s.id] ?? s.id),
        info: e.revealed && st ? `AC ${st.ac}｜弱 ${st.weak.map((x) => DMG_LABEL[x]).join('、') || '—'}｜抗 ${st.resist.map((x) => DMG_LABEL[x]).join('、') || '—'}` : null,
      };
    }),
    player: { hp: p.hp, maxHp: p.maxHp, stamina: p.stamina, maxStamina: p.maxStamina, mana: p.mana, maxMana: p.maxMana, ac: playerAC(ctx), statuses: c.player.statuses.map((s) => COMBAT_STATUS[s.id] ?? s.id) },
    allies: c.allies.map((a) => ({ id: a.npc, name: db.npcs.get(a.npc)!.name, hp: a.hp, maxHp: a.maxHp, down: a.hp <= 0 })),
    weapon: weaponProfile(ctx).name,
    abilities: abilityList(ctx).map((a) => ({
      id: a.id, name: a.name, description: a.description,
      cost: [a.cost.stamina ? `體力 ${a.cost.stamina}` : '', a.cost.mana ? `魔力 ${a.cost.mana}` : ''].filter(Boolean).join('・'),
      enabled: (a.cost.stamina ?? 0) <= p.stamina && (a.cost.mana ?? 0) <= p.mana,
    })),
    environment: enc.environment.filter((e) => !(e.once && c.usedEnvironment.includes(e.id))).map((e) => ({ id: e.id, label: e.label })),
    items: Object.keys(p.inventory).filter((id) => { const it = db.items.get(id)!; return !!it.use && ['potion', 'food', 'drink'].includes(it.category); }).map((id) => ({ id, name: db.items.get(id)!.name, qty: p.inventory[id]! })),
    canNegotiate: !!enc.negotiate && !c.negotiateTried,
  };
}

export function peopleView(ctx: Ctx) {
  const { gs, db } = ctx;
  return gs.player.known.map((id) => {
    const def = db.npcs.get(id)!;
    const st = gs.npcs[id]!;
    return {
      id, name: def.fullName, short: def.name, occupation: def.occupation, race: db.races.get(def.race)?.name ?? '', age: def.age, pronoun: def.pronoun,
      appearance: def.appearance, relation: relationLabel(ctx, id), rel: st.rel,
      where: whereabouts(ctx, id),
      bio: def.bio.filter((b) => st.rel.familiarity >= b.familiarity).map((b) => b.text),
      memories: st.memories.filter((m) => m.text).sort((a, b) => b.time - a.time).slice(0, 6).map((m) => m.text!),
      likes: st.rel.familiarity >= 30 ? def.likes : [],
    };
  });
}

export function lodgingText(ctx: Ctx): string {
  const l = ctx.gs.player.lodging;
  if (!l) return '沒有住處';
  const left = l.paidUntil - ctx.gs.time;
  const name = ctx.db.locations.get(l.location)?.name ?? '';
  return left > 0 ? `${name}（剩 ${durationText(left)}）` : `${name}（已到期）`;
}

export const _unused = { lodgingValid };
