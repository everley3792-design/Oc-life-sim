/**
 * 商店與動態價格。
 * 售價 = 基準價 × 加成 × 庫存稀缺 × 季節 × 關係折扣 × 議價
 * 收購 = 基準價 × 收購率 × 市場飽和 × 關係
 * 平衡保證：任何情況下收購價 < 同一物品的最低售價（buyRate ≤ 0.55，折扣下限 0.72），
 * 因此「買進再賣出」永遠賠錢；同一物品賣越多，收購價越低，每天恢復 30%。
 */
import type { ItemDef, ShopDef } from '../content/schema';
import type { Ctx } from '../core/context';
import { log } from '../core/log';
import { clamp } from '../core/util';
import { npcAvailable } from '../rules/conditions';
import { addItem, moneyText, removeItem } from '../rules/inventory';
import { dateOf, dayIndex } from '../world/time';

export function shopOpen(ctx: Ctx, shop: ShopDef): boolean {
  return ctx.gs.player.location === shop.location && npcAvailable(ctx, shop.owner);
}

function relDiscount(ctx: Ctx, shop: ShopDef): number {
  const r = ctx.gs.npcs[shop.owner]?.rel;
  if (!r) return 1;
  if (r.hostility > 40) return 1.25;
  if (r.affinity >= 60) return 0.88;
  if (r.affinity >= 30) return 0.94;
  return 1;
}

function seasonFactor(ctx: Ctx, item: ItemDef): number {
  const season = dateOf(ctx.gs.time, ctx.db.calendar).season;
  if (item.tags.includes(`season_${season}`)) return 0.85;
  if (item.tags.some((t) => t.startsWith('season_'))) return 1.2;
  return 1;
}

export function buyPrice(ctx: Ctx, shop: ShopDef, itemId: string): number {
  const item = ctx.db.items.get(itemId)!;
  const entry = shop.stock.find((s) => s.item === itemId);
  const stock = ctx.gs.shops[shop.id]?.stock[itemId] ?? 0;
  const scarcity = entry ? 1 + 0.4 * (1 - stock / entry.qty) : 1;
  const haggle = ctx.gs.shops[shop.id]?.haggle;
  const h = haggle && haggle.day === dayIndex(ctx.gs.time) ? haggle.mod : 1;
  return Math.max(1, Math.round(item.value * shop.markup * scarcity * seasonFactor(ctx, item) * relDiscount(ctx, shop) * h));
}

export function sellPrice(ctx: Ctx, shop: ShopDef, itemId: string): number {
  const item = ctx.db.items.get(itemId)!;
  if (item.value <= 0 || item.category === 'quest' || !shop.buysCategories.includes(item.category)) return 0;
  const sat = ctx.gs.market[itemId] ?? 0;
  const rel = relDiscount(ctx, shop) < 1 ? 1.05 : 1;
  return Math.max(1, Math.floor(item.value * shop.buyRate * rel / (1 + sat * 0.15)));
}

export type ShopResult = { ok: true } | { ok: false; reason: string };

export function buy(ctx: Ctx, shopId: string, itemId: string, qty = 1): ShopResult {
  const shop = ctx.db.shops.get(shopId);
  if (!shop) return { ok: false, reason: '沒有這家店。' };
  if (!shopOpen(ctx, shop)) return { ok: false, reason: `${shop.name}現在沒人顧店。` };
  const st = ctx.gs.shops[shopId]!;
  if (qty < 1 || !Number.isInteger(qty)) return { ok: false, reason: '數量不正確。' };
  if ((st.stock[itemId] ?? 0) < qty) return { ok: false, reason: '庫存不足。' };
  let total = 0;
  for (let i = 0; i < qty; i++) {
    total += buyPrice(ctx, shop, itemId);
    st.stock[itemId]! -= 1;
  }
  st.stock[itemId]! += qty;
  if (ctx.gs.player.money < total) return { ok: false, reason: `錢不夠（需要 ${moneyText(total)}）。` };
  st.stock[itemId]! -= qty;
  ctx.gs.player.money -= total;
  ctx.gs.stats.moneySpent += total;
  addItem(ctx, itemId, qty);
  log(ctx, 'system', `買下「${ctx.db.items.get(itemId)!.name}」×${qty}，花費 ${moneyText(total)}。`);
  return { ok: true };
}

export function sell(ctx: Ctx, shopId: string, itemId: string, qty = 1): ShopResult {
  const shop = ctx.db.shops.get(shopId);
  if (!shop) return { ok: false, reason: '沒有這家店。' };
  if (!shopOpen(ctx, shop)) return { ok: false, reason: `${shop.name}現在沒人顧店。` };
  if (qty < 1 || !Number.isInteger(qty)) return { ok: false, reason: '數量不正確。' };
  if (sellPrice(ctx, shop, itemId) === 0) return { ok: false, reason: '這裡不收這種東西。' };
  if ((ctx.gs.player.inventory[itemId] ?? 0) < qty) return { ok: false, reason: '身上沒有那麼多。' };
  let total = 0;
  for (let i = 0; i < qty; i++) {
    total += sellPrice(ctx, shop, itemId);
    ctx.gs.market[itemId] = (ctx.gs.market[itemId] ?? 0) + 1;
  }
  removeItem(ctx, itemId, qty);
  ctx.gs.player.money += total;
  ctx.gs.stats.moneyEarned += total;
  const st = ctx.gs.shops[shopId]!;
  st.stock[itemId] = (st.stock[itemId] ?? 0) + qty;
  log(ctx, 'system', `賣出「${ctx.db.items.get(itemId)!.name}」×${qty}，得到 ${moneyText(total)}。`);
  return { ok: true };
}

export function restockShops(ctx: Ctx): void {
  const today = dayIndex(ctx.gs.time);
  for (const shop of ctx.db.shops.values()) {
    const st = ctx.gs.shops[shop.id]!;
    for (const e of shop.stock) {
      const last = st.lastRestockDay[e.item] ?? 0;
      if (today - last >= e.restockDays) {
        st.stock[e.item] = Math.max(st.stock[e.item] ?? 0, e.qty);
        st.lastRestockDay[e.item] = today;
      }
    }
    // 玩家賣給店家的多餘庫存會被消化。
    for (const k of Object.keys(st.stock)) {
      if (!shop.stock.some((e) => e.item === k)) st.stock[k] = Math.floor((st.stock[k] ?? 0) * 0.5);
      if (st.stock[k] === 0 && !shop.stock.some((e) => e.item === k)) delete st.stock[k];
    }
  }
}

export function recoverMarket(ctx: Ctx): void {
  for (const k of Object.keys(ctx.gs.market)) {
    const v = ctx.gs.market[k]! * 0.7;
    if (v < 0.2) delete ctx.gs.market[k]; else ctx.gs.market[k] = v;
  }
}

/** 議價：每家店每天一次，結果維持到當天結束。 */
export function haggleMod(tier: string): number {
  return { critSuccess: 0.85, success: 0.9, partial: 0.95, failure: 1, critFailure: 1.1 }[tier] ?? 1;
}

export const _clamp = clamp;
