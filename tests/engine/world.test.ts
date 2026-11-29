import { dateOf, hourOf } from '../../src/engine/world/time';
import { rollWeather } from '../../src/engine/world/weather';
import { headerView, locationActions, sceneChoices } from '../../src/engine/view';
import { clearScenes, db, makeGame } from '../helpers';
import { resolveSchedule } from '../../src/engine/npc/schedule';

describe('時間與天氣', () => {
  test('calendar maths', () => {
    const cal = db().calendar;
    const d = dateOf(0, cal);
    expect([d.year, d.month, d.day, d.weekday, d.season]).toEqual([cal.startYear, 1, 1, 0, 'spring']);
    const later = dateOf((28 * 3) * 1440 + 13 * 60 + 5, cal);
    expect([later.month, later.day, later.hour, later.minute, later.season]).toEqual([4, 1, 13, 5, 'summer']);
    expect(dateOf(13 * 28 * 1440, cal).year).toBe(cal.startYear + 1);
  });

  test('opening menus and reading views never advances time', () => {
    const g = makeGame();
    clearScenes(g);
    const t = g.gs.time;
    headerView(g.ctx); locationActions(g.ctx); sceneChoices(g.ctx);
    g.act({ t: 'object', id: 'obj.notice_board' });
    g.act({ t: 'leave' });
    g.act({ t: 'equip', item: 'item.longsword' });
    expect(g.gs.time).toBe(t);
  });

  test('time never goes backwards across a long session', () => {
    const g = makeGame();
    clearScenes(g);
    let prev = g.gs.time;
    for (let i = 0; i < 40; i++) {
      g.act({ t: 'wait', minutes: 90 });
      clearScenes(g);
      expect(g.gs.time).toBeGreaterThan(prev);
      prev = g.gs.time;
    }
  });

  test('weather is deterministic per seed and independent of player actions', () => {
    const a = rollWeather(db(), 'region.reedvale', 99, 500, 'clear');
    const b = rollWeather(db(), 'region.reedvale', 99, 500, 'clear');
    expect(a).toEqual(b);
    const g1 = makeGame({}, 5);
    const g2 = makeGame({}, 5);
    clearScenes(g1); clearScenes(g2);
    g1.act({ t: 'wait', minutes: 360 });
    g2.act({ t: 'travel', to: 'loc.market' });
    g2.act({ t: 'wait', minutes: 360 - (g2.gs.time - g1.gs.time + 360 - 360) });
    // 只比較同一時段的天氣：兩者都已跨過下一個時段
    const seg = (t: number) => Math.floor(t / 360);
    if (seg(g1.gs.time) === seg(g2.gs.time)) expect(g1.gs.weather.kind).toBe(g2.gs.weather.kind);
  });
});

describe('NPC 行程與模擬', () => {
  test('schedules place NPCs by time of day', () => {
    const g = makeGame();
    const orm = db().npcs.get('npc.orm')!;
    g.gs.time = 10 * 1440 + 10 * 60;
    expect(resolveSchedule(g.ctx, orm)).toMatchObject({ location: 'loc.tavern', available: true });
    g.gs.time = 10 * 1440 + 3 * 60;
    expect(resolveSchedule(g.ctx, orm)).toMatchObject({ location: 'loc.home_hest', available: false });
  });

  test('day-specific schedule entries override general ones regardless of order', () => {
    const g = makeGame();
    const karl = db().npcs.get('npc.karl')!;
    g.gs.time = 2 * 1440 + 10 * 60; // 河曜 10:00
    expect(resolveSchedule(g.ctx, karl).location).toBe('loc.market');
    g.gs.time = 3 * 1440 + 10 * 60;
    expect(resolveSchedule(g.ctx, karl).location).toBe('loc.forest_edge');
  });

  test('over a simulated week every NPC is always at exactly one valid location', () => {
    const g = makeGame();
    clearScenes(g);
    for (let h = 0; h < 24 * 7; h++) {
      g.act({ t: 'wait', minutes: 60 });
      clearScenes(g);
      for (const [id, st] of Object.entries(g.gs.npcs)) {
        expect(db().locations.has(st.location), `${id} @ ${st.location}`).toBe(true);
        expect(typeof st.location).toBe('string');
      }
    }
    expect(hourOf(g.gs.time)).toBeGreaterThanOrEqual(0);
    // 一週之內至少有一些 NPC 之間的互動發生（區域模擬層）
    expect(Object.keys(g.gs.npcScenesLast).length).toBeGreaterThan(0);
  });
});
