/**
 * GameState：整個世界唯一的可序列化狀態。存檔＝這個物件的 JSON。
 * 規則：
 *  - 只能放可 JSON 化的資料（沒有 Map／Set／函式／循環引用）。
 *  - 內容定義（ContentDB）不進存檔，只存 ID 與變動量。
 *  - 改動欄位必須同時：調高 SAVE_SCHEMA_VERSION、在 save/migrations.ts 加遷移、更新 DATABASE_SCHEMA.md。
 */
import type { AbilityId, NeedId, QuestStatus, RelAxis, WeatherKind } from './content/schema';

export const SAVE_SCHEMA_VERSION = 2;

export type Abilities = Record<AbilityId, number>;
export type Needs = Record<NeedId, number>;
export type Axes = Record<RelAxis, number>;

export interface SkillState { rank: number; xp: number; /** 當日已獲得經驗次數，用於遞減。 */ usesToday: number; day: number }

export interface Appearance {
  height: number;
  build: string;
  skin: string;
  eyes: string;
  hair: string;
  hairStyle: string;
  /** 種族特徵：耳朵、尾巴、角、鱗片…（key 對應 RaceDef.features）。 */
  features: Record<string, string>;
  marks: string;
}

export type Perspective = 'first' | 'second' | 'third';

export interface PlayerState {
  name: string;
  surname: string;
  nickname: string;
  age: number;
  birthday: { month: number; day: number };
  gender: string;
  pronoun: '他' | '她' | '祂' | 'TA';
  race: string;
  subrace: string | null;
  cls: string;
  background: string;
  traits: string[];
  appearance: Appearance;
  abilities: Abilities;
  skills: Record<string, SkillState>;
  hp: number; maxHp: number;
  stamina: number; maxStamina: number;
  mana: number; maxMana: number;
  needs: Needs;
  /** 壓力 0–100，越高越糟。 */
  stress: number;
  money: number;
  inventory: Record<string, number>;
  equipment: { weapon: string | null; offhand: string | null; body: string | null; accessory: string | null };
  location: string;
  statuses: { id: string; until: number }[];
  lodging: { location: string; paidUntil: number } | null;
  /** 已互相介紹過的 NPC。 */
  known: string[];
  alive: boolean;
}

export interface Memory {
  tag: string;
  time: number;
  importance: number;
  valence: number;
  text?: string;
}

export interface NpcState {
  location: string;
  activity: string;
  available: boolean;
  /** -100–100。 */
  mood: number;
  rel: Axes;
  memories: Memory[];
  npcRel: Record<string, Partial<Axes>>;
  override: { location: string; activity: string; until: number } | null;
  /** 今日互動紀錄：用來讓閒聊／送禮每天只有第一次有大幅效果。 */
  daily: { day: number; talks: number; gifts: number; topics: string[] };
  topicsDone: string[];
  alive: boolean;
}

export interface QuestState { status: QuestStatus; stage: string | null; startedAt: number; updatedAt: number; log: string[] }

export interface ShopState { stock: Record<string, number>; lastRestockDay: Record<string, number>; haggle: { day: number; mod: number } | null }

export interface WeatherState { kind: WeatherKind; temperature: number; segmentStart: number }

export type LogKind = 'narration' | 'dialogue' | 'system' | 'check' | 'combat' | 'travel' | 'world' | 'player';
export interface CheckLog {
  label: string; roll: number | null; total: number; dc: number; tier: string; tierLabel: string; mods: { label: string; value: number }[]; line: string;
}
export interface LogEntry { id: number; time: number; kind: LogKind; text: string; speaker?: string; check?: CheckLog }

/** 全螢幕過場卡片：序章、章節、新的一天。 */
export interface Card { kind: 'prologue' | 'chapter' | 'day' | 'end'; kicker?: string; title: string; text: string }

export interface JournalEntry { time: number; kind: 'quest' | 'discovery' | 'memory' | 'note' | 'world'; text: string }

export interface SceneChoiceView { id: string; label: string; enabled: boolean; hint?: string; check?: string }

/** 正在等待玩家選擇的場景。 */
export type Scene =
  | { kind: 'event'; eventId: string; title: string }
  | { kind: 'object'; objectId: string; title: string }
  | { kind: 'dialogue'; npc: string; title: string; topicId?: string }
  | { kind: 'shop'; shop: string; title: string };

export interface Combatant {
  key: string;
  creature: string | null;
  name: string;
  hp: number; maxHp: number;
  ac: number;
  initiative: number;
  statuses: { id: string; turns: number }[];
  fled: boolean;
  /** 已被觀察：顯示弱點與抗性。 */
  revealed: boolean;
}

export interface CombatState {
  encounter: string;
  round: number;
  order: string[];
  enemies: Combatant[];
  player: { initiative: number; statuses: { id: string; turns: number }[]; defending: boolean };
  usedEnvironment: string[];
  log: string[];
  /** 同行的夥伴（戰鬥中只會倒下，不會死亡；戰鬥結束後恢復）。 */
  allies: { npc: string; hp: number; maxHp: number; ac: number }[];
  negotiateTried: boolean;
  over: null | 'victory' | 'defeat' | 'fled' | 'negotiated' | 'surrendered';
}

export interface GameState {
  schema: number;
  contentVersion: string;
  createdAt: number;
  seed: number;
  rng: number;
  /** 遊戲分鐘數，自第 1 年第 1 月第 1 日 00:00 起算。永遠不會減少。 */
  time: number;
  player: PlayerState;
  npcs: Record<string, NpcState>;
  flags: Record<string, boolean>;
  counters: Record<string, number>;
  weather: WeatherState;
  quests: Record<string, QuestState>;
  events: { last: Record<string, number>; count: Record<string, number>; choicesUsed: string[]; lastText: Record<string, number> };
  npcScenesLast: Record<string, number>;
  shops: Record<string, ShopState>;
  /** 物品市場飽和度：玩家賣越多同一種東西，收購價越低，每天慢慢恢復。 */
  market: Record<string, number>;
  discoveries: { creature: Record<string, number>; location: Record<string, number>; lore: Record<string, number>; npc: Record<string, number> };
  gatherUses: Record<string, { day: number; uses: number }>;
  jobLog: Record<string, number>;
  /** 失敗過的檢定（key → 日）：同一天不能原地重擲。 */
  failedChecks: Record<string, number>;
  scene: Scene | null;
  /** 場景進行中又被觸發的後續事件，場景結束後依序播放。 */
  eventQueue: string[];
  /** 同行的夥伴（最多 3 位）。 */
  party: string[];
  /** 等待玩家確認的過場卡片。 */
  cards: Card[];
  chapter: number;
  combat: CombatState | null;
  log: LogEntry[];
  logSeq: number;
  journal: JournalEntry[];
  stats: { checks: number; crits: number; fumbles: number; daysLived: number; moneyEarned: number; moneySpent: number; kills: number };
  settings: { adult: boolean; perspective: Perspective };
}

export const LOG_LIMIT = 400;
export const JOURNAL_LIMIT = 300;
export const MEMORY_LIMIT_PER_NPC = 24;

export function emptyAxes(): Axes {
  return { affinity: 0, trust: 0, intimacy: 0, respect: 0, familiarity: 0, dependence: 0, hostility: 0, jealousy: 0, romance: 0 };
}

/** 關係軸範圍：好感／信任／尊敬可以是負的，其他從 0 開始。 */
export const AXIS_RANGE: Record<RelAxis, [number, number]> = {
  affinity: [-100, 100], trust: [-100, 100], respect: [-100, 100],
  intimacy: [0, 100], familiarity: [0, 100], dependence: [0, 100], hostility: [0, 100], jealousy: [0, 100], romance: [0, 100],
};
