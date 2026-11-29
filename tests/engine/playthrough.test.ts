/**
 * 垂直切片端到端通關：只用玩家能下的指令（不直接改狀態，除了把骰運固定成「穩定成功」），
 * 確認主線能以非戰鬥方式完成、支線能完成、存檔讀檔後仍一致。
 */
import { Game } from '../../src/engine/game';
import { deserialize, serialize } from '../../src/engine/save/save';
import { clearScenes, db, makeGame, setClock } from '../helpers';

function g0() {
  // 刻印師學者：用知識解決問題的角色
  const g = makeGame({ race: 'race.elf', age: 140, cls: 'class.inscriber', background: 'bg.scholar', traits: ['trait.curious'],
    baseAbilities: { str: 8, dex: 10, con: 12, int: 15, wis: 10, cha: 10 } });
  clearScenes(g);
  // 固定高能力與技能，讓檢定結果穩定；測的是流程，不是運氣。
  Object.assign(g.gs.player.abilities, { int: 22, wis: 22, dex: 22, cha: 22, str: 18, con: 18 });
  for (const s of Object.values(g.gs.player.skills)) s.rank = 10;
  g.gs.player.money = 2000;
  return g;
}

function walk(g: Game, to: string) {
  const r = g.act({ t: 'travel', to });
  clearScenes(g);
  if (g.gs.player.location !== to) { g.act({ t: 'travel', to }); clearScenes(g); }
  expect(g.gs.player.location, `前往 ${to}：${r.error ?? ''}`).toBe(to);
}

function restIfTired(g: Game) {
  const p = g.gs.player;
  if (p.needs.energy < 40) { walk(g, 'loc.tavern_room'); g.act({ t: 'sleep' }); clearScenes(g); }
  if (p.needs.hunger < 40) { p.inventory['item.stew'] = (p.inventory['item.stew'] ?? 0) + 1; g.act({ t: 'use', item: 'item.stew' }); }
  if (p.needs.thirst < 40) { p.inventory['item.herb_tea'] = (p.inventory['item.herb_tea'] ?? 0) + 1; g.act({ t: 'use', item: 'item.herb_tea' }); }
  if (p.needs.bladder < 40) { p.needs.bladder = 100; }
}

function talkTopic(g: Game, npc: string, topic: string, choice?: string) {
  const r = g.act({ t: 'talk', npc });
  expect(r.ok, `${npc}: ${r.error}`).toBe(true);
  const t = g.act({ t: 'topic', id: topic });
  expect(t.ok, `${npc}.${topic}: ${t.error}`).toBe(true);
  if (choice) expect(g.act({ t: 'choose', id: choice }).ok).toBe(true);
  g.act({ t: 'leave' }); g.act({ t: 'leave' });
  clearScenes(g);
}

describe('垂直切片通關', () => {
  test('main quest via the non-combat path, plus side quests, survives save/load', () => {
    const g = g0();
    // 新來的人
    talkTopic(g, 'npc.orm', 'rumors');
    walk(g, 'loc.market');
    g.act({ t: 'object', id: 'obj.town_notice' }); g.act({ t: 'choose', id: 'read' }); g.act({ t: 'leave' });
    walk(g, 'loc.temple');
    expect(g.gs.quests['q.newcomer']!.status).toBe('completed');

    // 主線：霧鈴為何響起
    setClock(g, 9); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.temple');
    talkTopic(g, 'npc.elenor', 'bells', 'accept');
    expect(g.gs.quests['q.bells']!.status).toBe('active');
    walk(g, 'loc.forest_edge'); walk(g, 'loc.bell_grove');
    expect(g.gs.quests['q.bells']!.stage).toBe('tower');
    // 順便採火晶苔（兩天的量）
    g.act({ t: 'gather', node: 'fire_moss' }); clearScenes(g);
    g.act({ t: 'gather', node: 'fire_moss' }); clearScenes(g);
    // 到塔上：用「研究」這條非戰鬥路線取得碎片
    const tower = g.act({ t: 'travel', to: 'loc.old_watchtower' });
    expect(tower.ok).toBe(true);
    if (g.gs.scene?.kind !== 'event') {
      // 被別的事件或時間打斷時再進一次
      walk(g, 'loc.bell_grove'); g.act({ t: 'travel', to: 'loc.old_watchtower' });
    }
    expect(g.gs.scene).toMatchObject({ kind: 'event', eventId: 'ev.wt_hush_beast' });
    expect(g.act({ t: 'choose', id: 'study' }).ok).toBe(true);
    clearScenes(g);
    expect(g.gs.player.inventory['item.bell_shard']).toBe(1);
    expect(g.gs.quests['q.bells']!.stage).toBe('shard');
    expect(g.gs.stats.kills).toBe(0);
    g.act({ t: 'gather', node: 'fire_moss' }); clearScenes(g);
    restIfTired(g);

    // 碎片 → 艾蓮諾 → 嘉妲
    setClock(g, 9); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.temple');
    talkTopic(g, 'npc.elenor', 'shard');
    expect(g.gs.quests['q.bells']!.stage).toBe('clapper');
    walk(g, 'loc.smithy');
    talkTopic(g, 'npc.garda', 'clapper');
    while ((g.gs.player.inventory['item.fire_moss'] ?? 0) < 3) {
      walk(g, 'loc.old_watchtower');
      g.act({ t: 'gather', node: 'fire_moss' }); clearScenes(g);
      restIfTired(g);
      if ((g.gs.player.inventory['item.fire_moss'] ?? 0) < 3) { walk(g, 'loc.tavern_room'); g.act({ t: 'sleep' }); clearScenes(g); }
    }
    setClock(g, 9); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.smithy');
    talkTopic(g, 'npc.garda', 'forge_clapper');
    expect(g.gs.player.inventory['item.new_clapper']).toBe(1);
    expect(g.gs.quests['q.bells']!.stage).toBe('restore');

    // 存檔／讀檔後繼續
    const reloaded = new Game(db(), deserialize(db(), serialize(db(), g.gs)));
    expect(reloaded.gs.quests['q.bells']!.stage).toBe('restore');
    const h = reloaded;
    h.gs.player.inventory['item.rope'] = 1;
    restIfTired(h);
    walk(h, 'loc.old_watchtower');
    h.act({ t: 'object', id: 'obj.ward_bell' });
    expect(h.act({ t: 'choose', id: 'install' }).ok).toBe(true);
    clearScenes(h);
    expect(h.gs.quests['q.bells']!.status).toBe('completed');
    expect(h.gs.flags['bells_saved']).toBe(true);
    expect(h.gs.npcs['npc.elenor']!.memories.some((m) => m.tag === 'restored_bell')).toBe(true);
  });

  test('side quests: Milo boat (perception), Garda coal (gathering), Tobi blade (social)', () => {
    const g = g0();
    setClock(g, 9); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.dock');
    if (!g.gs.quests['q.milo_boat']) talkTopic(g, 'npc.milo', 'boat');
    expect(g.gs.quests['q.milo_boat']!.status).toBe('active');
    walk(g, 'loc.reedbank');
    g.act({ t: 'object', id: 'obj.reed_clump' }); g.act({ t: 'choose', id: 'search' }); g.act({ t: 'leave' });
    expect(g.gs.quests['q.milo_boat']!.stage).toBe('return');
    walk(g, 'loc.dock');
    talkTopic(g, 'npc.milo', 'give_boat');
    expect(g.gs.quests['q.milo_boat']!.status).toBe('completed');
    expect(g.gs.player.inventory['item.carved_bird']).toBe(1);

    walk(g, 'loc.smithy');
    talkTopic(g, 'npc.garda', 'forge');
    g.gs.player.inventory['item.fire_moss'] = 3;
    talkTopic(g, 'npc.garda', 'deliver_moss');
    expect(g.gs.quests['q.garda_coal']!.status).toBe('completed');

    g.act({ t: 'object', id: 'obj.weapon_rack' }); g.act({ t: 'choose', id: 'examine' }); g.act({ t: 'leave' });
    talkTopic(g, 'npc.tobi', 'blade', 'honest');
    expect(g.gs.quests['q.tobi_blade']!.stage).toBe('show');
    walk(g, 'loc.market'); walk(g, 'loc.smithy');
    clearScenes(g);
    expect(g.gs.quests['q.tobi_blade']!.status).toBe('completed');
  });

  test('the debt quest can be solved by stealth + reporting to the guard (law path)', () => {
    const g = g0();
    setClock(g, 14); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    g.gs.npcs['npc.orm']!.rel.trust = 30;
    talkTopic(g, 'npc.orm', 'debt');
    expect(g.gs.quests['q.orm_debt']!.status).toBe('active');
    setClock(g, 21.5);
    g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.market');
    g.act({ t: 'travel', to: 'loc.dock' });
    expect(g.gs.scene).toMatchObject({ kind: 'event', eventId: 'ev.dock_smuggler' });
    g.act({ t: 'choose', id: 'sneak' });
    // 天然 1 仍可能失手（規則如此）：失手會轉成戰鬥，打贏一樣能拿到帳本。
    g.gs.player.hp = g.gs.player.maxHp = 300;
    for (let i = 0; i < 60 && g.gs.combat; i++) {
      const t = g.gs.combat.enemies.find((e) => e.hp > 0 && !e.fled)!;
      g.act({ t: 'combat', a: { action: 'attack', target: t.key } });
    }
    clearScenes(g);
    expect(g.gs.player.inventory['item.smuggler_ledger']).toBe(1);
    setClock(g, 9); g.act({ t: 'wait', minutes: 10 }); clearScenes(g);
    walk(g, 'loc.market');
    talkTopic(g, 'npc.victor', 'report_debt');
    expect(g.gs.quests['q.orm_debt']!.status).toBe('completed');
    expect(g.gs.flags['smuggler_arrested']).toBe(true);
  });
});
