/**
 * 效果 DSL 執行器：唯一能依內容資料修改 GameState 的地方。
 * 需要由上層協調的效果（花時間、移動、戰鬥、後續事件、開店）不在這裡執行，
 * 而是累積到 EffectOutput，由 game.ts 依序處理，避免模組互相呼叫形成迴圈。
 */
import type { Effect } from '../content/schema';
import type { Ctx } from '../core/context';
import { journal, log } from '../core/log';
import { clamp } from '../core/util';
import { adjustNpcRel, adjustRel } from '../npc/relations';
import { addMemory } from '../npc/memory';
import { completeQuest, failQuest, setQuestStage, startQuest } from '../quests/quests';
import { addItem, moneyText, removeItem } from './inventory';
import { gainXp } from './skills';
import { addStatus, STATUS_DEFS } from './statuses';
import { MIN_PER_DAY, dayIndex } from '../world/time';

export const MAX_PARTY = 3;

export interface EffectOutput {
  minutes: number;
  move: string | null;
  combat: string | null;
  events: string[];
  shop: string | null;
}

export const newOutput = (): EffectOutput => ({ minutes: 0, move: null, combat: null, events: [], shop: null });

export function applyEffects(ctx: Ctx, effects: readonly Effect[] | undefined, out: EffectOutput): void {
  for (const e of effects ?? []) applyEffect(ctx, e, out);
}

export function applyEffect(ctx: Ctx, e: Effect, out: EffectOutput): void {
  const { gs, db } = ctx;
  const p = gs.player;
  switch (e.type) {
    case 'money': {
      if (e.delta < 0 && p.money < -e.delta) {
        // 內容應先用條件擋住；這裡保證金錢不會變負數。
        log(ctx, 'system', `（錢不夠：需要 ${moneyText(-e.delta)}）`);
        return;
      }
      p.money += e.delta;
      if (e.delta > 0) gs.stats.moneyEarned += e.delta; else gs.stats.moneySpent -= e.delta;
      log(ctx, 'system', e.delta > 0 ? `獲得 ${moneyText(e.delta)}。` : `花費 ${moneyText(-e.delta)}。`);
      return;
    }
    case 'item': {
      const name = db.items.get(e.id)?.name ?? e.id;
      if (e.delta > 0) { addItem(ctx, e.id, e.delta); log(ctx, 'system', `獲得「${name}」×${e.delta}。`); }
      else if (removeItem(ctx, e.id, -e.delta)) log(ctx, 'system', `失去「${name}」×${-e.delta}。`);
      return;
    }
    case 'flag': gs.flags[e.id] = e.value ?? true; return;
    case 'counter':
      gs.counters[e.id] = e.set !== undefined ? e.set : (gs.counters[e.id] ?? 0) + (e.delta ?? 1);
      return;
    case 'need': p.needs[e.id] = clamp(p.needs[e.id] + e.delta, 0, 100); return;
    case 'stress': p.stress = clamp(p.stress + e.delta, 0, 100); return;
    case 'vital': {
      const max = e.id === 'hp' ? p.maxHp : e.id === 'stamina' ? p.maxStamina : p.maxMana;
      p[e.id] = clamp(p[e.id] + e.delta, 0, max);
      if (e.id === 'hp' && e.delta < 0) log(ctx, 'system', `受到 ${-e.delta} 點傷害（生命 ${p.hp}/${p.maxHp}）。`);
      return;
    }
    case 'rel': adjustRel(ctx, e.npc, e.axis, e.delta); return;
    case 'npcRel': adjustNpcRel(ctx, e.a, e.b, e.axis, e.delta); return;
    case 'npcMood': {
      const s = gs.npcs[e.npc];
      if (s) s.mood = clamp(s.mood + e.delta, -100, 100);
      return;
    }
    case 'memory': addMemory(ctx, e.npc, e.tag, e.importance, e.valence, e.text); return;
    case 'quest':
      if (e.op === 'start') startQuest(ctx, e.id, out);
      else if (e.op === 'stage') setQuestStage(ctx, e.id, e.stage!, out);
      else if (e.op === 'complete') completeQuest(ctx, e.id, out);
      else failQuest(ctx, e.id);
      return;
    case 'xp': gainXp(ctx, e.skill, e.amount); return;
    case 'time': out.minutes += e.minutes; return;
    case 'move': out.move = e.location; return;
    case 'combat': out.combat = e.encounter; return;
    case 'event': out.events.push(e.id); return;
    case 'journal': journal(ctx, 'note', e.text); return;
    case 'discover': discover(ctx, e.kind, e.id, e.level ?? 1); return;
    case 'openShop': out.shop = e.shop; return;
    case 'status': {
      addStatus(ctx, e.id, e.hours);
      const def = STATUS_DEFS[e.id];
      if (def) log(ctx, 'system', `狀態：${def.label}。`);
      return;
    }
    case 'clearStatus': {
      const had = p.statuses.some((x) => x.id === e.id);
      p.statuses = p.statuses.filter((x) => x.id !== e.id);
      const def = STATUS_DEFS[e.id];
      if (had && def) log(ctx, 'system', `「${def.label}」消失了。`);
      return;
    }
    case 'party': {
      const def = db.npcs.get(e.npc);
      if (!def?.companion) return;
      if (e.op === 'join') {
        if (gs.party.includes(e.npc)) return;
        if (gs.party.length >= MAX_PARTY) { log(ctx, 'system', '隊伍已滿（最多 3 位同伴）。'); return; }
        gs.party.push(e.npc);
        gs.flags[`recruited.${e.npc}`] = true;
        const st = gs.npcs[e.npc]!;
        st.location = p.location; st.activity = '同行'; st.available = true; st.override = null;
        log(ctx, 'dialogue', def.companion.joinText, def.name);
        log(ctx, 'system', `${def.name}加入了隊伍。`);
        journal(ctx, 'note', `${def.fullName}成為了同伴。`);
      } else if (gs.party.includes(e.npc)) {
        gs.party = gs.party.filter((x) => x !== e.npc);
        log(ctx, 'dialogue', def.companion.leaveText, def.name);
        log(ctx, 'system', `${def.name}暫時離隊。`);
      }
      return;
    }
    case 'card': gs.cards.push({ kind: e.kind, ...(e.kicker ? { kicker: e.kicker } : {}), title: e.title, text: e.text }); return;
    case 'npcOverride': {
      const s = gs.npcs[e.npc];
      if (s) {
        s.override = { location: e.location, activity: e.activity, until: gs.time + Math.round(e.hours * 60) };
        s.location = e.location;
        s.activity = e.activity;
        s.available = true;
      }
      return;
    }
    case 'lodging': {
      // 住宿付到第 N 天的中午退房。
      const base = Math.max(gs.time, p.lodging?.location === e.location ? p.lodging.paidUntil : 0);
      const paidUntil = (dayIndex(base) + e.nights) * MIN_PER_DAY + 12 * 60;
      p.lodging = { location: e.location, paidUntil };
      return;
    }
  }
}

export function discover(ctx: Ctx, kind: 'creature' | 'location' | 'lore' | 'npc', id: string, level: number): boolean {
  const book = ctx.gs.discoveries[kind];
  const before = book[id] ?? 0;
  if (level <= before) return false;
  book[id] = level;
  const name =
    kind === 'creature' ? ctx.db.creatures.get(id)?.name
    : kind === 'location' ? ctx.db.locations.get(id)?.name
    : kind === 'lore' ? ctx.db.lore.get(id)?.title
    : ctx.db.npcs.get(id)?.name;
  if (kind !== 'location' && kind !== 'npc') {
    const label = kind === 'creature' ? (before === 0 ? '圖鑑新增' : '圖鑑更新') : '知識';
    log(ctx, 'system', `${label}：${name ?? id}${kind === 'creature' ? `（了解程度 ${level}/3）` : ''}。`);
    journal(ctx, 'discovery', `${label}：${name ?? id}`);
  }
  return true;
}
