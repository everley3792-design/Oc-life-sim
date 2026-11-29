import { buildContent, ContentError } from '../../src/engine/content/loader';
import { validateContent } from '../../src/engine/content/validator';
import { db } from '../helpers';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function rawFiles(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const walk = (d: string) => readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.json')) out[p] = JSON.parse(readFileSync(p, 'utf8'));
  });
  walk('content');
  return out;
}

describe('內容庫', () => {
  test('bundled content passes cross-reference validation with no errors', () => {
    const r = validateContent(db());
    expect(r.errors).toEqual([]);
  });

  test('vertical slice meets the minimum content targets', () => {
    const d = db();
    const playable = (m: Map<string, { playable: boolean }>) => [...m.values()].filter((x) => x.playable).length;
    expect(playable(d.races)).toBeGreaterThanOrEqual(4);
    expect(playable(d.classes)).toBeGreaterThanOrEqual(4);
    expect(playable(d.backgrounds)).toBeGreaterThanOrEqual(4);
    const town = [...d.locations.values()].filter((l) => l.exits.length > 0 && l.kind !== 'wild');
    expect(town.length).toBeGreaterThanOrEqual(6);
    expect([...d.locations.values()].filter((l) => l.explorable).length).toBeGreaterThanOrEqual(1);
    expect(d.npcs.size).toBeGreaterThanOrEqual(12);
    expect(d.events.size).toBeGreaterThanOrEqual(30);
    expect([...d.locations.values()].reduce((s, l) => s + l.objects.length, 0)).toBeGreaterThanOrEqual(25);
    expect(d.quests.size).toBeGreaterThanOrEqual(10);
    expect(d.shops.size).toBeGreaterThanOrEqual(5);
    expect(d.creatures.size).toBeGreaterThanOrEqual(10);
  });

  test('every quest has at least one non-combat solution listed', () => {
    for (const q of db().quests.values()) expect(q.solutions.some((s) => s !== 'combat')).toBe(true);
  });

  test('duplicate ids are rejected at load time', () => {
    const files = rawFiles();
    const items = files['content/items/items.json'] as unknown[];
    files['content/items/extra.json'] = [items[0]];
    expect(() => buildContent(files)).toThrow(ContentError);
  });

  test('validator catches dangling references, impossible conditions, unsafe economy and bad templates', () => {
    const files = rawFiles();
    const events = structuredClone(files['content/events/events.json']) as Record<string, unknown>[];
    events.push({
      id: 'ev.broken', title: '壞掉的事件', category: 'daily', trigger: 'enter', locations: ['loc.nowhere'],
      when: { type: 'all', of: [{ type: 'flag', id: 'x' }, { type: 'flag', id: 'x', is: false }] },
      text: '{不存在的標記}', choices: [{ id: 'a', label: 'a', result: { text: 'x', effects: [{ type: 'item', id: 'item.ghost', delta: 1 }] } }],
    });
    events.push({ id: 'ev.loop_a', title: 'A', category: 'daily', trigger: 'follow', text: 'a', effects: [{ type: 'event', id: 'ev.loop_b' }], choices: [] });
    events.push({ id: 'ev.loop_b', title: 'B', category: 'daily', trigger: 'follow', text: 'b', effects: [{ type: 'event', id: 'ev.loop_a' }], choices: [] });
    files['content/events/events.json'] = events;
    const shops = structuredClone(files['content/economy/shops.json']) as Record<string, unknown>[];
    shops[0]!.buyRate = 0.8;
    files['content/economy/shops.json'] = shops;
    const r = validateContent(buildContent(files));
    const all = r.errors.join('\n');
    expect(all).toContain('未知地點 loc.nowhere');
    expect(all).toContain('同時要求真與假');
    expect(all).toContain('未知物品 item.ghost');
    expect(all).toContain('未知的文字標記');
    expect(all).toContain('循環');
    expect(all).toContain('無限金錢');
  });
});
