/** 條件 DSL 求值。純函式：不會修改狀態（chance 除外，它消耗一次亂數）。 */
import type { Condition } from '../content/schema';
import type { Ctx } from '../core/context';
import { rand } from '../core/rng';
import { inHourRange } from '../core/util';
import { dateOf, dayIndex, hourFloat } from '../world/time';
import { hasStatus } from './statuses';

interface CmpT { gte?: number; lte?: number; gt?: number; lt?: number; eq?: number }

export function cmp(v: number, c: CmpT): boolean {
  if (c.gte !== undefined && !(v >= c.gte)) return false;
  if (c.lte !== undefined && !(v <= c.lte)) return false;
  if (c.gt !== undefined && !(v > c.gt)) return false;
  if (c.lt !== undefined && !(v < c.lt)) return false;
  if (c.eq !== undefined && v !== c.eq) return false;
  return true;
}

function hasCmp(c: CmpT): boolean {
  return c.gte !== undefined || c.lte !== undefined || c.gt !== undefined || c.lt !== undefined || c.eq !== undefined;
}

export function npcPresent(ctx: Ctx, npc: string): boolean {
  const s = ctx.gs.npcs[npc];
  return !!s && s.alive && s.location === ctx.gs.player.location;
}

export function npcAvailable(ctx: Ctx, npc: string): boolean {
  const s = ctx.gs.npcs[npc];
  return npcPresent(ctx, npc) && !!s && s.available;
}

export function evalCond(ctx: Ctx, c: Condition | undefined): boolean {
  if (!c) return true;
  const { gs } = ctx;
  const p = gs.player;
  switch (c.type) {
    case 'all': return c.of.every((x) => evalCond(ctx, x));
    case 'any': return c.of.some((x) => evalCond(ctx, x));
    case 'not': return !evalCond(ctx, c.cond);
    case 'flag': return (gs.flags[c.id] ?? false) === (c.is ?? true);
    case 'counter': return cmp(gs.counters[c.id] ?? 0, c);
    case 'item': {
      const n = p.inventory[c.id] ?? 0;
      return hasCmp(c) ? cmp(n, c) : n >= 1;
    }
    case 'equipped': return Object.values(p.equipment).includes(c.id);
    case 'money': return cmp(p.money, c);
    case 'hour': return inHourRange(hourFloat(gs.time), c.from, c.to);
    case 'dayOfWeek': return c.in.includes(dayIndex(gs.time) % 7);
    case 'season': return c.in.includes(dateOf(gs.time, ctx.db.calendar).season);
    case 'weather': return c.in.includes(gs.weather.kind);
    case 'location': return c.in.includes(p.location);
    case 'race': return c.in.includes(p.race);
    case 'class': return c.in.includes(p.cls);
    case 'background': return c.in.includes(p.background);
    case 'trait': return p.traits.includes(c.id);
    case 'ability': return cmp(p.abilities[c.id], c);
    case 'skill': return cmp(p.skills[c.id]?.rank ?? 0, c);
    case 'need': return cmp(p.needs[c.id], c);
    case 'vital': return cmp(p[c.id], c);
    case 'npcHere': return npcAvailable(ctx, c.npc);
    case 'npcAt': return gs.npcs[c.npc]?.location === c.location;
    case 'rel': return cmp(gs.npcs[c.npc]?.rel[c.axis] ?? 0, c);
    case 'npcMemory': return gs.npcs[c.npc]?.memories.some((m) => m.tag === c.tag) ?? false;
    case 'quest': {
      const q = gs.quests[c.id];
      const status = q?.status ?? 'inactive';
      if (status !== c.state) return false;
      return c.stage === undefined || q?.stage === c.stage;
    }
    case 'eventSeen': return (gs.events.count[c.id] ?? 0) > 0;
    case 'discovered': return (gs.discoveries[c.kind][c.id] ?? 0) > 0;
    case 'adult': return gs.settings.adult && p.age >= 18;
    case 'age': return cmp(p.age, c);
    case 'day': return cmp(dayIndex(gs.time), c);
    case 'chance': return rand(gs) < c.p;
    case 'status': return hasStatus(ctx, c.id);
    case 'party': return gs.party.includes(c.npc);
    case 'partySize': return cmp(gs.party.length, c);
  }
}
