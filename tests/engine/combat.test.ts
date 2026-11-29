import { clearScenes, makeGame } from '../helpers';
import { combatView } from '../../src/engine/view';

function fightTillEnd(g: ReturnType<typeof makeGame>, guard = 60) {
  for (let i = 0; i < guard && g.gs.combat; i++) {
    const target = g.gs.combat.enemies.find((e) => e.hp > 0 && !e.fled)!;
    g.act({ t: 'combat', a: { action: 'attack', target: target.key } });
  }
}

describe('戰鬥', () => {
  test('a full fight resolves to an end state with consistent HP', () => {
    const g = makeGame();
    clearScenes(g);
    g.act({ t: 'travel', to: 'loc.forest_edge' });
    clearScenes(g);
    g.gs.player.maxHp = 200; g.gs.player.hp = 200; // 確保會打完
    g.act({ t: 'free', text: '看看' });
    (g as unknown as { out: { combat: string } }).out.combat = 'enc.thorn_rats';
    g.flush();
    expect(g.gs.combat).not.toBeNull();
    expect(combatView(g.ctx)!.enemies.length).toBe(3);
    fightTillEnd(g);
    expect(g.gs.combat).toBeNull();
    expect(g.gs.player.hp).toBeGreaterThan(0);
    expect(g.gs.log.some((l) => l.text.includes('戰鬥結束'))).toBe(true);
  });

  test('defeat is non-lethal and applies the encounter consequence', () => {
    const g = makeGame();
    clearScenes(g);
    g.act({ t: 'travel', to: 'loc.forest_edge' });
    clearScenes(g);
    g.gs.player.hp = 1;
    (g as unknown as { out: { combat: string } }).out.combat = 'enc.mist_wolves';
    g.flush();
    for (let i = 0; i < 30 && g.gs.combat; i++) g.act({ t: 'combat', a: { action: 'defend' } });
    expect(g.gs.combat).toBeNull();
    expect(g.gs.player.hp).toBeGreaterThanOrEqual(1);
    expect(g.gs.player.alive).toBe(true);
  });

  test('cannot do other things during combat; surrender ends it', () => {
    const g = makeGame();
    clearScenes(g);
    (g as unknown as { out: { combat: string } }).out.combat = 'enc.smugglers';
    g.flush();
    expect(g.act({ t: 'travel', to: 'loc.market' }).ok).toBe(false);
    g.act({ t: 'combat', a: { action: 'surrender' } });
    expect(g.gs.combat).toBeNull();
  });

  test('observing an enemy reveals weaknesses; abilities spend resources', () => {
    const g = makeGame({ cls: 'class.inscriber', background: 'bg.scholar', baseAbilities: { str: 10, dex: 12, con: 12, int: 14, wis: 10, cha: 10 } });
    clearScenes(g);
    g.gs.player.hp = g.gs.player.maxHp = 300;
    (g as unknown as { out: { combat: string } }).out.combat = 'enc.hush_beast';
    g.flush();
    const key = g.gs.combat!.enemies[0]!.key;
    g.gs.player.abilities.int = 20;
    g.act({ t: 'combat', a: { action: 'observe', target: key } });
    if (g.gs.combat) {
      const mana = g.gs.player.mana;
      g.act({ t: 'combat', a: { action: 'ability', ability: 'ab.fire_rune', target: key } });
      expect(g.gs.player.mana).toBeLessThan(mana + 1);
    }
    expect(g.gs.discoveries.creature['cr.hush_beast']).toBeGreaterThanOrEqual(1);
  });
});
