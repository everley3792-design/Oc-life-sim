/**
 * 角色創建與新遊戲。能力值採點數購買：六項從 10 起算，可降到 8（每降 1 退 1 點），
 * 最多升到 15；13 以下每點 1、14–15 每點 2，總預算 9 點。種族加值在之後套用。
 */
import { ABILITIES, type AbilityId, type ContentDB } from '../content/schema';
import { abilityMod } from '../core/util';
import { SAVE_SCHEMA_VERSION, emptyAxes, type Abilities, type Appearance, type GameState, type NpcState, type PlayerState, type Perspective } from '../state';
import { rollWeather, segmentIndex } from '../world/weather';
import { AXIS_RANGE } from '../state';
import { MIN_PER_DAY } from '../world/time';

export const POINT_BUDGET = 9;
export const ABILITY_MIN = 8;
export const ABILITY_MAX = 15;

export function pointCost(score: number): number {
  let c = 0;
  for (let s = 10; s < score; s++) c += s >= 13 ? 2 : 1;
  for (let s = 10; s > score; s--) c -= 1;
  return c;
}

export function pointsSpent(base: Abilities): number {
  return ABILITIES.reduce((sum, a) => sum + pointCost(base[a]), 0);
}

export interface CreationInput {
  name: string;
  surname: string;
  nickname: string;
  age: number;
  birthday: { month: number; day: number };
  gender: string;
  pronoun: PlayerState['pronoun'];
  race: string;
  subrace: string | null;
  cls: string;
  background: string;
  traits: string[];
  appearance: Appearance;
  baseAbilities: Abilities;
  perspective: Perspective;
  adult: boolean;
}

export function validateCreation(db: ContentDB, c: CreationInput): string[] {
  const errs: string[] = [];
  if (!c.name.trim()) errs.push('請輸入名字。');
  if (c.name.length > 16) errs.push('名字最多 16 個字。');
  const race = db.races.get(c.race);
  if (!race?.playable) errs.push('請選擇可遊玩的種族。');
  if (race && (c.age < race.adultAge || c.age > race.ageRange[1])) errs.push(`${race.name}的年齡需介於 ${race.adultAge}–${race.ageRange[1]} 歲（玩家角色必須是成年人）。`);
  if (race && c.subrace && !race.subraces.some((s) => s.id === c.subrace)) errs.push('亞種不正確。');
  if (race && race.subraces.length > 0 && !c.subrace) errs.push('請選擇亞種。');
  if (!db.classes.get(c.cls)?.playable) errs.push('請選擇職業。');
  if (!db.backgrounds.get(c.background)?.playable) errs.push('請選擇背景。');
  if (c.traits.length < 1 || c.traits.length > 3) errs.push('個性需選 1–3 項。');
  for (const t of c.traits) {
    const def = db.traits.get(t);
    if (!def) errs.push(`未知個性：${t}`);
    else for (const x of def.excludes) if (c.traits.includes(x)) errs.push(`「${def.name}」與「${db.traits.get(x)?.name}」互相衝突。`);
  }
  for (const a of ABILITIES) {
    const v = c.baseAbilities[a];
    if (!Number.isInteger(v) || v < ABILITY_MIN || v > ABILITY_MAX) errs.push('能力值超出範圍。');
  }
  if (pointsSpent(c.baseAbilities) > POINT_BUDGET) errs.push('能力點數超過預算。');
  if (c.birthday.month < 1 || c.birthday.month > 12 || c.birthday.day < 1 || c.birthday.day > db.calendar.daysPerMonth) errs.push('生日不正確。');
  return [...new Set(errs)];
}

export function finalAbilities(db: ContentDB, c: CreationInput): Abilities {
  const race = db.races.get(c.race)!;
  const out = { ...c.baseAbilities };
  for (const [k, v] of Object.entries(race.abilityBonus)) out[k as AbilityId] += v;
  return out;
}

export const START_LOCATION = 'loc.tavern';
export const START_ROOM = 'loc.tavern_room';
/** 開始於第 3 月（春）第 1 日 17:00。 */
export const START_TIME = (2 * 28) * MIN_PER_DAY + 17 * 60;

export function newGame(db: ContentDB, c: CreationInput, seed: number, now = Date.now()): GameState {
  const errs = validateCreation(db, c);
  if (errs.length) throw new Error(errs.join('\n'));
  const cls = db.classes.get(c.cls)!;
  const bg = db.backgrounds.get(c.background)!;
  const abilities = finalAbilities(db, c);
  const skills: PlayerState['skills'] = {};
  for (const sk of db.skills.keys()) skills[sk] = { rank: 0, xp: 0, usesToday: 0, day: 0 };
  for (const [k, v] of [...Object.entries(cls.skillRanks), ...Object.entries(bg.skillRanks)]) skills[k]!.rank = Math.min(10, skills[k]!.rank + v);
  const inventory: Record<string, number> = {};
  const equipment: PlayerState['equipment'] = { weapon: null, offhand: null, body: null, accessory: null };
  for (const it of [...cls.startingItems, ...bg.items]) {
    inventory[it.item] = (inventory[it.item] ?? 0) + it.qty;
    const def = db.items.get(it.item)!;
    if ('equip' in it && it.equip && def.equip) equipment[def.equip.slot] = it.item;
  }
  const con = abilityMod(abilities.con);
  const maxHp = cls.hpBase + con * 2;
  const maxStamina = cls.staminaBase + con * 3;
  const maxMana = cls.manaBase + Math.max(abilityMod(abilities.int), abilityMod(abilities.wis), abilityMod(abilities.cha)) * 3;
  const player: PlayerState = {
    name: c.name.trim(), surname: c.surname.trim(), nickname: c.nickname.trim(), age: c.age, birthday: c.birthday,
    gender: c.gender, pronoun: c.pronoun, race: c.race, subrace: c.subrace, cls: c.cls, background: c.background,
    traits: [...c.traits], appearance: c.appearance, abilities, skills,
    hp: maxHp, maxHp, stamina: maxStamina, maxStamina, mana: Math.max(0, maxMana), maxMana: Math.max(0, maxMana),
    needs: { hunger: 70, thirst: 65, energy: 60, hygiene: 55, bladder: 80, social: 50, fun: 50, comfort: 45 },
    stress: 20, money: bg.money, inventory, equipment, location: START_LOCATION, statuses: [],
    lodging: { location: START_ROOM, paidUntil: (Math.floor(START_TIME / MIN_PER_DAY) + 3) * MIN_PER_DAY + 12 * 60 },
    known: [], alive: true,
  };
  const npcs: Record<string, NpcState> = {};
  for (const n of db.npcs.values()) {
    const rel = emptyAxes();
    for (const [k, v] of Object.entries(n.playerRel)) rel[k as keyof typeof rel] = v;
    for (const r of bg.relationships.filter((x) => x.npc === n.id)) {
      for (const [k, v] of Object.entries(r.axes)) {
        const ax = k as keyof typeof rel;
        rel[ax] = Math.max(AXIS_RANGE[ax][0], Math.min(AXIS_RANGE[ax][1], rel[ax] + v));
      }
    }
    const npcRel: NpcState['npcRel'] = {};
    for (const r of n.npcRels) npcRel[r.npc] = { ...r.axes };
    npcs[n.id] = {
      location: n.home, activity: '在家', available: true, mood: 10, rel, memories: [], npcRel, override: null,
      daily: { day: Math.floor(START_TIME / MIN_PER_DAY), talks: 0, gifts: 0, topics: [] }, topicsDone: [], alive: true,
    };
  }
  const shops: GameState['shops'] = {};
  for (const s of db.shops.values()) {
    const stock: Record<string, number> = {};
    const last: Record<string, number> = {};
    for (const e of s.stock) { stock[e.item] = e.qty; last[e.item] = Math.floor(START_TIME / MIN_PER_DAY); }
    shops[s.id] = { stock, lastRestockDay: last, haggle: null };
  }
  const flags: Record<string, boolean> = {};
  for (const f of bg.flags) flags[f] = true;
  const region = db.locations.get(START_LOCATION)!.region;
  const weather = rollWeather(db, region, seed, segmentIndex(START_TIME), null);
  return {
    schema: SAVE_SCHEMA_VERSION, contentVersion: db.version, createdAt: now, seed, rng: seed ^ 0x5bd1e995,
    time: START_TIME, player, npcs, flags, counters: {}, weather, quests: {},
    events: { last: {}, count: {}, choicesUsed: [], lastText: {} }, npcScenesLast: {}, shops, market: {},
    discoveries: { creature: {}, location: {}, lore: {}, npc: {} }, gatherUses: {}, jobLog: {}, failedChecks: {},
    scene: null, eventQueue: [], party: [], cards: [], chapter: 0, combat: null, log: [], logSeq: 0, journal: [],
    stats: { checks: 0, crits: 0, fumbles: 0, daysLived: 0, moneyEarned: 0, moneySpent: 0, kills: 0 },
    settings: { adult: c.adult && c.age >= 18, perspective: c.perspective },
  };
}
