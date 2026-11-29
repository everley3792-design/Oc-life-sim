import { MemoryStorage, SaveManager, deserialize, serialize } from '../../src/engine/save/save';
import { MIGRATIONS, migrate } from '../../src/engine/save/migrations';
import { SAVE_SCHEMA_VERSION } from '../../src/engine/state';
import { Game, type Command } from '../../src/engine/game';
import { clearScenes, db, makeGame } from '../helpers';

describe('存檔', () => {
  test('round trip preserves the whole state exactly', async () => {
    const g = makeGame();
    clearScenes(g);
    g.act({ t: 'travel', to: 'loc.market' });
    clearScenes(g);
    const mgr = new SaveManager(new MemoryStorage(), db());
    await mgr.save('slot1', g.gs);
    const { state, fromBackup } = await mgr.load('slot1');
    expect(fromBackup).toBe(false);
    expect(JSON.stringify(state)).toBe(JSON.stringify(g.gs));
  });

  test('a loaded game continues identically to the original (determinism)', () => {
    const g = makeGame({}, 42);
    clearScenes(g);
    const copy = new Game(db(), deserialize(db(), serialize(db(), g.gs)));
    const script: Command[] = [{ t: 'travel', to: 'loc.market' }, { t: 'wait', minutes: 60 }, { t: 'travel', to: 'loc.dock' }, { t: 'fish' }, { t: 'wait', minutes: 90 }];
    for (const c of script) { g.act(c); clearScenes(g); copy.act(c); clearScenes(copy); }
    expect(copy.gs.time).toBe(g.gs.time);
    expect(copy.gs.player).toEqual(g.gs.player);
    expect(copy.gs.rng).toBe(g.gs.rng);
  });

  test('tampering is detected; the backup is used instead', async () => {
    const storage = new MemoryStorage();
    const mgr = new SaveManager(storage, db());
    const g = makeGame();
    await mgr.save('slot1', g.gs);
    g.act({ t: 'wait', minutes: 60 });
    await mgr.save('slot1', g.gs);
    const text = storage.map.get('elysium:slot1')!;
    storage.map.set('elysium:slot1', text.replace(/"money":\d+/, '"money":999999'));
    const { state, fromBackup } = await mgr.load('slot1');
    expect(fromBackup).toBe(true);
    expect(state.player.money).not.toBe(999999);
  });

  test('importing a broken file never overwrites an existing slot', async () => {
    const storage = new MemoryStorage();
    const mgr = new SaveManager(storage, db());
    const g = makeGame();
    await mgr.save('slot2', g.gs);
    const before = storage.map.get('elysium:slot2');
    await expect(mgr.importTo('slot2', '{"format":"elysium-save","state":{}}')).rejects.toThrow();
    await expect(mgr.importTo('slot2', 'not json')).rejects.toThrow();
    expect(storage.map.get('elysium:slot2')).toBe(before);
  });

  test('saves from a newer schema are rejected with a clear message; migrations chain', () => {
    expect(() => migrate({ schema: SAVE_SCHEMA_VERSION + 1 })).toThrow('較新的版本');
    MIGRATIONS[SAVE_SCHEMA_VERSION - 1] ??= (s) => ({ ...s, schema: SAVE_SCHEMA_VERSION });
    expect(migrate({ schema: SAVE_SCHEMA_VERSION - 1 }).schema).toBe(SAVE_SCHEMA_VERSION);
  });

  test('save size stays bounded after a long session', () => {
    const g = makeGame();
    clearScenes(g);
    for (let i = 0; i < 300; i++) { g.act({ t: 'wait', minutes: 60 }); clearScenes(g); }
    const size = serialize(db(), g.gs).length;
    expect(g.gs.log.length).toBeLessThanOrEqual(400);
    expect(size).toBeLessThan(300_000);
  });
});
