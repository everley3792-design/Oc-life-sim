import { loadContentFromDisk } from '../tools/disk-content';
import { Game } from '../src/engine/game';
import { newGame, type CreationInput } from '../src/engine/rules/character';
import type { ContentDB } from '../src/engine/content/schema';

let cached: ContentDB | null = null;
export function db(): ContentDB {
  if (!cached) cached = loadContentFromDisk();
  return cached;
}

export function creation(over: Partial<CreationInput> = {}): CreationInput {
  return {
    name: '艾琳', surname: '霜歌', nickname: '', age: 24, birthday: { month: 5, day: 10 }, gender: '女性', pronoun: '她',
    race: 'race.human', subrace: null, cls: 'class.warrior', background: 'bg.veteran', traits: ['trait.brave', 'trait.curious'],
    appearance: { height: 170, build: '結實', skin: '小麥色', eyes: '灰色', hair: '黑色', hairStyle: '馬尾', features: {}, marks: '' },
    baseAbilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
    perspective: 'second', adult: false,
    ...over,
  };
}

export function makeGame(over: Partial<CreationInput> = {}, seed = 12345): Game {
  const g = new Game(db(), newGame(db(), creation(over), seed, 0));
  g.begin();
  return g;
}

export function lastLog(g: Game, n = 5): string {
  return g.gs.log.slice(-n).map((l) => l.text).join('\n');
}

/** 把目前場景的第一個可用選項選掉，直到沒有場景（用於測試快速通過事件）。 */
export function clearScenes(g: Game, prefer?: string): void {
  for (let i = 0; i < 10 && (g.gs.scene?.kind === 'event'); i++) {
    const ev = g.db.events.get(g.gs.scene.eventId)!;
    const pick = ev.choices.find((c) => c.id === prefer) ?? ev.choices[0]!;
    const r = g.act({ t: 'choose', id: pick.id });
    if (!r.ok) {
      // 第一個選項不可用時嘗試其他
      for (const c of ev.choices) if (g.act({ t: 'choose', id: c.id }).ok) break;
    }
  }
}

/** 把時鐘往「未來」撥到下一個指定的時刻（測試用；永不倒退）。weekday 0–6 可選。 */
export function setClock(g: Game, hour: number, weekday?: number): void {
  let day = Math.floor(g.gs.time / 1440);
  const target = (d: number) => d * 1440 + Math.round(hour * 60);
  while (target(day) <= g.gs.time || (weekday !== undefined && day % 7 !== weekday)) day++;
  g.gs.time = target(day);
}
