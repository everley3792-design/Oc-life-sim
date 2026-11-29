/**
 * 敘事文字：變體挑選＋模板替換。所有輸出的文字都經過這裡，確保代名詞與視角一致。
 *
 * 模板：
 *  {我}      玩家主詞：我／你／名字（第三人稱同一段第一次用名字，之後用代名詞）
 *  {我的}    玩家所有格
 *  {名}      玩家名字
 *  {n:npc.x} NPC 稱呼（尚未認識時用 unknownName）
 *  {代:npc.x} NPC 代名詞
 *  {種族} {職業} {時段} {天氣}
 */
import type { Text, TextVariantZ } from '../content/schema';
import type { z } from 'zod';
import type { Ctx } from '../core/context';
import { weightedPick } from '../core/rng';
import { evalCond } from '../rules/conditions';
import { hourOf, partOfDay } from '../world/time';
import { WEATHER_LABEL } from '../world/weather';

type Variant = z.infer<typeof TextVariantZ>;

export function npcName(ctx: Ctx, id: string): string {
  const def = ctx.db.npcs.get(id);
  if (!def) return '某人';
  return ctx.gs.player.known.includes(id) ? def.name : def.unknownName;
}

export function render(ctx: Ctx, template: string): string {
  const p = ctx.gs.player;
  const persp = ctx.gs.settings.perspective;
  let usedName = false;
  const subj = () => {
    if (persp === 'first') return '我';
    if (persp === 'second') return '你';
    if (!usedName) { usedName = true; return p.name; }
    return p.pronoun;
  };
  return template.replace(/\{([^{}]+)\}/g, (whole, key: string) => {
    if (key === '我') return subj();
    if (key === '我的') {
      if (persp === 'first') return '我的';
      if (persp === 'second') return '你的';
      if (!usedName) { usedName = true; return `${p.name}的`; }
      return `${p.pronoun}的`;
    }
    if (key === '名') return p.name;
    if (key === '種族') return ctx.db.races.get(p.race)?.name ?? '';
    if (key === '職業') return ctx.db.classes.get(p.cls)?.name ?? '';
    if (key === '時段') return partOfDay(hourOf(ctx.gs.time));
    if (key === '天氣') return WEATHER_LABEL[ctx.gs.weather.kind];
    if (key.startsWith('n:')) return npcName(ctx, key.slice(2));
    if (key.startsWith('代:')) return ctx.db.npcs.get(key.slice(2))?.pronoun ?? 'TA';
    return whole;
  });
}

/**
 * 從 Text 選出一句。key 用來記住上次選了哪一個，避免連續兩次一模一樣。
 */
export function pickText(ctx: Ctx, text: Text, key?: string): string {
  if (typeof text === 'string') return render(ctx, text);
  const indexed = text.map((v, i) => [v, i] as [Variant, number]).filter(([v]) => !v.when || evalCond(ctx, v.when));
  if (indexed.length === 0) return '';
  // 有條件的變體優先：條件越具體的文字越貼近當下情境。
  const specific = indexed.filter(([v]) => v.when);
  let pool = specific.length > 0 ? specific : indexed;
  const last = key ? ctx.gs.events.lastText[key] : undefined;
  if (pool.length > 1 && last !== undefined) pool = pool.filter(([, i]) => i !== last);
  const [chosen, idx] = weightedPick(ctx.gs, pool, ([v]) => v.weight ?? 1);
  if (key) ctx.gs.events.lastText[key] = idx;
  return render(ctx, chosen.text);
}
