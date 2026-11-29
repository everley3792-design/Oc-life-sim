/**
 * 任務：資料驅動的階段機。推進方式有兩種：
 *  1. 內容效果 {type:'quest', op:'stage'|'complete'}（事件、對話、戰鬥結果）
 *  2. 階段的 advanceWhen 條件（每次行動結束後自動檢查）
 * 已完成或失敗的任務不會再被推進，避免狀態矛盾。
 */
import type { Ctx } from '../core/context';
import { journal, log } from '../core/log';
import { evalCond } from '../rules/conditions';
import { applyEffects, type EffectOutput } from '../rules/effects';

export function startQuest(ctx: Ctx, id: string, out: EffectOutput): void {
  const def = ctx.db.quests.get(id);
  if (!def) throw new Error(`不存在的任務：${id}`);
  const cur = ctx.gs.quests[id];
  if (cur && cur.status !== 'inactive') return;
  const first = def.stages[0]!;
  ctx.gs.quests[id] = { status: 'active', stage: first.id, startedAt: ctx.gs.time, updatedAt: ctx.gs.time, log: [first.journal] };
  log(ctx, 'system', `新任務：「${def.title}」`);
  journal(ctx, 'quest', `接下任務「${def.title}」：${first.journal}`);
  applyEffects(ctx, first.effects, out);
}

export function setQuestStage(ctx: Ctx, id: string, stage: string, out: EffectOutput): void {
  const def = ctx.db.quests.get(id);
  if (!def) throw new Error(`不存在的任務：${id}`);
  let q = ctx.gs.quests[id];
  if (!q || q.status === 'inactive') { startQuest(ctx, id, out); q = ctx.gs.quests[id]!; }
  if (q.status !== 'active' || q.stage === stage) return;
  const st = def.stages.find((s) => s.id === stage);
  if (!st) throw new Error(`任務 ${id} 沒有階段 ${stage}`);
  q.stage = stage;
  q.updatedAt = ctx.gs.time;
  q.log.push(st.journal);
  log(ctx, 'system', `任務更新：「${def.title}」— ${st.journal}`);
  applyEffects(ctx, st.effects, out);
}

export function completeQuest(ctx: Ctx, id: string, out: EffectOutput): void {
  const def = ctx.db.quests.get(id);
  if (!def) throw new Error(`不存在的任務：${id}`);
  let q = ctx.gs.quests[id];
  if (!q || q.status === 'inactive') { startQuest(ctx, id, out); q = ctx.gs.quests[id]!; }
  if (q.status !== 'active') return;
  q.status = 'completed';
  q.updatedAt = ctx.gs.time;
  log(ctx, 'system', `任務完成：「${def.title}」`);
  journal(ctx, 'quest', `完成任務「${def.title}」`);
  applyEffects(ctx, def.rewards, out);
}

export function failQuest(ctx: Ctx, id: string): void {
  const def = ctx.db.quests.get(id);
  const q = ctx.gs.quests[id];
  if (!def || !q || q.status !== 'active') return;
  q.status = 'failed';
  q.updatedAt = ctx.gs.time;
  log(ctx, 'system', `任務失敗：「${def.title}」${def.failText ? `— ${def.failText}` : ''}`);
  journal(ctx, 'quest', `任務「${def.title}」失敗`);
}

/** 依 advanceWhen／failWhen 自動推進。每個任務每次最多推進 5 步，防止內容寫出無限迴圈。 */
export function updateQuests(ctx: Ctx, out: EffectOutput): void {
  for (const def of ctx.db.quests.values()) {
    for (let guard = 0; guard < 5; guard++) {
      const q = ctx.gs.quests[def.id];
      if (!q || q.status !== 'active') break;
      if (def.failWhen && evalCond(ctx, def.failWhen)) { failQuest(ctx, def.id); break; }
      const st = def.stages.find((s) => s.id === q.stage);
      if (!st?.advanceWhen || !evalCond(ctx, st.advanceWhen)) break;
      if (!st.to || st.to === 'complete') completeQuest(ctx, def.id, out);
      else setQuestStage(ctx, def.id, st.to, out);
    }
  }
}
