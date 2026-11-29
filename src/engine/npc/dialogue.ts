/**
 * 對話：交談 → 招呼 → 話題選單（含條件、信任門檻、一次性話題、分支選項）。
 * 每天第一次閒聊、第一次送禮才有完整效果，避免狂點刷好感。
 */
import type { Topic } from '../content/schema';
import type { Ctx } from '../core/context';
import { journal, log, logCheck } from '../core/log';
import { evalCond, npcAvailable, npcPresent } from '../rules/conditions';
import { applyEffects, discover, type EffectOutput } from '../rules/effects';
import { performCheck, checkLog } from '../rules/checks';
import { removeItem } from '../rules/inventory';
import { npcName, pickText, render } from '../narrative/text';
import { choiceView, resolveChoice } from '../events/choices';
import type { SceneChoiceView } from '../state';
import { adjustRel } from './relations';
import { addMemory } from './memory';
import { clamp } from '../core/util';

export function speak(ctx: Ctx, npc: string, text: string): void {
  if (text) log(ctx, 'dialogue', text, npcName(ctx, npc));
}

export function introduce(ctx: Ctx, npc: string): void {
  const p = ctx.gs.player;
  if (p.known.includes(npc)) return;
  p.known.push(npc);
  discover(ctx, 'npc', npc, 1);
  adjustRel(ctx, npc, 'familiarity', 4);
  const def = ctx.db.npcs.get(npc)!;
  log(ctx, 'system', `認識了 ${def.fullName}（${def.occupation}）。`);
  journal(ctx, 'note', `認識了${def.fullName}，${def.occupation}。`);
}

export function startTalk(ctx: Ctx, npc: string): string | null {
  const def = ctx.db.npcs.get(npc);
  if (!def) return '沒有這個人。';
  if (!npcPresent(ctx, npc)) return `${npcName(ctx, npc)}不在這裡。`;
  const st = ctx.gs.npcs[npc]!;
  if (!st.available) return `${npcName(ctx, npc)}正在${st.activity}，現在不方便說話。`;
  introduce(ctx, npc);
  st.daily.talks += 1;
  speak(ctx, npc, pickText(ctx, def.greetings, `greet:${npc}`));
  ctx.gs.scene = { kind: 'dialogue', npc, title: def.name };
  return null;
}

function topicVisible(ctx: Ctx, npc: string, t: Topic): boolean {
  const st = ctx.gs.npcs[npc]!;
  if (t.when && !evalCond(ctx, t.when)) return false;
  if ((t.once || t.hideAfter) && st.topicsDone.includes(t.id)) return false;
  return true;
}

export function topicViews(ctx: Ctx, npc: string): SceneChoiceView[] {
  const def = ctx.db.npcs.get(npc)!;
  const scene = ctx.gs.scene;
  if (scene?.kind === 'dialogue' && scene.topicId) {
    const t = def.topics.find((x) => x.id === scene.topicId);
    return (t?.choices ?? []).map((c) => choiceView(ctx, `tp:${npc}.${t!.id}`, c)).filter((v): v is SceneChoiceView => !!v);
  }
  const base: SceneChoiceView[] = def.topics.filter((t) => topicVisible(ctx, npc, t)).map((t) => ({ id: t.id, label: t.label, enabled: true }));
  if (def.companion) {
    if (ctx.gs.party.includes(npc)) base.push({ id: '__dismiss', label: `請${def.name}先回去（暫時離隊）`, enabled: true });
    else if (ctx.gs.flags[`recruited.${npc}`]) base.push({ id: '__recruit', label: `邀請${def.name}重新同行`, enabled: ctx.gs.party.length < 3, ...(ctx.gs.party.length < 3 ? {} : { hint: '隊伍已滿' }) });
  }
  return base;
}

export function sayTopic(ctx: Ctx, npc: string, topic: Topic, out: EffectOutput): void {
  const st = ctx.gs.npcs[npc]!;
  if (topic.require && !evalCond(ctx, topic.require)) {
    speak(ctx, npc, pickText(ctx, topic.refusal ?? '……這個嘛，等我們更熟一點再說吧。'));
    return;
  }
  speak(ctx, npc, pickText(ctx, topic.text, `tp:${npc}.${topic.id}`));
  const first = !st.topicsDone.includes(topic.id);
  if (first) st.topicsDone.push(topic.id);
  if (first || !topic.once) applyEffects(ctx, first ? topic.effects : topic.effects?.filter((e) => e.type !== 'rel' && e.type !== 'memory' && e.type !== 'item' && e.type !== 'money'), out);
  if (topic.choices?.length && ctx.gs.scene?.kind === 'dialogue') ctx.gs.scene.topicId = topic.id;
}

export function chooseTopic(ctx: Ctx, topicId: string, out: EffectOutput): string | null {
  const scene = ctx.gs.scene;
  if (scene?.kind !== 'dialogue') return '目前沒有在交談。';
  const npc = scene.npc;
  const def = ctx.db.npcs.get(npc)!;
  if (topicId === '__dismiss' || topicId === '__recruit') {
    applyEffects(ctx, [{ type: 'party', npc, op: topicId === '__dismiss' ? 'leave' : 'join' }], out);
    if (topicId === '__dismiss') ctx.gs.scene = null;
    return null;
  }
  if (scene.topicId) {
    const t = def.topics.find((x) => x.id === scene.topicId)!;
    const c = t.choices?.find((x) => x.id === topicId);
    if (!c) return '沒有這個選項。';
    const r = resolveChoice(ctx, `tp:${npc}.${t.id}`, c, out);
    if ('error' in r) return r.error;
    if (ctx.gs.scene?.kind === 'dialogue') ctx.gs.scene.topicId = undefined;
    return null;
  }
  const t = def.topics.find((x) => x.id === topicId);
  if (!t || !topicVisible(ctx, npc, t)) return '現在聊不到這個。';
  out.minutes += 10;
  sayTopic(ctx, npc, t, out);
  return null;
}

export function smallTalk(ctx: Ctx, npc: string, out: EffectOutput): void {
  const def = ctx.db.npcs.get(npc)!;
  const st = ctx.gs.npcs[npc]!;
  const n = st.daily.topics.filter((x) => x === '__smalltalk').length;
  st.daily.topics.push('__smalltalk');
  out.minutes += 15;
  speak(ctx, npc, pickText(ctx, def.smalltalk, `small:${npc}`));
  const factor = n === 0 ? 1 : n === 1 ? 0.3 : 0;
  const moodF = st.mood < -30 ? 0.5 : 1;
  adjustRel(ctx, npc, 'familiarity', 3 * factor);
  adjustRel(ctx, npc, 'affinity', 2 * factor * moodF);
  const p = ctx.gs.player;
  const socialGain = ctx.gs.player.traits.includes('trait.introvert') ? 10 : 18;
  p.needs.social = clamp(p.needs.social + socialGain * (n === 0 ? 1 : 0.5), 0, 100);
  p.needs.fun = clamp(p.needs.fun + 4, 0, 100);
  if (n >= 2) log(ctx, 'system', `（${npcName(ctx, npc)}看起來想回去做自己的事了。）`);
}

export function giveGift(ctx: Ctx, npc: string, itemId: string): string | null {
  const def = ctx.db.npcs.get(npc)!;
  const item = ctx.db.items.get(itemId);
  const st = ctx.gs.npcs[npc]!;
  if (!item) return '沒有這個東西。';
  if (!npcAvailable(ctx, npc)) return `${npcName(ctx, npc)}現在不方便。`;
  if (item.category === 'quest') return '這是重要物品，不能隨便送人。';
  if ((ctx.gs.player.inventory[itemId] ?? 0) < 1) return '身上沒有這個。';
  if (st.daily.gifts >= 1) {
    speak(ctx, npc, '今天已經收過你的東西了，再收下去我會不好意思的。');
    return null;
  }
  removeItem(ctx, itemId, 1);
  st.daily.gifts += 1;
  let delta = 1;
  let line: string;
  if (def.loved.includes(itemId)) { delta = 9; line = `「這、這是${item.name}？你怎麼知道我喜歡這個……謝謝。真的。」`; }
  else if (item.tags.some((t) => def.dislikes.includes(t))) { delta = -5; line = `「……${item.name}啊。嗯，謝謝你的心意。」笑容有點僵。`; }
  else if (item.tags.some((t) => def.likes.includes(t))) { delta = 5; line = `「${item.name}！我很喜歡，謝啦。」`; }
  else line = `「給我的？謝謝。」${def.pronoun}把${item.name}收了起來。`;
  speak(ctx, npc, line);
  adjustRel(ctx, npc, 'affinity', delta);
  if (delta > 0) adjustRel(ctx, npc, 'intimacy', delta / 3);
  addMemory(ctx, npc, `gift_${itemId.split('.')[1]}`, delta >= 9 ? 3 : delta > 0 ? 2 : 1, Math.sign(delta) * Math.min(5, Math.abs(Math.round(delta / 2)) + 1), `收過你送的${item.name}`);
  return null;
}

/** 觀察：公開打量或偷偷觀察。偷看被發現會留下記憶、扣信任。 */
export function observeNpc(ctx: Ctx, npc: string, stealth: boolean, out: EffectOutput): string | null {
  const def = ctx.db.npcs.get(npc);
  if (!def) return '沒有這個人。';
  if (!npcPresent(ctx, npc)) return `${npcName(ctx, npc)}不在這裡。`;
  const st = ctx.gs.npcs[npc]!;
  out.minutes += 10;
  if (stealth) {
    const res = performCheck(ctx, { ability: 'dex', skill: 'skill.stealth', dc: 12, tags: ['stealth'] });
    logCheck(ctx, checkLog(res));
    if (res.tier === 'failure' || res.tier === 'critFailure') {
      log(ctx, 'narration', render(ctx, `${npcName(ctx, npc)}忽然轉過頭，正好對上{我的}視線。`));
      speak(ctx, npc, '「……你一直盯著我看做什麼？」');
      adjustRel(ctx, npc, 'trust', -5);
      addMemory(ctx, npc, 'caught_watching', 2, -2, '被你偷偷盯著看');
      return null;
    }
  }
  log(ctx, 'narration', pickText(ctx, def.observe, `obs:${npc}`));
  log(ctx, 'narration', `${def.pronoun}正在${st.activity}。${st.mood > 30 ? '看起來心情不錯。' : st.mood < -30 ? '眉頭一直沒鬆開過。' : ''}`);
  const ins = performCheck(ctx, { ability: 'wis', skill: 'skill.insight', dc: 13, routine: true, tags: ['perception'] });
  if (ins.tier === 'success' || ins.tier === 'critSuccess') {
    const like = def.likes[0];
    const hint = like ? `從${def.pronoun}的小動作看來，${def.pronoun}大概喜歡跟「${likeLabel(like)}」有關的東西。` : '';
    if (hint) log(ctx, 'narration', hint);
  }
  return null;
}

export function likeLabel(tag: string): string {
  const map: Record<string, string> = {
    sweet: '甜食', alcohol: '酒', flower: '花', book: '書', music: '音樂', metal: '金屬礦石', herb: '藥草', fish: '魚',
    tea: '茶', meat: '肉', craft: '手工藝品', shiny: '亮晶晶的小東西', toy: '玩具', weather_rain: '雨天', weather_clear: '晴天', history: '古物', bell: '鈴鐺', bread: '麵包', pelt: '毛皮',
  };
  return map[tag] ?? tag;
}
