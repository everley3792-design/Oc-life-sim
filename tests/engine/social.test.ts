import { adjustRel, canRomance, relationLabel } from '../../src/engine/npc/relations';
import { addMemory, decayMemories } from '../../src/engine/npc/memory';
import { MEMORY_LIMIT_PER_NPC } from '../../src/engine/state';
import { clearScenes, makeGame, setClock } from '../helpers';

describe('NPC 社交', () => {
  test('relationship values stay inside their ranges and growth diminishes', () => {
    const g = makeGame();
    const deltas: number[] = [];
    for (let i = 0; i < 200; i++) deltas.push(adjustRel(g.ctx, 'npc.orm', 'affinity', 10));
    const r = g.gs.npcs['npc.orm']!.rel;
    expect(r.affinity).toBeLessThanOrEqual(100);
    expect(deltas[0]!).toBeGreaterThan(deltas[50]!);
    for (let i = 0; i < 50; i++) adjustRel(g.ctx, 'npc.orm', 'trust', -30);
    expect(r.trust).toBe(-100);
    for (let i = 0; i < 50; i++) adjustRel(g.ctx, 'npc.orm', 'hostility', -30);
    expect(r.hostility).toBe(0);
  });

  test('romance is hard-gated: minors and non-romanceable NPCs never gain romance', () => {
    const g = makeGame();
    expect(canRomance(g.ctx, 'npc.milo')).toBe(false);
    expect(adjustRel(g.ctx, 'npc.milo', 'romance', 50)).toBe(0);
    expect(adjustRel(g.ctx, 'npc.orm', 'romance', 50)).toBe(0);
    expect(canRomance(g.ctx, 'npc.lila')).toBe(true);
    expect(adjustRel(g.ctx, 'npc.lila', 'romance', 10)).toBeGreaterThan(0);
  });

  test('memories are layered: trivial ones fade, important ones persist, size is capped', () => {
    const g = makeGame();
    addMemory(g.ctx, 'npc.orm', 'small', 1, 1, 'x');
    addMemory(g.ctx, 'npc.orm', 'big', 5, 5, 'y');
    g.gs.time += 10 * 1440;
    decayMemories(g.ctx);
    const tags = g.gs.npcs['npc.orm']!.memories.map((m) => m.tag);
    expect(tags).toContain('big');
    expect(tags).not.toContain('small');
    for (let i = 0; i < 60; i++) addMemory(g.ctx, 'npc.orm', `m${i}`, 2, 0);
    expect(g.gs.npcs['npc.orm']!.memories.length).toBe(MEMORY_LIMIT_PER_NPC);
    expect(g.gs.npcs['npc.orm']!.memories.some((m) => m.tag === 'big')).toBe(true);
  });

  test('talking introduces the NPC, small talk diminishes within a day', () => {
    const g = makeGame();
    clearScenes(g);
    setClock(g, 14);
    g.act({ t: 'wait', minutes: 10 });
    clearScenes(g);
    expect(g.act({ t: 'talk', npc: 'npc.orm' }).ok).toBe(true);
    expect(g.gs.player.known).toContain('npc.orm');
    const f0 = g.gs.npcs['npc.orm']!.rel.familiarity;
    g.act({ t: 'smalltalk' });
    const f1 = g.gs.npcs['npc.orm']!.rel.familiarity;
    g.act({ t: 'smalltalk' }); g.act({ t: 'smalltalk' }); g.act({ t: 'smalltalk' });
    const f4 = g.gs.npcs['npc.orm']!.rel.familiarity;
    expect(f1 - f0).toBeGreaterThan(f4 - f1);
    expect(relationLabel(g.ctx, 'npc.orm')).not.toBe('');
  });

  test('gifts respect preferences and are limited to one per day', () => {
    const g = makeGame();
    clearScenes(g);
    setClock(g, 14);
    g.act({ t: 'wait', minutes: 10 });
    clearScenes(g);
    g.gs.player.inventory['item.mead'] = 2;
    const a0 = g.gs.npcs['npc.orm']!.rel.affinity;
    g.act({ t: 'gift', npc: 'npc.orm', item: 'item.mead' });
    const a1 = g.gs.npcs['npc.orm']!.rel.affinity;
    expect(a1 - a0).toBeGreaterThan(5); // 最愛
    g.act({ t: 'gift', npc: 'npc.orm', item: 'item.mead' });
    expect(g.gs.npcs['npc.orm']!.rel.affinity).toBe(a1);
    expect(g.gs.player.inventory['item.mead']).toBe(1);
    expect(g.gs.npcs['npc.orm']!.memories.some((m) => m.tag === 'gift_mead')).toBe(true);
  });

  test('trust-gated topics refuse until trust is earned', () => {
    const g = makeGame();
    clearScenes(g);
    setClock(g, 14);
    g.act({ t: 'wait', minutes: 10 });
    clearScenes(g);
    g.act({ t: 'talk', npc: 'npc.orm' });
    g.act({ t: 'topic', id: 'debt' });
    expect(g.gs.quests['q.orm_debt']).toBeUndefined();
    g.gs.npcs['npc.orm']!.rel.trust = 30;
    g.act({ t: 'topic', id: 'debt' });
    expect(g.gs.quests['q.orm_debt']?.status).toBe('active');
  });
});
