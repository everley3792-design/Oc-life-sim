import type { Ctx } from '../core/context';

export function itemCount(ctx: Ctx, id: string): number {
  return ctx.gs.player.inventory[id] ?? 0;
}

export function addItem(ctx: Ctx, id: string, qty: number): void {
  if (!ctx.db.items.has(id)) throw new Error(`不存在的物品：${id}`);
  if (qty <= 0) return;
  ctx.gs.player.inventory[id] = itemCount(ctx, id) + qty;
}

/** 移除物品；數量不足時不動並回傳 false（物品數量永遠不會變成負數）。 */
export function removeItem(ctx: Ctx, id: string, qty: number): boolean {
  const have = itemCount(ctx, id);
  if (qty <= 0) return true;
  if (have < qty) return false;
  const left = have - qty;
  if (left === 0) {
    delete ctx.gs.player.inventory[id];
    for (const [slot, eq] of Object.entries(ctx.gs.player.equipment)) {
      if (eq === id) ctx.gs.player.equipment[slot as keyof typeof ctx.gs.player.equipment] = null;
    }
  } else ctx.gs.player.inventory[id] = left;
  return true;
}

export function moneyText(c: number): string {
  const silver = Math.floor(c / 100);
  const copper = c % 100;
  if (silver && copper) return `${silver} 銀 ${copper} 銅`;
  if (silver) return `${silver} 銀`;
  return `${copper} 銅`;
}
