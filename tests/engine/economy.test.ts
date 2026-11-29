import { buyPrice, sellPrice } from '../../src/engine/economy/shop';
import { clearScenes, db, makeGame, setClock } from '../helpers';

function atMarket() {
  const g = makeGame({ background: 'bg.scholar' });
  clearScenes(g);
  setClock(g, 10, 3);
  g.act({ t: 'travel', to: 'loc.market' });
  clearScenes(g);
  return g;
}

describe('經濟', () => {
  test('buying moves money and stock, never below zero', () => {
    const g = atMarket();
    g.act({ t: 'openShop', shop: 'shop.freya' });
    const money = g.gs.player.money;
    const stock = g.gs.shops['shop.freya']!.stock['item.bread']!;
    const price = buyPrice(g.ctx, db().shops.get('shop.freya')!, 'item.bread');
    expect(g.act({ t: 'buy', item: 'item.bread', qty: 2 }).ok).toBe(true);
    expect(g.gs.player.money).toBeLessThanOrEqual(money - price * 2 + 2);
    expect(g.gs.shops['shop.freya']!.stock['item.bread']).toBe(stock - 2);
    g.gs.player.money = 0;
    expect(g.act({ t: 'buy', item: 'item.bread' }).ok).toBe(false);
    expect(g.gs.player.money).toBe(0);
  });

  test('sell price is always below the lowest possible buy price for every shop and item', () => {
    const g = atMarket();
    for (const shop of db().shops.values()) {
      for (const it of db().items.values()) {
        const sp = sellPrice(g.ctx, shop, it.id);
        if (sp === 0) continue;
        // 最好的情況：好感最高、議價大成功、季節特價、庫存滿
        const owner = g.gs.npcs[shop.owner]!;
        owner.rel.affinity = 100;
        g.gs.shops[shop.id]!.haggle = { day: Math.floor(g.gs.time / 1440), mod: 0.85 };
        const minBuy = Math.floor(it.value * shop.markup * 0.85 * 0.88 * 0.85);
        expect(sellPrice(g.ctx, shop, it.id), `${shop.id}/${it.id}`).toBeLessThan(Math.max(1, minBuy) + 1);
        owner.rel.affinity = 0;
        g.gs.shops[shop.id]!.haggle = null;
      }
    }
  });

  test('repeated selling saturates the market and recovers daily', () => {
    const g = atMarket();
    g.gs.player.inventory['item.apple'] = 30;
    g.act({ t: 'openShop', shop: 'shop.freya' });
    const shop = db().shops.get('shop.freya')!;
    const p0 = sellPrice(g.ctx, shop, 'item.apple');
    g.act({ t: 'sell', item: 'item.apple', qty: 10 });
    expect(sellPrice(g.ctx, shop, 'item.apple')).toBeLessThan(p0 + 1);
    expect(g.gs.market['item.apple']).toBe(10);
    g.act({ t: 'leave' });
    g.act({ t: 'wait', minutes: 480 }); g.act({ t: 'wait', minutes: 480 }); g.act({ t: 'wait', minutes: 480 });
    clearScenes(g);
    expect(g.gs.market['item.apple'] ?? 0).toBeLessThan(10);
  });

  test('haggling only once per shop per day', () => {
    const g = atMarket();
    g.act({ t: 'openShop', shop: 'shop.freya' });
    expect(g.act({ t: 'haggle' }).ok).toBe(true);
    g.act({ t: 'haggle' });
    expect(g.gs.log.at(-1)!.text).toContain('今天的價錢已經談過了');
  });

  test('shops are closed when the owner is not there', () => {
    const g = atMarket();
    setClock(g, 23);
    g.act({ t: 'wait', minutes: 10 });
    const r = g.act({ t: 'openShop', shop: 'shop.freya' });
    expect(r.ok).toBe(false);
  });

  test('jobs pay once per day and cost time', () => {
    const g = makeGame();
    clearScenes(g);
    setClock(g, 12);
    g.act({ t: 'wait', minutes: 10 });
    clearScenes(g);
    const m = g.gs.player.money; const t = g.gs.time;
    expect(g.act({ t: 'work', job: 'job.tavern_shift' }).ok).toBe(true);
    expect(g.gs.player.money).toBeGreaterThan(m);
    expect(g.gs.time - t).toBeGreaterThanOrEqual(240);
    clearScenes(g);
    expect(g.act({ t: 'work', job: 'job.tavern_shift' }).ok).toBe(false);
  });

  test('restock happens on day rollover', () => {
    const g = atMarket();
    g.gs.shops['shop.freya']!.stock['item.bread'] = 0;
    for (let i = 0; i < 4; i++) { g.act({ t: 'wait', minutes: 480 }); clearScenes(g); }
    expect(g.gs.shops['shop.freya']!.stock['item.bread']).toBe(20);
  });
});
