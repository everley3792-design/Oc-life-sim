/**
 * 選項解析：事件、物件互動、對話分支共用同一套規則。
 *  顯示（when）→ 可選（require／once／今日已失敗）→ 花時間 → 檢定 → 結果文字 → 效果 → 後續事件。
 */
import type { Choice, Outcome } from '../content/schema';
import type { Ctx } from '../core/context';
import { log, logCheck } from '../core/log';
import { evalCond } from '../rules/conditions';
import { describeCheck, performCheck, type Tier, checkLog } from '../rules/checks';
import { applyEffects, type EffectOutput } from '../rules/effects';
import { pickText } from '../narrative/text';
import type { SceneChoiceView } from '../state';
import { dayIndex } from '../world/time';

export function choiceKey(scope: string, choice: Choice): string {
  return `${scope}:${choice.id}`;
}

export function choiceView(ctx: Ctx, scope: string, choice: Choice): SceneChoiceView | null {
  if (choice.when && !evalCond(ctx, choice.when)) return null;
  const key = choiceKey(scope, choice);
  if (choice.once && ctx.gs.events.choicesUsed.includes(key)) return null;
  if (choice.require && !evalCond(ctx, choice.require)) {
    return { id: choice.id, label: choice.label, enabled: false, hint: choice.lockedHint ?? '條件不足' };
  }
  if (choice.check && ctx.gs.failedChecks[key] === dayIndex(ctx.gs.time)) {
    return { id: choice.id, label: choice.label, enabled: false, hint: '今天已經試過了，換個方法或改天再來。' };
  }
  return {
    id: choice.id, label: choice.label, enabled: true,
    ...(choice.check ? { check: describeCheck(ctx, choice.check) } : {}),
  };
}

const FALLBACK: Record<Tier, Tier[]> = {
  critSuccess: ['critSuccess', 'success'],
  success: ['success'],
  partial: ['partial', 'failure'],
  failure: ['failure'],
  critFailure: ['critFailure', 'failure'],
};

export interface ChoiceResult { tier: Tier | null; outcome: Outcome }

export function resolveChoice(ctx: Ctx, scope: string, choice: Choice, out: EffectOutput): ChoiceResult | { error: string } {
  const view = choiceView(ctx, scope, choice);
  if (!view) return { error: '這個選項現在不存在。' };
  if (!view.enabled) return { error: view.hint ?? '現在不能這樣做。' };
  const key = choiceKey(scope, choice);
  if (choice.once) ctx.gs.events.choicesUsed.push(key);
  if (choice.timeMinutes) out.minutes += choice.timeMinutes;
  let outcome: Outcome;
  let tier: Tier | null = null;
  if (choice.check && choice.outcomes) {
    const res = performCheck(ctx, choice.check);
    tier = res.tier;
    logCheck(ctx, checkLog(res));
    const o = choice.outcomes;
    const key2 = FALLBACK[res.tier].find((t) => o[t]) as keyof typeof o;
    outcome = o[key2]!;
    if (res.tier === 'failure' || res.tier === 'critFailure' || (res.tier === 'partial' && !o.partial)) {
      ctx.gs.failedChecks[key] = dayIndex(ctx.gs.time);
    }
  } else {
    outcome = choice.result!;
  }
  log(ctx, 'narration', pickText(ctx, outcome.text, `${key}:${tier ?? 'r'}`));
  applyEffects(ctx, outcome.effects, out);
  if (outcome.next) out.events.push(outcome.next);
  return { tier, outcome };
}
