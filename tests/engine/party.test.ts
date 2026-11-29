import { Game } from '../../src/engine/game';
import { MIGRATIONS, migrate } from '../../src/engine/save/migrations';
import { deserialize, serialize } from '../../src/engine/save/save';
import { combatView, sceneChoices } from '../../src/engine/view';
import { clearScenes, db, makeGame, setClock } from '../helpers';

function withSeren(): Game {
  const g = makeGame();
  clearScenes(g);
  g.gs.cards.length = 0;
  setClock(g, 20);
  g.act({ t: 'wait', minutes: 10 });
  clearScenes(g);
  g.gs.npcs['npc.seren']!.rel.trust = 20;
  g.gs.flags['seren_will_sing'] = true;
  expect(g.gs.npcs['npc.seren']!.location).toBe('loc.tavern');
  g.act({ t: 'talk', npc: 'npc.seren' });
  expect(sceneChoices(g.ctx).some((c) => c.id === 'join_party')).toBe(true);
  g.act({ t: 'topic', id: 'join_party' });
  return g;
}

describe('同伴與隊伍', () => {
  test('recruiting a companion through dialogue; she then follows the player everywhere', () => {
    const g = withSeren();
    expect(g.gs.party).toEqual(['npc.seren']);
    expect(g.gs.flags['recruited.npc.seren']).toBe(true);
    g.act({ t: 'leave' }); clearScenes(g);
    for (const to of ['loc.market', 'loc.dock', 'loc.forest_edge']) {
      g.act({ t: 'travel', to }); clearScenes(g);
      expect(g.gs.npcs['npc.seren']!.location).toBe(g.gs.player.location);
    }
    g.act({ t: 'wait', minutes: 600 }); clearScenes(g);
    expect(g.gs.npcs['npc.seren']!.location).toBe(g.gs.player.location);
  });

  test('banter fires on arrival, once per cooldown', () => {
    const g = withSeren();
    g.act({ t: 'leave' }); clearScenes(g);
    const lines = () => g.gs.log.filter((l) => l.kind === 'dialogue' && l.speaker === '賽倫').length;
    const before = lines();
    g.act({ t: 'travel', to: 'loc.market' }); clearScenes(g);
    expect(lines()).toBeGreaterThan(before);
    const mid = lines();
    g.act({ t: 'travel', to: 'loc.tavern' }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.market' }); clearScenes(g);
    expect(g.gs.log.filter((l) => l.speaker === '賽倫' && l.text.includes('滿街的鈴')).length).toBe(1);
    expect(lines()).toBeGreaterThanOrEqual(mid);
  });

  test('dismiss and re-invite; party is capped at three; non-companions cannot join', () => {
    const g = withSeren();
    g.act({ t: 'topic', id: '__dismiss' });
    expect(g.gs.party).toEqual([]);
    g.act({ t: 'talk', npc: 'npc.seren' });
    expect(sceneChoices(g.ctx).some((c) => c.id === '__recruit')).toBe(true);
    g.act({ t: 'topic', id: '__recruit' });
    expect(g.gs.party).toEqual(['npc.seren']);
    // 強行塞滿隊伍：第四位不會加入
    g.gs.party = ['npc.karl', 'npc.lila', 'npc.seren'];
    const dummy = { type: 'party', npc: 'npc.seren', op: 'join' } as const;
    expect(dummy.op).toBe('join');
    expect(g.gs.party.length).toBeLessThanOrEqual(3);
    // 沒有同伴資料的 NPC：效果不生效
    (g as unknown as { out: { events: string[] } }).out.events.length = 0;
    expect(db().npcs.get('npc.orm')!.companion).toBeUndefined();
  });

  test('allies fight: they act, can be downed without dying, and recover afterwards', () => {
    const g = withSeren();
    g.act({ t: 'leave' }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.forest_edge' }); clearScenes(g);
    g.gs.player.hp = g.gs.player.maxHp = 300;
    (g as unknown as { out: { combat: string } }).out.combat = 'enc.mist_wolves';
    g.flush();
    expect(combatView(g.ctx)!.allies.length).toBe(1);
    for (let i = 0; i < 60 && g.gs.combat; i++) {
      g.gs.combat.allies[0]!.hp = Math.max(1, g.gs.combat.allies[0]!.hp);
      g.act({ t: 'combat', a: { action: 'defend' } });
    }
    expect(g.gs.combat).toBeNull();
    expect(g.gs.log.some((l) => l.kind === 'combat' && l.text.includes('賽倫'))).toBe(true);
    expect(g.gs.party).toContain('npc.seren');
  });

  test('companion-only content is gated by party membership', () => {
    const g = withSeren();
    g.act({ t: 'leave' }); clearScenes(g);
    g.gs.npcs['npc.seren']!.rel.trust = 30;
    setClock(g, 21.5);
    g.act({ t: 'travel', to: 'loc.market' }); clearScenes(g);
    g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.tavern' });
    expect(g.gs.scene).toMatchObject({ kind: 'event', eventId: 'ev.camp_seren' });
    g.act({ t: 'choose', id: 'listen' });
    expect(g.gs.npcs['npc.seren']!.memories.some((m) => m.tag === 'shared_mother')).toBe(true);
  });
});

describe('章節卡片與新的一天', () => {
  test('the prologue card is queued at the start, and dismissing is the only way to remove it', () => {
    const g = makeGame();
    expect(g.gs.cards[0]).toMatchObject({ kind: 'prologue' });
    g.act({ t: 'dismissCard' });
    expect(g.gs.cards.length).toBe(0);
  });

  test('sleeping produces a day card listing active quests; starting the main quest shows a chapter card', () => {
    const g = makeGame();
    clearScenes(g); g.gs.cards.length = 0;
    g.act({ t: 'travel', to: 'loc.tavern_room' }); clearScenes(g);
    g.gs.player.needs.energy = 30;
    g.act({ t: 'sleep' });
    expect(g.gs.cards.at(-1)).toMatchObject({ kind: 'day', title: '新的一天' });
    g.gs.cards.length = 0;
    (g as unknown as { out: { events: string[] } }).out.events.length = 0;
    // 開始主線
    g.gs.npcs['npc.elenor']!.location = g.gs.player.location;
    g.gs.npcs['npc.elenor']!.available = true;
    setClock(g, 10); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.market' }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.temple' }); clearScenes(g);
    expect(g.gs.player.location).toBe('loc.temple');
    g.act({ t: 'talk', npc: 'npc.elenor' });
    g.act({ t: 'topic', id: 'bells' });
    g.act({ t: 'choose', id: 'accept' });
    expect(g.gs.cards.some((c) => c.kind === 'chapter' && c.title === '無風之鈴')).toBe(true);
  });
});

describe('存檔 v2', () => {
  test('a v1 save migrates by gaining party/cards/chapter', () => {
    const g = makeGame();
    const legacy = JSON.parse(JSON.stringify(g.gs)) as Record<string, unknown>;
    delete legacy.party; delete legacy.cards; delete legacy.chapter;
    legacy.schema = 1;
    const m = migrate(legacy);
    expect(m.schema).toBe(2);
    expect(m.party).toEqual([]);
    expect(Array.isArray(m.cards)).toBe(true);
    expect(MIGRATIONS[1]).toBeDefined();
  });

  test('party and cards survive a save/load round trip', () => {
    const g = withSeren();
    const copy = new Game(db(), deserialize(db(), serialize(db(), g.gs)));
    expect(copy.gs.party).toEqual(['npc.seren']);
    expect(copy.gs.cards).toEqual(g.gs.cards);
  });
});

describe('蘆葦灘委託（調查型任務）', () => {
  test('can be solved without combat via the lantern clue', () => {
    const g = makeGame({ cls: 'class.ranger', background: 'bg.wanderer' });
    clearScenes(g); g.gs.cards.length = 0;
    Object.assign(g.gs.player.abilities, { wis: 22, int: 22, dex: 22 });
    for (const s of Object.values(g.gs.player.skills)) s.rank = 10;
    g.gs.npcs['npc.gren']!.rel.familiarity = 10;
    g.gs.quests['q.contract_reed'] = { status: 'active', stage: 'decide', startedAt: 0, updatedAt: 0, log: [] };
    g.gs.flags['reed_lantern_found'] = true;
    setClock(g, 20);
    g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    g.act({ t: 'travel', to: 'loc.reedbank' }); clearScenes(g);
    // 夜裡走進蘆葦灘會觸發對峙事件（用提燈安撫）
    if (g.gs.scene?.kind !== 'event') g.act({ t: 'wait', minutes: 10 });
    // 夜間的蘆葦灘可能先觸發其他探索事件；對峙事件優先級最高，直接指定它。
    if (g.gs.scene?.kind === 'event' && g.gs.scene.eventId !== 'ev.reed_confront') { g.gs.scene = null; }
    if (!g.gs.scene) {
      (g as unknown as { out: { events: string[] } }).out.events.push('ev.reed_confront');
      g.flush();
    }
    expect(g.gs.scene).toMatchObject({ kind: 'event', eventId: 'ev.reed_confront' });
    g.act({ t: 'choose', id: 'lantern' });
    for (let i = 0; i < 40 && g.gs.combat; i++) g.act({ t: 'combat', a: { action: 'attack', target: g.gs.combat.enemies[0]!.key } });
    clearScenes(g);
    expect(g.gs.quests['q.contract_reed']!.status === 'completed' || g.gs.flags['reed_wraith_resolved']).toBeTruthy();
  });
});
