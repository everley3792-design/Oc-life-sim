/**
 * 事件引擎：依觸發類型＋地點索引挑選候選事件 → 過濾（once、冷卻、成人、條件）→
 * 機率 → 取最高優先級中依權重抽一個。觸發後成為目前場景，等待玩家選擇。
 */
import type { EventDef, EventTrigger } from '../content/schema';
import type { Ctx } from '../core/context';
import { log } from '../core/log';
import { rand, weightedPick } from '../core/rng';
import { evalCond } from '../rules/conditions';
import { applyEffects, type EffectOutput } from '../rules/effects';
import { pickText } from '../narrative/text';
import type { SceneChoiceView } from '../state';
import { choiceView, resolveChoice } from './choices';

export function eventEligible(ctx: Ctx, ev: EventDef): boolean {
  const { gs } = ctx;
  if (ev.adult && !(gs.settings.adult && gs.player.age >= 18)) return false;
  const count = gs.events.count[ev.id] ?? 0;
  if (ev.once && count > 0) return false;
  const last = gs.events.last[ev.id];
  if (last !== undefined && ev.cooldownHours !== undefined && gs.time - last < ev.cooldownHours * 60) return false;
  if (ev.locations && !ev.locations.includes(gs.player.location)) return false;
  return evalCond(ctx, ev.when);
}

export function eventCandidates(ctx: Ctx, trigger: EventTrigger): EventDef[] {
  const loc = ctx.gs.player.location;
  const pool = [...(ctx.db.eventIndex.get(`${trigger}:${loc}`) ?? []), ...(ctx.db.eventIndex.get(`${trigger}:*`) ?? [])];
  return pool.filter((ev) => eventEligible(ctx, ev));
}

/** 嘗試觸發一個事件；回傳事件 ID 或 null。 */
export function rollEvent(ctx: Ctx, trigger: EventTrigger, out: EffectOutput): string | null {
  const passed = eventCandidates(ctx, trigger).filter((ev) => rand(ctx.gs) < (ev.chance ?? 1));
  if (passed.length === 0) return null;
  const top = Math.max(...passed.map((e) => e.priority ?? 0));
  const best = passed.filter((e) => (e.priority ?? 0) === top);
  const ev = weightedPick(ctx.gs, best, () => 1);
  startEvent(ctx, ev.id, out);
  return ev.id;
}

export function startEvent(ctx: Ctx, id: string, out: EffectOutput): void {
  const ev = ctx.db.events.get(id);
  if (!ev) throw new Error(`不存在的事件：${id}`);
  const { gs } = ctx;
  if (gs.scene || gs.combat) {
    if (!gs.eventQueue.includes(id)) gs.eventQueue.push(id);
    return;
  }
  gs.events.count[id] = (gs.events.count[id] ?? 0) + 1;
  gs.events.last[id] = gs.time;
  log(ctx, 'narration', pickText(ctx, ev.text, `ev:${id}`));
  applyEffects(ctx, ev.effects, out);
  const visible = ev.choices.filter((c) => choiceView(ctx, `ev:${id}`, c));
  if (visible.length > 0) gs.scene = { kind: 'event', eventId: id, title: ev.title };
}

export function eventChoices(ctx: Ctx, id: string): SceneChoiceView[] {
  const ev = ctx.db.events.get(id);
  if (!ev) return [];
  return ev.choices.map((c) => choiceView(ctx, `ev:${id}`, c)).filter((v): v is SceneChoiceView => !!v);
}

export function chooseEventOption(ctx: Ctx, choiceId: string, out: EffectOutput): string | null {
  const scene = ctx.gs.scene;
  if (scene?.kind !== 'event') return '目前沒有進行中的事件。';
  const ev = ctx.db.events.get(scene.eventId)!;
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return '沒有這個選項。';
  const r = resolveChoice(ctx, `ev:${ev.id}`, choice, out);
  if ('error' in r) return r.error;
  if (!choice.stay) ctx.gs.scene = null;
  return null;
}
