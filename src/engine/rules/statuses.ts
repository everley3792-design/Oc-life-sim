/** 玩家身上的暫時狀態。效果集中在這裡，內容只用 ID 引用。 */
import type { Ctx } from '../core/context';

export interface StatusDef { label: string; description: string; checkMods: { tags: string[] | '*'; mod: number }[]; good: boolean }

export const STATUS_DEFS: Record<string, StatusDef> = {
  well_rested: { label: '睡飽了', description: '精神很好，做什麼都比較順。', checkMods: [{ tags: '*', mod: 1 }], good: true },
  tipsy: { label: '微醺', description: '膽子大了，手卻不太穩。', checkMods: [{ tags: ['social'], mod: 1 }, { tags: ['dexterity', 'stealth', 'combat', 'craft'], mod: -2 }], good: false },
  blessed: { label: '鐘聲祝福', description: '神殿的祝福還在耳邊迴響。', checkMods: [{ tags: ['fear', 'magic', 'combat'], mod: 1 }], good: true },
  wet: { label: '濕透了', description: '衣服貼在身上，又冷又重。', checkMods: [{ tags: ['social'], mod: -1 }], good: false },
  inspired: { label: '靈感', description: '腦中有句子在發光。', checkMods: [{ tags: ['performance', 'knowledge'], mod: 2 }], good: true },
  shaken: { label: '驚魂未定', description: '心還在狂跳。', checkMods: [{ tags: '*', mod: -1 }], good: false },
  well_fed: { label: '吃得很飽', description: '溫熱的食物撐住了整個下午。', checkMods: [{ tags: ['labor', 'combat'], mod: 1 }], good: true },
  hush_touched: { label: '靜默殘響', description: '耳朵深處有一塊聽不見的地方。', checkMods: [{ tags: ['perception', 'magic'], mod: -2 }], good: false },
};

export function hasStatus(ctx: Ctx, id: string): boolean {
  return ctx.gs.player.statuses.some((s) => s.id === id && s.until > ctx.gs.time);
}

export function addStatus(ctx: Ctx, id: string, hours: number): void {
  const until = ctx.gs.time + Math.round(hours * 60);
  const ex = ctx.gs.player.statuses.find((s) => s.id === id);
  if (ex) ex.until = Math.max(ex.until, until);
  else ctx.gs.player.statuses.push({ id, until });
}

export function expireStatuses(ctx: Ctx): string[] {
  const gone = ctx.gs.player.statuses.filter((s) => s.until <= ctx.gs.time).map((s) => s.id);
  ctx.gs.player.statuses = ctx.gs.player.statuses.filter((s) => s.until > ctx.gs.time);
  return gone;
}
