/**
 * 回合制文字戰鬥。戰鬥永遠是選項之一，不是唯一解：遭遇可以逃跑、談判、投降，
 * 任務也都至少有一個非戰鬥解法。
 *
 * 回合：依先攻排序。輪到玩家時等待指令；玩家行動後，其餘參戰者依序行動直到再次輪到玩家。
 * 戰敗不會直接死亡：會觸發遭遇的 defeat 結果（通常是被救回、損失財物）。
 */
import type { CombatAbility, DamageType, EncounterDef, ItemDef } from '../content/schema';
import type { Ctx } from '../core/context';
import { journal, log, logCheck } from '../core/log';
import { d, rand, randInt, rollDice } from '../core/rng';
import { abilityMod, clamp } from '../core/util';
import { performCheck, checkLog } from '../rules/checks';
import { applyEffects, discover, type EffectOutput } from '../rules/effects';
import { addItem, removeItem } from '../rules/inventory';
import { gainXp } from '../rules/skills';
import { pickText, render } from '../narrative/text';
import type { Combatant, CombatState } from '../state';

const SUFFIX = ['甲', '乙', '丙', '丁', '戊'];
export const PLAYER = 'player';
/** 目前這次指令的效果輸出（戰鬥結果的效果要交回 game.ts 處理）。 */
let pendingOut: EffectOutput | null = null;

export const COMBAT_STATUS: Record<string, string> = {
  stunned: '暈眩', slowed: '遲緩', burning: '燃燒', poisoned: '中毒', bleeding: '流血', marked: '被標記', charmed: '著迷', guarded: '架勢', focused: '專注', silenced: '靜默',
};

export type CombatAction =
  | { action: 'attack'; target: string }
  | { action: 'ability'; ability: string; target?: string }
  | { action: 'defend' }
  | { action: 'item'; item: string }
  | { action: 'observe'; target: string }
  | { action: 'env'; env: string; target?: string }
  | { action: 'flee' }
  | { action: 'negotiate' }
  | { action: 'surrender' };

function enc(ctx: Ctx): EncounterDef {
  return ctx.db.encounters.get(ctx.gs.combat!.encounter)!;
}

export function playerAC(ctx: Ctx): number {
  const p = ctx.gs.player;
  const dex = abilityMod(p.abilities.dex);
  const body = p.equipment.body ? ctx.db.items.get(p.equipment.body) : undefined;
  const off = p.equipment.offhand ? ctx.db.items.get(p.equipment.offhand) : undefined;
  const heavy = body?.tags.includes('heavy');
  let ac = 10 + (heavy ? 0 : body?.tags.includes('medium') ? Math.min(dex, 2) : dex) + (body?.equip?.ac ?? 0) + (off?.equip?.ac ?? 0);
  const c = ctx.gs.combat;
  if (c?.player.defending) ac += 2;
  if (c?.player.statuses.some((s) => s.id === 'guarded')) ac += 2;
  return ac;
}

export function proficient(ctx: Ctx, item: ItemDef | undefined): boolean {
  if (!item) return true;
  const cls = ctx.db.classes.get(ctx.gs.player.cls);
  return !!cls && item.tags.some((t) => cls.weaponTags.includes(t));
}

function abilityScoreMod(ctx: Ctx, a: 'str' | 'dex' | 'con' | 'finesse' | 'int' | 'wis' | 'cha'): number {
  const ab = ctx.gs.player.abilities;
  if (a === 'finesse') return Math.max(abilityMod(ab.str), abilityMod(ab.dex));
  return abilityMod(ab[a]);
}

export function weaponProfile(ctx: Ctx): { name: string; toHit: number; dice: string; mod: number; type: DamageType } {
  const p = ctx.gs.player;
  const w = p.equipment.weapon ? ctx.db.items.get(p.equipment.weapon) : undefined;
  if (!w?.equip?.damage) {
    return { name: '徒手', toHit: abilityMod(p.abilities.str) + Math.floor((p.skills['skill.brawl']?.rank ?? 0) / 2), dice: '1d3', mod: abilityMod(p.abilities.str), type: 'blunt' };
  }
  const mod = abilityScoreMod(ctx, w.equip.attackAbility ?? 'str');
  const skill = w.equip.skill ? Math.floor((p.skills[w.equip.skill]?.rank ?? 0) / 2) : 0;
  return { name: w.name, toHit: mod + (proficient(ctx, w) ? 2 : 0) + skill, dice: w.equip.damage, mod, type: w.equip.damageType ?? 'slash' };
}

export function startCombat(ctx: Ctx, encounterId: string, out: EffectOutput): void {
  pendingOut = out;
  const e = ctx.db.encounters.get(encounterId);
  if (!e) throw new Error(`不存在的遭遇：${encounterId}`);
  const { gs } = ctx;
  gs.scene = null;
  const enemies: Combatant[] = [];
  for (const g of e.enemies) {
    const cr = ctx.db.creatures.get(g.creature)!;
    const st = cr.stats!;
    for (let i = 0; i < g.count; i++) {
      enemies.push({
        key: `${g.creature}#${i}`, creature: g.creature, name: g.count > 1 ? `${cr.name}${SUFFIX[i] ?? i + 1}` : cr.name,
        hp: st.hp, maxHp: st.hp, ac: st.ac, initiative: d(gs, 20) + st.initiative, statuses: [], fled: false,
        revealed: (gs.discoveries.creature[g.creature] ?? 0) >= 2,
      });
    }
    discover(ctx, 'creature', g.creature, 1);
  }
  const pInit = d(gs, 20) + abilityMod(gs.player.abilities.dex);
  const order = [...enemies.map((x) => ({ k: x.key, i: x.initiative })), { k: PLAYER, i: pInit }]
    .sort((a, b) => b.i - a.i || (a.k === PLAYER ? -1 : 1)).map((x) => x.k);
  const state: CombatState = {
    encounter: encounterId, round: 1, order, enemies,
    player: { initiative: pInit, statuses: [], defending: false }, usedEnvironment: [], log: [], negotiateTried: false, over: null,
    allies: gs.party.map((id) => { const cp = ctx.db.npcs.get(id)!.companion!; return { npc: id, hp: cp.hp, maxHp: cp.hp, ac: cp.ac }; }),
  };
  gs.combat = state;
  log(ctx, 'combat', `⚔ ${e.name}`);
  log(ctx, 'narration', pickText(ctx, e.intro, `enc:${e.id}`));
  log(ctx, 'combat', `先攻：${order.map((k) => (k === PLAYER ? '你' : enemies.find((x) => x.key === k)!.name)).join(' → ')}`);
  // 先攻比玩家高的敵人先行動。
  runUntilPlayer(ctx, -1);
}

function living(c: CombatState): Combatant[] {
  return c.enemies.filter((x) => x.hp > 0 && !x.fled);
}

function cLog(ctx: Ctx, text: string): void {
  log(ctx, 'combat', render(ctx, text));
}

function damageMult(ctx: Ctx, target: Combatant, type: DamageType): number {
  const st = target.creature ? ctx.db.creatures.get(target.creature)?.stats : undefined;
  if (!st) return 1;
  if (st.immune.includes(type)) return 0;
  if (st.weak.includes(type)) return 1.5;
  if (st.resist.includes(type)) return 0.5;
  return 1;
}

function hurtEnemy(ctx: Ctx, t: Combatant, raw: number, type: DamageType): number {
  const mult = damageMult(ctx, t, type);
  const dmg = Math.max(mult === 0 ? 0 : 1, Math.floor(raw * mult));
  t.hp = Math.max(0, t.hp - dmg);
  const note = mult > 1 ? '（弱點！）' : mult === 0 ? '（完全無效）' : mult < 1 ? '（被抵抗）' : '';
  cLog(ctx, `${t.name}受到 ${dmg} 點傷害${note}，剩下 ${t.hp}/${t.maxHp}。`);
  if (t.hp === 0) {
    cLog(ctx, `${t.name}倒下了。`);
    ctx.gs.stats.kills += 1;
  }
  return dmg;
}

function hurtPlayer(ctx: Ctx, raw: number, source: string): void {
  const p = ctx.gs.player;
  const dmg = Math.max(1, raw);
  p.hp = Math.max(0, p.hp - dmg);
  cLog(ctx, `${source}對{我}造成 ${dmg} 點傷害（生命 ${p.hp}/${p.maxHp}）。`);
}

function findTarget(c: CombatState, key: string | undefined): Combatant | undefined {
  const alive = living(c);
  return alive.find((x) => x.key === key) ?? alive[0];
}

function tickStatuses(list: { id: string; turns: number }[]): { id: string; turns: number }[] {
  return list.map((s) => ({ ...s, turns: s.turns - 1 })).filter((s) => s.turns > 0);
}

function addCStatus(list: { id: string; turns: number }[], id: string, turns: number): void {
  const ex = list.find((s) => s.id === id);
  if (ex) ex.turns = Math.max(ex.turns, turns);
  else list.push({ id, turns });
}

/** 夥伴在玩家行動之後各自出手一次。 */
function allyTurns(ctx: Ctx): void {
  const { gs } = ctx;
  const c = gs.combat;
  if (!c) return;
  for (const a of c.allies) {
    if (a.hp <= 0) continue;
    const def = ctx.db.npcs.get(a.npc)!;
    const cp = def.companion!;
    if (living(c).length === 0) return;
    const p = gs.player;
    if (cp.support && p.hp / p.maxHp < cp.support.below && c.round % cp.support.every === 0) {
      const heal = rollDice(gs, cp.support.dice).total;
      p.hp = clamp(p.hp + heal, 0, p.maxHp);
      cLog(ctx, `${def.name}${cp.support.text}（{我}恢復 ${heal} 點生命，${p.hp}/${p.maxHp}）。`);
      continue;
    }
    const t = living(c).sort((x, y) => x.hp - y.hp)[0]!;
    const roll = d(gs, 20);
    if (roll === 20 || (roll !== 1 && roll + cp.toHit >= t.ac)) {
      const dmg = rollDice(gs, cp.damage).total * (roll === 20 ? 2 : 1);
      cLog(ctx, `${def.name}的${cp.attackName}命中${t.name}${roll === 20 ? '（爆擊）' : ''}。`);
      hurtEnemy(ctx, t, dmg, cp.damageType);
    } else cLog(ctx, `${def.name}的${cp.attackName}沒有打中${t.name}。`);
  }
}

function enemyTurn(ctx: Ctx, e: Combatant): void {
  const { gs } = ctx;
  const c = gs.combat!;
  if (e.hp <= 0 || e.fled) return;
  // 持續傷害
  if (e.statuses.some((s) => s.id === 'burning')) hurtEnemy(ctx, e, rollDice(gs, '1d4').total, 'fire');
  if (e.statuses.some((s) => s.id === 'bleeding')) hurtEnemy(ctx, e, rollDice(gs, '1d3').total, 'slash');
  if (e.hp <= 0) return;
  const stunned = e.statuses.some((s) => s.id === 'stunned' || s.id === 'charmed');
  e.statuses = tickStatuses(e.statuses);
  if (stunned) { cLog(ctx, `${e.name}動彈不得。`); return; }
  const cr = ctx.db.creatures.get(e.creature!)!;
  const st = cr.stats!;
  if (e.hp / e.maxHp < st.morale && rand(gs) < 0.5) {
    e.fled = true;
    cLog(ctx, `${e.name}受了重傷，轉身逃走了。`);
    return;
  }
  if (st.special && c.round % st.special.every === 0) {
    cLog(ctx, `${e.name}${st.special.text}`);
    if (st.special.damage) hurtPlayer(ctx, rollDice(gs, st.special.damage).total, st.special.name);
    if (st.special.status) addCStatus(c.player.statuses, st.special.status.id, st.special.status.turns);
    return;
  }
  const slowed = e.statuses.some((s) => s.id === 'slowed') ? -2 : 0;
  // 有同伴時，敵人有 40% 機會改打同伴。
  const downable = c.allies.filter((a) => a.hp > 0);
  if (downable.length > 0 && rand(gs) < 0.4) {
    const a = downable[Math.floor(rand(gs) * downable.length)]!;
    const nm = ctx.db.npcs.get(a.npc)!.name;
    const r2 = d(gs, 20);
    if (r2 === 20 || (r2 !== 1 && r2 + st.toHit + slowed >= a.ac)) {
      const dmg = rollDice(gs, st.damage).total;
      a.hp = Math.max(0, a.hp - dmg);
      cLog(ctx, `${e.name}的${st.attackName}擊中了${nm}（${dmg} 點傷害，${a.hp}/${a.maxHp}）。${a.hp === 0 ? `${nm}倒下了！` : ''}`);
    } else cLog(ctx, `${e.name}撲向${nm}，被${ctx.db.npcs.get(a.npc)!.pronoun}閃開了。`);
    return;
  }
  const roll = d(gs, 20);
  const total = roll + st.toHit + slowed;
  const ac = playerAC(ctx);
  if (roll === 20 || (roll !== 1 && total >= ac)) {
    const dmg = rollDice(gs, st.damage).total * (roll === 20 ? 2 : 1);
    if (roll === 20) cLog(ctx, `${e.name}的${st.attackName}正中要害！`);
    hurtPlayer(ctx, dmg, `${e.name}的${st.attackName}`);
  } else {
    cLog(ctx, `${e.name}的${st.attackName}落空了（${total} 對 AC ${ac}）。`);
  }
}

/** 從 order 的 fromIdx+1 開始讓非玩家行動，直到輪到玩家或戰鬥結束。 */
function runUntilPlayer(ctx: Ctx, fromIdx: number): void {
  const c = ctx.gs.combat!;
  let i = fromIdx;
  for (let guard = 0; guard < 50; guard++) {
    i += 1;
    if (i >= c.order.length) {
      i = 0;
      c.round += 1;
    }
    if (checkEnd(ctx)) return;
    const k = c.order[i]!;
    if (k === PLAYER) {
      // 玩家回合開始：狀態結算
      const p = ctx.gs.player;
      if (c.player.statuses.some((s) => s.id === 'poisoned')) hurtPlayer(ctx, rollDice(ctx.gs, '1d4').total, '毒素');
      if (c.player.statuses.some((s) => s.id === 'bleeding')) hurtPlayer(ctx, rollDice(ctx.gs, '1d3').total, '傷口');
      c.player.defending = false;
      const stunned = c.player.statuses.some((s) => s.id === 'stunned');
      c.player.statuses = tickStatuses(c.player.statuses);
      if (checkEnd(ctx)) return;
      if (stunned && p.hp > 0) { cLog(ctx, '{我}頭暈目眩，這一回合什麼也做不了。'); continue; }
      return;
    }
    const e = c.enemies.find((x) => x.key === k);
    if (e) enemyTurn(ctx, e);
  }
}

function checkEnd(ctx: Ctx): boolean {
  const c = ctx.gs.combat;
  if (!c) return true; // 戰鬥已經結束（例如夥伴出手後敵人全滅並已結算）
  if (c.over) return true;
  if (ctx.gs.player.hp <= 0) { finish(ctx, 'defeat'); return true; }
  if (living(c).length === 0) { finish(ctx, 'victory'); return true; }
  return false;
}

function finish(ctx: Ctx, result: NonNullable<CombatState['over']>): void {
  const { gs } = ctx;
  const c = gs.combat!;
  c.over = result;
  const e = enc(ctx);
  const out = pendingOut!;
  if (result === 'victory') {
    const killed = c.enemies.filter((x) => x.hp <= 0);
    for (const k of killed) {
      const cr = ctx.db.creatures.get(k.creature!)!;
      for (const drop of cr.drops) {
        if (rand(gs) < drop.chance) {
          const n = randInt(gs, drop.qty[0], drop.qty[1]);
          if (n > 0) { addItem(ctx, drop.item, n); log(ctx, 'system', `取得「${ctx.db.items.get(drop.item)!.name}」×${n}。`); }
        }
      }
      discover(ctx, 'creature', k.creature!, 2);
    }
    gainXp(ctx, 'skill.tactics', 15);
    log(ctx, 'combat', '戰鬥結束：勝利。');
    log(ctx, 'narration', pickText(ctx, e.victory.text));
    applyEffects(ctx, e.victory.effects, out);
    if (e.victory.next) out.events.push(e.victory.next);
  } else if (result === 'defeat' || result === 'surrendered') {
    gs.player.hp = Math.max(1, gs.player.hp);
    log(ctx, 'combat', result === 'defeat' ? '戰鬥結束：{我}倒下了。' : '戰鬥結束：投降。');
    log(ctx, 'narration', pickText(ctx, e.defeat.text));
    applyEffects(ctx, e.defeat.effects, out);
    if (e.defeat.next) out.events.push(e.defeat.next);
    journal(ctx, 'note', `在「${e.name}」中落敗。`);
  } else if (result === 'fled') {
    log(ctx, 'combat', '戰鬥結束：脫離。');
    log(ctx, 'narration', pickText(ctx, e.fled.text));
    applyEffects(ctx, e.fled.effects, out);
  } else if (result === 'negotiated' && e.negotiated) {
    log(ctx, 'combat', '戰鬥結束：達成協議。');
    log(ctx, 'narration', pickText(ctx, e.negotiated.text));
    applyEffects(ctx, e.negotiated.effects, out);
    if (e.negotiated.next) out.events.push(e.negotiated.next);
  }
  gs.combat = null;
  out.minutes += 10;
}

export function abilityList(ctx: Ctx): CombatAbility[] {
  return ctx.db.classes.get(ctx.gs.player.cls)?.abilities ?? [];
}

export function combatAct(ctx: Ctx, a: CombatAction, out: EffectOutput): string | null {
  const { gs } = ctx;
  const c = gs.combat;
  if (!c) return '目前沒有在戰鬥。';
  pendingOut = out;
  const p = gs.player;
  const e = enc(ctx);
  const pIdx = c.order.indexOf(PLAYER);
  switch (a.action) {
    case 'attack': {
      const t = findTarget(c, a.target);
      if (!t) return '沒有可攻擊的目標。';
      const w = weaponProfile(ctx);
      const marked = t.statuses.some((s) => s.id === 'marked') ? 2 : 0;
      const focused = c.player.statuses.some((s) => s.id === 'focused') ? 2 : 0;
      const roll = d(gs, 20);
      const total = roll + w.toHit + marked + focused;
      if (roll === 20 || (roll !== 1 && total >= t.ac)) {
        const r = rollDice(gs, w.dice);
        const dmg = (roll === 20 ? r.total * 2 : r.total) + w.mod;
        cLog(ctx, `{我}用${w.name}攻擊${t.name}——${roll === 20 ? '爆擊！' : '命中'}（${total} 對 AC ${t.ac}）。`);
        hurtEnemy(ctx, t, Math.max(1, dmg), w.type);
      } else cLog(ctx, `{我}用${w.name}攻擊${t.name}，但落空了（${total} 對 AC ${t.ac}）。`);
      const wItem = p.equipment.weapon ? ctx.db.items.get(p.equipment.weapon) : undefined;
      gainXp(ctx, wItem?.equip?.skill ?? 'skill.brawl', 6);
      break;
    }
    case 'ability': {
      const ab = abilityList(ctx).find((x) => x.id === a.ability);
      if (!ab) return '你不會這個技能。';
      if ((ab.cost.stamina ?? 0) > p.stamina) return '體力不足。';
      if ((ab.cost.mana ?? 0) > p.mana) return '魔力不足。';
      p.stamina -= ab.cost.stamina ?? 0;
      p.mana -= ab.cost.mana ?? 0;
      const mod = abilityScoreMod(ctx, ab.ability);
      cLog(ctx, `{我}使出「${ab.name}」。`);
      if (ab.kind === 'attack') {
        const t = findTarget(c, a.target);
        if (!t) return '沒有目標。';
        if (ab.save) {
          const dc = 8 + mod + 2;
          const st = ctx.db.creatures.get(t.creature!)!.stats!;
          const save = d(gs, 20) + Math.floor(st.toHit / 2);
          const r = ab.dice ? rollDice(gs, ab.dice).total + Math.max(0, mod) : 0;
          if (save >= dc) { cLog(ctx, `${t.name}勉強撐住了（豁免 ${save} 對 DC ${dc}）。`); if (r) hurtEnemy(ctx, t, Math.floor(r / 2), ab.damageType ?? 'arcane'); }
          else { if (r) hurtEnemy(ctx, t, r, ab.damageType ?? 'arcane'); if (ab.status && t.hp > 0) { addCStatus(t.statuses, ab.status.id, ab.status.turns); cLog(ctx, `${t.name}陷入${COMBAT_STATUS[ab.status.id] ?? ab.status.id}。`); } }
        } else {
          const roll = d(gs, 20);
          const total = roll + mod + 2 + ab.toHitBonus;
          if (roll === 20 || (roll !== 1 && total >= t.ac)) {
            const dmg = (ab.dice ? rollDice(gs, ab.dice).total : 0) * (roll === 20 ? 2 : 1) + mod;
            hurtEnemy(ctx, t, Math.max(1, dmg), ab.damageType ?? 'slash');
            if (ab.status && t.hp > 0) { addCStatus(t.statuses, ab.status.id, ab.status.turns); cLog(ctx, `${t.name}陷入${COMBAT_STATUS[ab.status.id] ?? ab.status.id}。`); }
          } else cLog(ctx, `沒有命中（${total} 對 AC ${t.ac}）。`);
        }
      } else if (ab.kind === 'heal') {
        const heal = (ab.dice ? rollDice(gs, ab.dice).total : 0) + Math.max(0, mod);
        p.hp = clamp(p.hp + heal, 0, p.maxHp);
        cLog(ctx, `恢復 ${heal} 點生命（${p.hp}/${p.maxHp}）。`);
      } else if (ab.kind === 'buff' && ab.status) {
        addCStatus(c.player.statuses, ab.status.id, ab.status.turns);
        cLog(ctx, `獲得「${COMBAT_STATUS[ab.status.id] ?? ab.status.id}」。`);
      } else if (ab.kind === 'debuff' && ab.status) {
        const t = findTarget(c, a.target);
        if (!t) return '沒有目標。';
        const dc = 8 + mod + 2;
        const st = ctx.db.creatures.get(t.creature!)!.stats!;
        const save = d(gs, 20) + Math.floor(st.toHit / 2);
        if (save >= dc) cLog(ctx, `${t.name}抵抗了（豁免 ${save} 對 DC ${dc}）。`);
        else { addCStatus(t.statuses, ab.status.id, ab.status.turns); cLog(ctx, `${t.name}陷入${COMBAT_STATUS[ab.status.id] ?? ab.status.id}。`); }
      }
      break;
    }
    case 'defend':
      c.player.defending = true;
      cLog(ctx, '{我}壓低重心，專心防守（AC +2）。');
      gainXp(ctx, 'skill.defense', 5);
      break;
    case 'item': {
      const item = ctx.db.items.get(a.item);
      if (!item?.use || (p.inventory[a.item] ?? 0) < 1) return '沒有可以用的這個東西。';
      if (!['potion', 'food', 'drink'].includes(item.category)) return '戰鬥中不能用這個。';
      if (item.use.consume) removeItem(ctx, a.item, 1);
      cLog(ctx, `{我}${item.use.verb}${item.name}。`);
      applyEffects(ctx, item.use.effects.filter((x) => x.type !== 'time'), out);
      break;
    }
    case 'observe': {
      const t = findTarget(c, a.target);
      if (!t) return '沒有目標。';
      const res = performCheck(ctx, { ability: 'int', skill: 'skill.biology', dc: 12, tags: ['knowledge'] });
      logCheck(ctx, checkLog(res));
      if (res.tier === 'success' || res.tier === 'critSuccess' || res.tier === 'partial') {
        t.revealed = true;
        const st = ctx.db.creatures.get(t.creature!)!.stats!;
        discover(ctx, 'creature', t.creature!, 2);
        const L = (xs: DamageType[]) => xs.map((x) => DMG_LABEL[x]).join('、') || '無';
        cLog(ctx, `看穿了${t.name}：弱點 ${L(st.weak)}；抗性 ${L(st.resist)}；免疫 ${L(st.immune)}。`);
        if (res.tier !== 'partial') { addCStatus(t.statuses, 'marked', 2); cLog(ctx, `{我}找到了破綻（下兩回合攻擊 +2）。`); }
      } else cLog(ctx, `{我}看不出${t.name}有什麼破綻。`);
      break;
    }
    case 'env': {
      const env = e.environment.find((x) => x.id === a.env);
      if (!env) return '這裡沒有這種東西可以利用。';
      if (env.once && c.usedEnvironment.includes(env.id)) return '已經用過了。';
      c.usedEnvironment.push(env.id);
      const res = performCheck(ctx, { ability: env.ability, ...(env.skill ? { skill: env.skill } : {}), dc: env.dc, tags: ['combat'] });
      logCheck(ctx, checkLog(res));
      if (res.tier === 'success' || res.tier === 'critSuccess' || res.tier === 'partial') {
        cLog(ctx, env.success);
        const targets = living(c);
        for (const t of targets) {
          if (env.damage) hurtEnemy(ctx, t, rollDice(gs, env.damage).total, env.damageType ?? 'blunt');
          if (env.enemyStatus && t.hp > 0) addCStatus(t.statuses, env.enemyStatus.id, env.enemyStatus.turns);
        }
      } else cLog(ctx, env.failure);
      break;
    }
    case 'flee': {
      const res = performCheck(ctx, { ability: 'dex', skill: 'skill.survival', dc: e.fleeDc, tags: ['combat'] });
      logCheck(ctx, checkLog(res));
      if (res.tier === 'success' || res.tier === 'critSuccess') { finish(ctx, 'fled'); return null; }
      cLog(ctx, '{我}沒能脫身！');
      break;
    }
    case 'negotiate': {
      if (!e.negotiate) return '對方聽不懂你在說什麼，也沒打算聽。';
      if (c.negotiateTried) return '對方已經不想再聽你說話了。';
      c.negotiateTried = true;
      const res = performCheck(ctx, { ability: e.negotiate.ability, skill: e.negotiate.skill, dc: e.negotiate.dc, tags: ['social'] });
      logCheck(ctx, checkLog(res));
      if (res.tier === 'success' || res.tier === 'critSuccess') { cLog(ctx, e.negotiate.success); finish(ctx, 'negotiated'); return null; }
      cLog(ctx, e.negotiate.failure);
      break;
    }
    case 'surrender':
      finish(ctx, 'surrendered');
      return null;
  }
  if (!gs.combat) return null;
  if (!checkEnd(ctx)) allyTurns(ctx);
  if (!checkEnd(ctx)) runUntilPlayer(ctx, pIdx);
  return null;
}

export const DMG_LABEL: Record<DamageType, string> = {
  slash: '斬擊', pierce: '穿刺', blunt: '鈍擊', fire: '火焰', frost: '冰霜', holy: '神聖', poison: '毒', sound: '聲音', arcane: '奧術',
};
