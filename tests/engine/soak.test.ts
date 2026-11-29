/**
 * 長跑測試：隨機但可重現的玩家行為跑 14 個遊戲日，每一步檢查世界不變量。
 * 任何例外、數值越界、狀態矛盾都會讓測試失敗。
 */
import { Game, type Command } from '../../src/engine/game';
import { AXIS_RANGE } from '../../src/engine/state';
import { combatView, locationActions, sceneChoices } from '../../src/engine/view';
import { hashRand } from '../../src/engine/core/rng';
import { makeGame } from '../helpers';

function pickCommand(g: Game, step: number, lastFailed: boolean): Command {
  const r = (k: string) => hashRand(step, k);
  const gs = g.gs;
  if (gs.combat) {
    const cv = combatView(g.ctx)!;
    const t = cv.enemies.find((e) => !e.down && !e.fled);
    const x = r('c');
    if (x < 0.1) return { t: 'combat', a: { action: 'flee' } };
    if (x < 0.2) return { t: 'combat', a: { action: 'defend' } };
    return { t: 'combat', a: { action: 'attack', target: t?.key ?? '' } };
  }
  const choices = sceneChoices(g.ctx).filter((c) => c.enabled);
  if (gs.scene?.kind === 'event') return { t: 'choose', id: choices[Math.floor(r('e') * choices.length)]?.id ?? 'none' };
  if (gs.scene && r('leave') < 0.4) return { t: 'leave' };
  if (gs.scene?.kind === 'dialogue') {
    const x = r('d');
    if (x < 0.3) return { t: 'smalltalk' };
    if (choices.length && x < 0.8) return { t: 'choose', id: choices[Math.floor(r('dc') * choices.length)]!.id };
    return { t: 'leave' };
  }
  if (gs.scene?.kind === 'object' && choices.length) return { t: 'choose', id: choices[Math.floor(r('oc') * choices.length)]!.id };
  const p = gs.player;
  // 上一個指令失敗（店沒開、沒有床…）：像真人一樣先等一下再說。
  if (lastFailed && !gs.scene) return { t: 'wait', minutes: 60 };
  if (p.needs.energy < 20) return { t: 'travel', to: 'loc.tavern_room' };
  if (p.location === 'loc.tavern_room' && p.needs.energy < 50) return { t: 'sleep' };
  if (p.money < 30 && !gs.jobLog['job.tavern_shift']) return p.location === 'loc.tavern' ? { t: 'work', job: 'job.tavern_shift' } : { t: 'travel', to: 'loc.tavern' };
  if (p.money < 30 && step % 3 === 0) return p.location === 'loc.dock' ? { t: 'work', job: 'job.dock_haul' } : { t: 'travel', to: 'loc.dock' };
  if (p.needs.hunger < 25 && p.money >= 14) {
    if (p.location !== 'loc.tavern') return { t: 'travel', to: 'loc.tavern' };
    if (p.inventory['item.stew']) return { t: 'use', item: 'item.stew' };
    return gs.scene?.kind === 'shop' ? { t: 'buy', item: 'item.stew' } : { t: 'openShop', shop: 'shop.tavern' };
  }
  if (p.needs.bladder < 20) return g.db.locations.get(p.location)!.amenities.includes('toilet') ? { t: 'activity', id: 'toilet' } : { t: 'travel', to: 'loc.tavern' };
  const la = locationActions(g.ctx);
  if (r('w') < 0.3) return { t: 'wait', minutes: 60 };
  const x = r('a');
  if (x < 0.25 && la.exits.length) return { t: 'move', to: la.exits[Math.floor(r('x') * la.exits.length)]!.id };
  if (x < 0.4 && la.people.length) return { t: 'talk', npc: la.people[Math.floor(r('p') * la.people.length)]!.id };
  if (x < 0.5 && la.objects.length) return { t: 'object', id: la.objects[Math.floor(r('o') * la.objects.length)]!.id };
  if (x < 0.65) {
    const acts = la.activities.filter((a) => a.enabled);
    const a = acts[Math.floor(r('ac') * acts.length)];
    if (a) {
      if (a.id === 'explore') return { t: 'explore' };
      if (a.id === 'fish') return { t: 'fish' };
      if (a.id === 'sleep') return { t: 'sleep' };
      if (a.id === 'wait') return { t: 'wait', minutes: 60 };
      if (a.id.startsWith('act:')) return { t: 'activity', id: a.id.slice(4) };
      if (a.id.startsWith('gather:')) return { t: 'gather', node: a.id.slice(7) };
      if (a.id.startsWith('work:')) return { t: 'work', job: a.id.slice(5) };
    }
  }
  if (x < 0.75 && la.shops.some((s) => s.enabled)) return { t: 'openShop', shop: la.shops.find((s) => s.enabled)!.id };
  return { t: 'wait', minutes: 30 };
}

function checkInvariants(g: Game, prevTime: number) {
  const { gs, db } = g;
  const p = gs.player;
  expect(gs.time).toBeGreaterThanOrEqual(prevTime);
  expect(p.money).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(p.money)).toBe(true);
  for (const [id, n] of Object.entries(p.inventory)) { expect(db.items.has(id)).toBe(true); expect(n).toBeGreaterThan(0); }
  for (const v of Object.values(p.needs)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100); }
  expect(p.hp).toBeGreaterThanOrEqual(0); expect(p.hp).toBeLessThanOrEqual(p.maxHp);
  expect(p.stress).toBeGreaterThanOrEqual(0); expect(p.stress).toBeLessThanOrEqual(100);
  expect(db.locations.has(p.location)).toBe(true);
  for (const slot of Object.values(p.equipment)) if (slot) expect(p.inventory[slot] ?? 0).toBeGreaterThan(0);
  for (const [id, st] of Object.entries(gs.npcs)) {
    expect(db.locations.has(st.location), id).toBe(true);
    for (const [ax, [lo, hi]] of Object.entries(AXIS_RANGE)) {
      const v = st.rel[ax as keyof typeof st.rel];
      expect(v, `${id}.${ax}`).toBeGreaterThanOrEqual(lo); expect(v).toBeLessThanOrEqual(hi);
    }
    if (!db.npcs.get(id)!.romanceable) expect(st.rel.romance).toBe(0);
  }
  for (const [id, q] of Object.entries(gs.quests)) {
    const def = db.quests.get(id)!;
    if (q.status === 'active') expect(def.stages.some((s) => s.id === q.stage), `${id} stage ${q.stage}`).toBe(true);
  }
  for (const [shop, st] of Object.entries(gs.shops)) for (const n of Object.values(st.stock)) expect(n, shop).toBeGreaterThanOrEqual(0);
  expect(!(gs.combat && gs.scene)).toBe(true);
  expect(gs.party.length).toBeLessThanOrEqual(3);
  expect(new Set(gs.party).size).toBe(gs.party.length);
  for (const [id, n] of Object.entries(gs.events.count)) {
    const ev = db.events.get(id)!;
    if (ev.once) expect(n, id).toBeLessThanOrEqual(1);
  }
}

describe('長跑', () => {
  for (const seed of [1, 2, 3]) {
    test(`14 days of random play, seed ${seed}: no crash, invariants hold`, () => {
      const g = makeGame({}, seed);
      const startDay = Math.floor(g.gs.time / 1440);
      let step = 0;
      let prev = g.gs.time;
      const errors: string[] = [];
      const waits: number[] = [];
      let lastFailed = false;
      const tally: Record<string, [number, number]> = {};
      while (Math.floor(g.gs.time / 1440) - startDay < 14 && step < 4000) {
        const cmd = pickCommand(g, step * 1000 + seed, lastFailed);
        const t0 = g.gs.time;
        const res = g.act(cmd);
        if (cmd.t === 'wait') waits.push(g.gs.time - t0);
        const key = cmd.t;
        tally[key] = (tally[key] ?? [0, 0]); tally[key]![0]++; tally[key]![1] += g.gs.time - t0;
        lastFailed = !res.ok;
        if (!res.ok) errors.push(`${JSON.stringify(cmd)} → ${res.error}`);
        checkInvariants(g, prev);
        prev = g.gs.time;
        step++;
      }
      if (Math.floor(g.gs.time / 1440) - startDay < 14) {
        const kinds: Record<string, number> = {};
        for (const e of errors) { const k = e.slice(0, 60); kinds[k] = (kinds[k] ?? 0) + 1; }
        console.log(Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${v} ${k}`).join('\n'));
        console.log(JSON.stringify(tally));
        console.log('waits', waits.length, waits.slice(0, 20).join(','), 'steps', step);
        console.log(JSON.stringify(g.gs.scene), JSON.stringify(g.gs.combat?.encounter), g.gs.player.location);
      }
      expect(Math.floor(g.gs.time / 1440) - startDay).toBeGreaterThanOrEqual(14);
      expect(g.gs.log.length).toBeLessThanOrEqual(400);
    }, 60_000);
  }
});
