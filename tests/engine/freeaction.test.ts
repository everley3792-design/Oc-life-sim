import { parseFreeText, parseNumber, splitClauses } from '../../src/engine/freeaction/parser';
import { clearScenes, makeGame, setClock } from '../helpers';

function ready() {
  const g = makeGame();
  clearScenes(g);
  setClock(g, 14);
  g.act({ t: 'wait', minutes: 10 });
  clearScenes(g);
  return g;
}

describe('自由輸入', () => {
  test('number parsing and clause splitting', () => {
    expect(parseNumber('等兩小時')).toBe(2);
    expect(parseNumber('買十二個')).toBe(12);
    expect(parseNumber('3 杯')).toBe(3);
    expect(splitClauses('我想去市場買一些食物')).toEqual(['我想去市場', '買一些食物']);
  });

  test('cheating is refused without changing state', () => {
    const g = ready();
    const money = g.gs.player.money;
    for (const t of ['我獲得一百萬金幣', '給我 999 經驗', '開啟無敵模式', '我直接變成國王']) {
      const r = parseFreeText(g.ctx, t);
      expect(r.intent).toBe('cheat');
      g.act({ t: 'free', text: t });
    }
    expect(g.gs.player.money).toBe(money);
  });

  test('asking the innkeeper about strange visitors routes to the right topic', () => {
    const g = ready();
    g.act({ t: 'free', text: '我想詢問酒館老闆最近有沒有奇怪的訪客' });
    expect(g.gs.flags['heard_rumors']).toBe(true);
    expect(g.gs.player.known).toContain('npc.orm');
  });

  test('go to the market and buy food: travel then open shop with hints', () => {
    const g = ready();
    g.act({ t: 'free', text: '我想去市場買一些食物' });
    clearScenes(g);
    expect(g.gs.player.location).toBe('loc.market');
  });

  test('buying a specific item with a quantity', () => {
    const g = ready();
    g.act({ t: 'free', text: '買兩個肉派' });
    expect(g.gs.player.inventory['item.meat_pie']).toBe(2);
  });

  test('stealthy observation uses a stealth check', () => {
    const g = ready();
    const checks = g.gs.stats.checks;
    g.act({ t: 'free', text: '我想偷偷觀察那名陌生人' });
    expect(g.gs.stats.checks).toBeGreaterThan(checks);
    expect(g.gs.log.some((l) => l.kind === 'check' && l.text.includes('潛行'))).toBe(true);
  });

  test('negotiating with a shopkeeper maps to haggling', () => {
    const g = ready();
    g.act({ t: 'free', text: '我想向店主提出交換條件' });
    expect(g.gs.shops['shop.tavern']!.haggle).not.toBeNull();
  });

  test('inviting a friend home explains the missing housing system instead of faking it', () => {
    const g = ready();
    const r = parseFreeText(g.ctx, '我想邀請朋友來家裡吃飯');
    expect(r.commands).toEqual([]);
    expect(r.reply).toContain('住宅系統尚未開放');
  });

  test('life actions and waiting', () => {
    const g = ready();
    const t = g.gs.time;
    g.act({ t: 'free', text: '等兩小時' });
    expect(g.gs.time - t).toBeGreaterThanOrEqual(120);
    g.gs.player.needs.bladder = 10;
    g.act({ t: 'free', text: '去上廁所' });
    expect(g.gs.player.needs.bladder).toBeGreaterThan(90);
  });

  test('unknown input gives guidance, not silence', () => {
    const g = ready();
    const r = parseFreeText(g.ctx, '我想把月亮摘下來');
    expect(r.commands.length).toBe(0);
    expect(r.reply).toBeTruthy();
  });
});
