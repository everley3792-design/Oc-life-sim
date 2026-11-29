import { abilityMod } from '../../src/engine/core/util';
import { classify, performCheck, successChance } from '../../src/engine/rules/checks';
import { pointCost, validateCreation, POINT_BUDGET } from '../../src/engine/rules/character';
import { rollDice, parseDice } from '../../src/engine/core/rng';
import { gainXp, xpForNext } from '../../src/engine/rules/skills';
import { creation, db, makeGame } from '../helpers';
import { sceneChoices } from '../../src/engine/view';

describe('D20 規則', () => {
  test('ability modifier formula', () => {
    expect([8, 9, 10, 11, 12, 15, 18, 20].map(abilityMod)).toEqual([-1, -1, 0, 0, 1, 2, 4, 5]);
  });

  test('five-tier classification', () => {
    expect(classify(15, 25, 15)).toBe('critSuccess');
    expect(classify(20, 16, 15)).toBe('critSuccess');
    expect(classify(12, 15, 15)).toBe('success');
    expect(classify(10, 13, 15)).toBe('partial');
    expect(classify(8, 10, 15)).toBe('failure');
    expect(classify(1, 4, 15)).toBe('critFailure');
    expect(classify(3, 4, 15)).toBe('critFailure');
    // 天然 20 往上推一級、天然 1 往下推一級
    expect(classify(20, 10, 15)).toBe('partial');
    expect(classify(1, 16, 15)).toBe('partial');
  });

  test('routine checks take 10 without rolling when safe', () => {
    const g = makeGame();
    const before = g.gs.rng;
    const r = performCheck(g.ctx, { ability: 'str', dc: 8, routine: true });
    expect(r.roll).toBeNull();
    expect(r.tier).toBe('success');
    expect(g.gs.rng).toBe(before);
    expect(successChance(g.ctx, { ability: 'str', dc: 8, routine: true })).toBe(1);
  });

  test('situational modifiers apply (fatigue, armour noise)', () => {
    const g = makeGame();
    g.gs.player.needs.energy = 10;
    const r = performCheck(g.ctx, { ability: 'dex', skill: 'skill.stealth', dc: 10, tags: ['stealth'] });
    expect(r.mods.map((m) => m.label)).toEqual(expect.arrayContaining(['極度疲倦', '鎖子甲太吵']));
  });

  test('dice parsing and determinism', () => {
    expect(parseDice('2d6+1')).toEqual({ n: 2, sides: 6, bonus: 1 });
    const a = makeGame({}, 7);
    const b = makeGame({}, 7);
    const ra = Array.from({ length: 20 }, () => rollDice(a.gs, '1d20').total);
    const rb = Array.from({ length: 20 }, () => rollDice(b.gs, '1d20').total);
    expect(ra).toEqual(rb);
    expect(ra.every((x) => x >= 1 && x <= 20)).toBe(true);
  });

  test('skill xp diminishes within a day and ranks cap at 10', () => {
    const g = makeGame();
    const first = gainXp(g.ctx, 'skill.cooking', 20);
    const second = gainXp(g.ctx, 'skill.cooking', 20);
    expect(second).toBeLessThan(first);
    const s = g.gs.player.skills['skill.cooking']!;
    for (let i = 0; i < 2000; i++) { s.usesToday = 0; gainXp(g.ctx, 'skill.cooking', 200); }
    expect(s.rank).toBe(10);
    expect(xpForNext(0)).toBeGreaterThan(0);
  });

  test('a failed check cannot be re-rolled on the same day', () => {
    const g = makeGame();
    g.act({ t: 'choose', id: 'look' });
    g.act({ t: 'object', id: 'obj.tavern_hearth' });
    g.gs.player.abilities.int = 3; // 保證失敗
    g.gs.player.skills['skill.languages']!.rank = 0;
    for (let i = 0; i < 5; i++) {
      g.act({ t: 'choose', id: 'read_carving' });
      if (g.gs.failedChecks['obj:obj.tavern_hearth:read_carving'] !== undefined) break;
    }
    g.act({ t: 'object', id: 'obj.tavern_hearth' });
    const view = sceneChoices(g.ctx).find((c) => c.id === 'read_carving')!;
    expect(view.enabled).toBe(false);
    const again = g.act({ t: 'choose', id: 'read_carving' });
    expect(again.ok).toBe(false);
    expect(again.error).toContain('今天已經試過了');
  });
});

describe('角色創建', () => {
  test('point-buy budget and limits are enforced', () => {
    expect(pointCost(15)).toBe(7);
    expect(pointCost(8)).toBe(-2);
    expect(validateCreation(db(), creation())).toEqual([]);
    const over = creation({ baseAbilities: { str: 15, dex: 15, con: 10, int: 10, wis: 10, cha: 10 } });
    expect(validateCreation(db(), over).join()).toContain('預算');
    expect(POINT_BUDGET).toBe(9);
  });

  test('player characters must be adults for their race; exclusive traits rejected', () => {
    expect(validateCreation(db(), creation({ race: 'race.elf', age: 20 })).join()).toContain('30');
    expect(validateCreation(db(), creation({ age: 16 })).join()).toContain('成年');
    expect(validateCreation(db(), creation({ traits: ['trait.brave', 'trait.timid'] })).join()).toContain('衝突');
    expect(validateCreation(db(), creation({ race: 'race.fenn' })).join()).toContain('亞種');
  });

  test('race, class and background change the starting character', () => {
    const elf = makeGame({ race: 'race.elf', age: 120, cls: 'class.inscriber', background: 'bg.scholar' });
    const p = elf.gs.player;
    expect(p.abilities.dex).toBe(13); // 12 + 精靈敏捷 1
    expect(p.skills['skill.arcana']!.rank).toBe(4); // 刻印師 3 + 學者 1
    expect(p.equipment.weapon).toBe('item.inscribed_staff');
    expect(p.maxMana).toBeGreaterThan(20);
    const vet = makeGame();
    expect(vet.gs.npcs['npc.victor']!.rel.respect).toBeGreaterThan(elf.gs.npcs['npc.victor']!.rel.respect);
  });
});
