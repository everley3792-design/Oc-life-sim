/**
 * 內容資料的唯一事實來源（Single source of truth for content shape）。
 * 所有 JSON 內容在載入時經過這裡的 zod schema 驗證，之後再由 validator.ts 做跨檔案引用檢查。
 * 新增一種內容欄位：先改這裡，再改 DATABASE_SCHEMA.md。
 */
import { z } from 'zod';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export const AbilityId = z.enum(ABILITIES);
export type AbilityId = z.infer<typeof AbilityId>;

export const NEEDS = ['hunger', 'thirst', 'energy', 'hygiene', 'bladder', 'social', 'fun', 'comfort'] as const;
export const NeedId = z.enum(NEEDS);
export type NeedId = z.infer<typeof NeedId>;

export const WEATHERS = ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'storm', 'snow'] as const;
export const WeatherKind = z.enum(WEATHERS);
export type WeatherKind = z.infer<typeof WeatherKind>;

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export const Season = z.enum(SEASONS);
export type Season = z.infer<typeof Season>;

export const REL_AXES = [
  'affinity', 'trust', 'intimacy', 'respect', 'familiarity', 'dependence', 'hostility', 'jealousy', 'romance',
] as const;
export const RelAxis = z.enum(REL_AXES);
export type RelAxis = z.infer<typeof RelAxis>;

export const DAMAGE_TYPES = ['slash', 'pierce', 'blunt', 'fire', 'frost', 'holy', 'poison', 'sound', 'arcane'] as const;
export const DamageType = z.enum(DAMAGE_TYPES);
export type DamageType = z.infer<typeof DamageType>;

/** 內容 ID：小寫、以點分段，第一段是種類前綴（npc.、loc.、item.…）。 */
export const Id = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, '內容 ID 必須形如 kind.name');
/** 旗標、計數器等狀態鍵：較寬鬆，允許單段。 */
export const Key = z.string().regex(/^[a-z][a-z0-9_.]*$/);
export const Dice = z.string().regex(/^\d+d\d+([+-]\d+)?$/, '骰子格式為 NdM 或 NdM+K');

const Cmp = {
  gte: z.number().optional(),
  lte: z.number().optional(),
  gt: z.number().optional(),
  lt: z.number().optional(),
  eq: z.number().optional(),
};

// ───────────────────────── Condition DSL ─────────────────────────
export type Condition =
  | { type: 'all'; of: Condition[] }
  | { type: 'any'; of: Condition[] }
  | { type: 'not'; cond: Condition }
  | { type: 'flag'; id: string; is?: boolean }
  | ({ type: 'counter'; id: string } & CmpT)
  | ({ type: 'item'; id: string } & CmpT)
  | { type: 'equipped'; id: string }
  | ({ type: 'money' } & CmpT)
  | { type: 'hour'; from: number; to: number }
  | { type: 'dayOfWeek'; in: number[] }
  | { type: 'season'; in: Season[] }
  | { type: 'weather'; in: WeatherKind[] }
  | { type: 'location'; in: string[] }
  | { type: 'race'; in: string[] }
  | { type: 'class'; in: string[] }
  | { type: 'background'; in: string[] }
  | { type: 'trait'; id: string }
  | ({ type: 'ability'; id: AbilityId } & CmpT)
  | ({ type: 'skill'; id: string } & CmpT)
  | ({ type: 'need'; id: NeedId } & CmpT)
  | ({ type: 'vital'; id: 'hp' | 'stamina' | 'mana' } & CmpT)
  | { type: 'npcHere'; npc: string }
  | { type: 'npcAt'; npc: string; location: string }
  | ({ type: 'rel'; npc: string; axis: RelAxis } & CmpT)
  | { type: 'npcMemory'; npc: string; tag: string }
  | { type: 'quest'; id: string; state: QuestStatus; stage?: string }
  | { type: 'eventSeen'; id: string }
  | { type: 'discovered'; kind: DiscoveryKind; id: string }
  | { type: 'adult' }
  | ({ type: 'age' } & CmpT)
  | ({ type: 'day' } & CmpT)
  | { type: 'chance'; p: number }
  | { type: 'status'; id: string }
  | { type: 'party'; npc: string }
  | { type: 'partySize'; gte?: number; lte?: number };

type CmpT = { gte?: number; lte?: number; gt?: number; lt?: number; eq?: number };
export type QuestStatus = 'inactive' | 'active' | 'completed' | 'failed';
export type DiscoveryKind = 'creature' | 'location' | 'lore' | 'npc';

export const QuestStatusZ = z.enum(['inactive', 'active', 'completed', 'failed']);
export const DiscoveryKindZ = z.enum(['creature', 'location', 'lore', 'npc']);

export const ConditionZ: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('all'), of: z.array(ConditionZ) }).strict(),
    z.object({ type: z.literal('any'), of: z.array(ConditionZ) }).strict(),
    z.object({ type: z.literal('not'), cond: ConditionZ }).strict(),
    z.object({ type: z.literal('flag'), id: Key, is: z.boolean().optional() }).strict(),
    z.object({ type: z.literal('counter'), id: Key, ...Cmp }).strict(),
    z.object({ type: z.literal('item'), id: Id, ...Cmp }).strict(),
    z.object({ type: z.literal('equipped'), id: Id }).strict(),
    z.object({ type: z.literal('money'), ...Cmp }).strict(),
    z.object({ type: z.literal('hour'), from: z.number().min(0).max(24), to: z.number().min(0).max(24) }).strict(),
    z.object({ type: z.literal('dayOfWeek'), in: z.array(z.number().int().min(0).max(6)) }).strict(),
    z.object({ type: z.literal('season'), in: z.array(Season) }).strict(),
    z.object({ type: z.literal('weather'), in: z.array(WeatherKind) }).strict(),
    z.object({ type: z.literal('location'), in: z.array(Id) }).strict(),
    z.object({ type: z.literal('race'), in: z.array(Id) }).strict(),
    z.object({ type: z.literal('class'), in: z.array(Id) }).strict(),
    z.object({ type: z.literal('background'), in: z.array(Id) }).strict(),
    z.object({ type: z.literal('trait'), id: Id }).strict(),
    z.object({ type: z.literal('ability'), id: AbilityId, ...Cmp }).strict(),
    z.object({ type: z.literal('skill'), id: Id, ...Cmp }).strict(),
    z.object({ type: z.literal('need'), id: NeedId, ...Cmp }).strict(),
    z.object({ type: z.literal('vital'), id: z.enum(['hp', 'stamina', 'mana']), ...Cmp }).strict(),
    z.object({ type: z.literal('npcHere'), npc: Id }).strict(),
    z.object({ type: z.literal('npcAt'), npc: Id, location: Id }).strict(),
    z.object({ type: z.literal('rel'), npc: Id, axis: RelAxis, ...Cmp }).strict(),
    z.object({ type: z.literal('npcMemory'), npc: Id, tag: Key }).strict(),
    z.object({ type: z.literal('quest'), id: Id, state: QuestStatusZ, stage: Key.optional() }).strict(),
    z.object({ type: z.literal('eventSeen'), id: Id }).strict(),
    z.object({ type: z.literal('discovered'), kind: DiscoveryKindZ, id: Id }).strict(),
    z.object({ type: z.literal('adult') }).strict(),
    z.object({ type: z.literal('age'), ...Cmp }).strict(),
    z.object({ type: z.literal('day'), ...Cmp }).strict(),
    z.object({ type: z.literal('chance'), p: z.number().min(0).max(1) }).strict(),
    z.object({ type: z.literal('status'), id: Key }).strict(),
    z.object({ type: z.literal('party'), npc: Id }).strict(),
    z.object({ type: z.literal('partySize'), gte: z.number().optional(), lte: z.number().optional() }).strict(),
  ]),
);

// ───────────────────────── Text ─────────────────────────
/** 文字：單一字串，或帶條件的變體清單（符合條件者中依權重抽一個，並避免與上次相同）。 */
export const TextVariantZ = z.object({ when: ConditionZ.optional(), text: z.string().min(1), weight: z.number().positive().optional() }).strict();
export const TextZ = z.union([z.string().min(1), z.array(TextVariantZ).min(1)]);
export type Text = z.infer<typeof TextZ>;

// ───────────────────────── Effect DSL ─────────────────────────
export const EffectZ = z.discriminatedUnion('type', [
  z.object({ type: z.literal('money'), delta: z.number().int() }).strict(),
  z.object({ type: z.literal('item'), id: Id, delta: z.number().int() }).strict(),
  z.object({ type: z.literal('flag'), id: Key, value: z.boolean().optional() }).strict(),
  z.object({ type: z.literal('counter'), id: Key, delta: z.number().optional(), set: z.number().optional() }).strict(),
  z.object({ type: z.literal('need'), id: NeedId, delta: z.number() }).strict(),
  z.object({ type: z.literal('stress'), delta: z.number() }).strict(),
  z.object({ type: z.literal('vital'), id: z.enum(['hp', 'stamina', 'mana']), delta: z.number() }).strict(),
  z.object({ type: z.literal('rel'), npc: Id, axis: RelAxis, delta: z.number() }).strict(),
  z.object({ type: z.literal('npcRel'), a: Id, b: Id, axis: RelAxis, delta: z.number() }).strict(),
  z.object({ type: z.literal('npcMood'), npc: Id, delta: z.number() }).strict(),
  z.object({
    type: z.literal('memory'), npc: Id, tag: Key,
    importance: z.number().int().min(1).max(5), valence: z.number().int().min(-5).max(5), text: z.string().optional(),
  }).strict(),
  z.object({ type: z.literal('quest'), id: Id, op: z.enum(['start', 'stage', 'complete', 'fail']), stage: Key.optional() }).strict(),
  z.object({ type: z.literal('xp'), skill: Id, amount: z.number().positive() }).strict(),
  z.object({ type: z.literal('time'), minutes: z.number().int().positive() }).strict(),
  z.object({ type: z.literal('move'), location: Id }).strict(),
  z.object({ type: z.literal('combat'), encounter: Id }).strict(),
  z.object({ type: z.literal('event'), id: Id }).strict(),
  z.object({ type: z.literal('journal'), text: z.string().min(1) }).strict(),
  z.object({ type: z.literal('discover'), kind: DiscoveryKindZ, id: Id, level: z.number().int().min(1).max(3).optional() }).strict(),
  z.object({ type: z.literal('openShop'), shop: Id }).strict(),
  z.object({ type: z.literal('status'), id: Key, hours: z.number().positive() }).strict(),
  z.object({ type: z.literal('clearStatus'), id: Key }).strict(),
  z.object({ type: z.literal('party'), npc: Id, op: z.enum(['join', 'leave']) }).strict(),
  z.object({ type: z.literal('card'), kind: z.enum(['chapter', 'end']).default('chapter'), kicker: z.string().optional(), title: z.string(), text: z.string() }).strict(),
  z.object({ type: z.literal('npcOverride'), npc: Id, location: Id, activity: z.string(), hours: z.number().positive() }).strict(),
  z.object({ type: z.literal('lodging'), location: Id, nights: z.number().int().positive() }).strict(),
]);
export type Effect = z.infer<typeof EffectZ>;

// ───────────────────────── Checks & choices ─────────────────────────
export const CheckZ = z.object({
  ability: AbilityId,
  skill: Id.optional(),
  dc: z.number().int().min(1).max(40),
  /** 可「取 10」：沒有壓力的例行行動，若 10+修正 ≥ DC 直接成功，不擲骰。 */
  routine: z.boolean().optional(),
  /** 情境修正：條件成立時調整 DC（正值變難）。 */
  dcMods: z.array(z.object({ when: ConditionZ, mod: z.number().int(), label: z.string() }).strict()).optional(),
  /** 檢定所屬標籤，個性與種族的修正依此套用（social、fear、stealth、magic…）。 */
  tags: z.array(Key).optional(),
}).strict();
export type Check = z.infer<typeof CheckZ>;

export const OutcomeZ = z.object({
  text: TextZ,
  effects: z.array(EffectZ).optional(),
  /** 緊接著觸發的後續事件。 */
  next: Id.optional(),
}).strict();
export type Outcome = z.infer<typeof OutcomeZ>;

export const ChoiceZ = z.object({
  id: Key,
  label: z.string().min(1),
  /** 不成立就完全不顯示。 */
  when: ConditionZ.optional(),
  /** 不成立時顯示為停用，並附上 lockedHint。 */
  require: ConditionZ.optional(),
  lockedHint: z.string().optional(),
  timeMinutes: z.number().int().min(0).optional(),
  check: CheckZ.optional(),
  result: OutcomeZ.optional(),
  outcomes: z.object({
    critSuccess: OutcomeZ.optional(),
    success: OutcomeZ,
    partial: OutcomeZ.optional(),
    failure: OutcomeZ,
    critFailure: OutcomeZ.optional(),
  }).strict().optional(),
  /** 只能選一次（以 事件ID:選項ID 記錄）。 */
  once: z.boolean().optional(),
  /** 選了之後是否留在同一個場景（例如物件的多次互動）。預設結束場景。 */
  stay: z.boolean().optional(),
  tags: z.array(Key).optional(),
}).strict().superRefine((c, ctx) => {
  if (c.check && !c.outcomes) ctx.addIssue({ code: 'custom', message: `選項 ${c.id} 有檢定但沒有 outcomes` });
  if (!c.check && c.outcomes) ctx.addIssue({ code: 'custom', message: `選項 ${c.id} 有 outcomes 但沒有檢定` });
  if (!c.check && !c.result) ctx.addIssue({ code: 'custom', message: `選項 ${c.id} 沒有 result` });
});
export type Choice = z.infer<typeof ChoiceZ>;

// ───────────────────────── Events ─────────────────────────
export const EVENT_CATEGORIES = [
  'daily', 'environment', 'npc', 'social', 'profession', 'exploration', 'combat', 'encounter', 'personal',
  'world', 'festival', 'seasonal', 'hidden', 'race', 'class', 'family', 'story',
] as const;
export const EventTrigger = z.enum(['enter', 'explore', 'idle', 'time', 'follow', 'sleep', 'talk']);
export type EventTrigger = z.infer<typeof EventTrigger>;

export const EventDefZ = z.object({
  id: Id,
  title: z.string().min(1),
  category: z.enum(EVENT_CATEGORIES),
  trigger: EventTrigger,
  /** 可觸發的地點；省略表示任何地點（只有 time／follow 類事件允許省略）。 */
  locations: z.array(Id).optional(),
  when: ConditionZ.optional(),
  chance: z.number().min(0).max(1).optional(),
  cooldownHours: z.number().min(0).optional(),
  priority: z.number().int().optional(),
  once: z.boolean().optional(),
  /** 成人內容：設定未開啟時永不觸發。 */
  adult: z.boolean().optional(),
  text: TextZ,
  effects: z.array(EffectZ).optional(),
  choices: z.array(ChoiceZ),
  tags: z.array(Key).optional(),
}).strict();
export type EventDef = z.infer<typeof EventDefZ>;

// ───────────────────────── World ─────────────────────────
export const ObjectDefZ = z.object({
  id: Id,
  name: z.string().min(1),
  when: ConditionZ.optional(),
  description: TextZ,
  interactions: z.array(ChoiceZ),
}).strict();
export type ObjectDef = z.infer<typeof ObjectDefZ>;

export const ExitZ = z.object({
  to: Id,
  minutes: z.number().int().positive(),
  label: z.string().optional(),
  require: ConditionZ.optional(),
  lockedText: z.string().optional(),
}).strict();

export const GatherNodeZ = z.object({
  id: Key,
  label: z.string(),
  item: Id,
  qty: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  skill: Id,
  ability: AbilityId,
  dc: z.number().int(),
  minutes: z.number().int().positive(),
  seasons: z.array(Season).optional(),
  hours: z.tuple([z.number(), z.number()]).optional(),
  /** 每日可採次數，用於防止無限刷。 */
  dailyLimit: z.number().int().positive(),
  text: z.string(),
}).strict();
export type GatherNode = z.infer<typeof GatherNodeZ>;

export const FishEntryZ = z.object({
  item: Id,
  weight: z.number().positive(),
  dc: z.number().int(),
  seasons: z.array(Season).optional(),
  hours: z.tuple([z.number(), z.number()]).optional(),
  weather: z.array(WeatherKind).optional(),
  creature: Id.optional(),
}).strict();

export const LocationDefZ = z.object({
  id: Id,
  name: z.string().min(1),
  region: Id,
  kind: z.enum(['street', 'building', 'room', 'wild']),
  indoor: z.boolean(),
  description: TextZ,
  firstVisit: z.string().optional(),
  exits: z.array(ExitZ),
  objects: z.array(ObjectDefZ).default([]),
  /** 地點提供的生活設施。 */
  amenities: z.array(z.enum(['toilet', 'wash', 'bath', 'bed', 'seat', 'water', 'hearth'])).default([]),
  openHours: z.tuple([z.number(), z.number()]).optional(),
  explorable: z.boolean().optional(),
  danger: z.number().int().min(0).max(5).default(0),
  gather: z.array(GatherNodeZ).default([]),
  fishing: z.array(FishEntryZ).optional(),
  ambient: z.array(TextVariantZ).default([]),
}).strict();
export type LocationDef = z.infer<typeof LocationDefZ>;

export const RegionDefZ = z.object({
  id: Id, name: z.string(), description: z.string(), continent: z.string(),
  climate: z.object({ spring: z.record(WeatherKind, z.number()), summer: z.record(WeatherKind, z.number()), autumn: z.record(WeatherKind, z.number()), winter: z.record(WeatherKind, z.number()) }).strict(),
}).strict();
export type RegionDef = z.infer<typeof RegionDefZ>;

// ───────────────────────── Items ─────────────────────────
export const ITEM_CATEGORIES = ['food', 'drink', 'ingredient', 'material', 'herb', 'tool', 'weapon', 'armor', 'potion', 'quest', 'valuable', 'gift', 'fish', 'book', 'clothing'] as const;
export const ItemDefZ = z.object({
  id: Id,
  name: z.string().min(1),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().min(1),
  /** 基準價值（銅幣）。0 代表無法買賣。 */
  value: z.number().int().min(0),
  tags: z.array(Key).default([]),
  use: z.object({
    verb: z.string(),
    text: TextZ,
    effects: z.array(EffectZ),
    minutes: z.number().int().min(0),
    consume: z.boolean(),
  }).strict().optional(),
  equip: z.object({
    slot: z.enum(['weapon', 'offhand', 'body', 'accessory']),
    ac: z.number().int().optional(),
    damage: Dice.optional(),
    damageType: DamageType.optional(),
    /** 攻擊使用的能力：finesse 取力量與敏捷較高者。 */
    attackAbility: z.enum(['str', 'dex', 'finesse', 'int', 'cha']).optional(),
    skill: Id.optional(),
    checkBonus: z.record(Key, z.number().int()).optional(),
    stealthPenalty: z.number().int().optional(),
  }).strict().optional(),
}).strict();
export type ItemDef = z.infer<typeof ItemDefZ>;

// ───────────────────────── Characters (rules) ─────────────────────────
export const SkillDefZ = z.object({
  id: Id, name: z.string(), category: z.enum(['adventure', 'life', 'knowledge', 'social']), ability: AbilityId, description: z.string(),
}).strict();
export type SkillDef = z.infer<typeof SkillDefZ>;

export const CheckModZ = z.object({ tags: z.array(Key), mod: z.number().int(), label: z.string() }).strict();

export const RaceDefZ = z.object({
  id: Id,
  name: z.string(),
  playable: z.boolean(),
  summary: z.string(),
  lore: z.string(),
  lifespan: z.string(),
  adultAge: z.number().int(),
  ageRange: z.tuple([z.number().int(), z.number().int()]),
  heightRange: z.tuple([z.number(), z.number()]),
  abilityBonus: z.record(AbilityId, z.number().int()),
  skillBonus: z.record(Id, z.number().int()).default({}),
  needRates: z.record(NeedId, z.number()).default({}),
  checkMods: z.array(CheckModZ).default([]),
  perks: z.array(z.object({ id: Key, name: z.string(), description: z.string() }).strict()),
  features: z.array(z.object({ id: Key, label: z.string(), options: z.array(z.string()) }).strict()).default([]),
  subraces: z.array(z.object({ id: Id, name: z.string(), description: z.string(), skillBonus: z.record(Id, z.number().int()).default({}) }).strict()).default([]),
  nightVision: z.boolean().default(false),
}).strict();
export type RaceDef = z.infer<typeof RaceDefZ>;

export const CombatAbilityZ = z.object({
  id: Id,
  name: z.string(),
  description: z.string(),
  cost: z.object({ stamina: z.number().int().optional(), mana: z.number().int().optional() }).strict(),
  kind: z.enum(['attack', 'heal', 'buff', 'debuff']),
  ability: z.enum(['str', 'dex', 'con', 'finesse', 'int', 'wis', 'cha']),
  dice: Dice.optional(),
  damageType: DamageType.optional(),
  toHitBonus: z.number().int().default(0),
  /** 對目標施加的狀態（debuff）或對自己（buff）。 */
  status: z.object({ id: Key, turns: z.number().int().positive() }).strict().optional(),
  /** 需要豁免時的 DC 基準：8 + 能力修正 + 熟練。 */
  save: AbilityId.optional(),
}).strict();
export type CombatAbility = z.infer<typeof CombatAbilityZ>;

export const ClassDefZ = z.object({
  id: Id, name: z.string(), playable: z.boolean(), summary: z.string(), description: z.string(),
  primary: z.array(AbilityId),
  hpBase: z.number().int(), staminaBase: z.number().int(), manaBase: z.number().int(),
  skillRanks: z.record(Id, z.number().int()),
  weaponTags: z.array(Key),
  armorTags: z.array(Key),
  startingItems: z.array(z.object({ item: Id, qty: z.number().int().positive(), equip: z.boolean().optional() }).strict()),
  abilities: z.array(CombatAbilityZ),
  checkMods: z.array(CheckModZ).default([]),
}).strict();
export type ClassDef = z.infer<typeof ClassDefZ>;

export const BackgroundDefZ = z.object({
  id: Id, name: z.string(), playable: z.boolean(), summary: z.string(), description: z.string(),
  money: z.number().int().min(0),
  items: z.array(z.object({ item: Id, qty: z.number().int().positive() }).strict()),
  skillRanks: z.record(Id, z.number().int()),
  flags: z.array(Key).default([]),
  relationships: z.array(z.object({ npc: Id, axes: z.record(RelAxis, z.number()) }).strict()).default([]),
  intro: z.string(),
}).strict();
export type BackgroundDef = z.infer<typeof BackgroundDefZ>;

export const TraitDefZ = z.object({
  id: Id, name: z.string(), description: z.string(),
  excludes: z.array(Id).default([]),
  checkMods: z.array(CheckModZ).default([]),
  needRates: z.record(NeedId, z.number()).default({}),
  /** 用於日記與 NPC 反應的行為傾向說明。 */
  tendency: z.string(),
}).strict();
export type TraitDef = z.infer<typeof TraitDefZ>;

// ───────────────────────── NPC ─────────────────────────
export const ScheduleEntryZ = z.object({
  from: z.number().min(0).max(24),
  to: z.number().min(0).max(24),
  days: z.array(z.number().int().min(0).max(6)).optional(),
  weather: z.array(WeatherKind).optional(),
  when: ConditionZ.optional(),
  location: Id,
  activity: z.string(),
  /** 是否可以交談（睡覺、專注工作時為 false）。 */
  available: z.boolean().default(true),
}).strict();
export type ScheduleEntry = z.infer<typeof ScheduleEntryZ>;

export const TopicZ = z.object({
  id: Key,
  label: z.string(),
  when: ConditionZ.optional(),
  /** 條件不足時 NPC 的推託（例如信任不夠）。 */
  require: ConditionZ.optional(),
  refusal: z.string().optional(),
  text: TextZ,
  effects: z.array(EffectZ).optional(),
  once: z.boolean().optional(),
  /** 選了之後從話題選單隱藏。 */
  hideAfter: z.boolean().optional(),
  choices: z.array(ChoiceZ).optional(),
}).strict();
export type Topic = z.infer<typeof TopicZ>;

export const AxesZ = z.record(RelAxis, z.number());

/** 立繪參數：全部是調色盤鍵或數值，由向量立繪元件繪製。 */
export const LookZ = z.object({
  skin: z.string(), hair: z.string(), hairStyle: z.enum(['short', 'long', 'bun', 'braid', 'bald', 'ponytail', 'messy', 'cap']), eyes: z.string(),
  ears: z.enum(['round', 'pointed', 'fox', 'wolf', 'hare', 'cat']).default('round'),
  beard: z.enum(['none', 'short', 'long']).default('none'),
  outfit: z.string(), accent: z.string(),
  extra: z.enum(['none', 'glasses', 'scar', 'freckles', 'headband']).default('none'),
  tall: z.number().min(0.7).max(1.1).default(1),
}).strict();
export type Look = z.infer<typeof LookZ>;

export const NpcDefZ = z.object({
  id: Id,
  name: z.string(),
  fullName: z.string(),
  /** 尚未互相介紹前，玩家看到的稱呼。 */
  unknownName: z.string(),
  age: z.number().int().min(0),
  race: Id,
  gender: z.string(),
  pronoun: z.enum(['他', '她', '祂', 'TA', '牠']),
  occupation: z.string(),
  appearance: z.string(),
  personality: z.array(z.string()),
  voice: z.string(),
  bio: z.array(z.object({ familiarity: z.number(), text: z.string() }).strict()),
  goals: z.array(z.string()),
  secret: z.string().optional(),
  likes: z.array(Key),
  dislikes: z.array(Key),
  loved: z.array(Id).default([]),
  home: Id,
  schedule: z.array(ScheduleEntryZ).min(1),
  greetings: TextZ,
  smalltalk: TextZ,
  topics: z.array(TopicZ),
  observe: TextZ,
  playerRel: AxesZ.default({}),
  npcRels: z.array(z.object({ npc: Id, axes: AxesZ, label: z.string() }).strict()).default([]),
  romanceable: z.boolean().default(false),
  shop: Id.optional(),
  /** 社交傾向 0–1：決定 NPC 主動社交與關係成長速度。 */
  sociability: z.number().min(0).max(1),
  look: LookZ,
  companion: z.object({
    role: z.string(),
    hp: z.number().int().positive(), ac: z.number().int(), toHit: z.number().int(),
    damage: Dice, damageType: DamageType, attackName: z.string(),
    /** 夥伴的支援能力：生命低於比例時治療玩家（每 N 回合一次）。 */
    support: z.object({ name: z.string(), dice: Dice, below: z.number().min(0).max(1), every: z.number().int().positive(), text: z.string() }).strict().optional(),
    joinText: z.string(), leaveText: z.string(),
  }).strict().optional(),
  /** 同行時進入地點會說的話。 */
  banter: z.array(z.object({ id: Key, location: Id.optional(), when: ConditionZ.optional(), text: TextZ, cooldownHours: z.number().min(0).default(24) }).strict()).default([]),
}).strict().superRefine((n, ctx) => {
  if (n.romanceable && n.age < 18) ctx.addIssue({ code: 'custom', message: `${n.id}：未成年角色不得設為可戀愛` });
});
export type NpcDef = z.infer<typeof NpcDefZ>;

/** NPC 之間在同一地點時可能自發的互動（區域模擬層）。 */
export const NpcSceneZ = z.object({
  id: Id,
  a: Id,
  b: Id,
  when: ConditionZ.optional(),
  chance: z.number().min(0).max(1),
  text: TextZ,
  effects: z.array(EffectZ).default([]),
  cooldownHours: z.number().min(0),
}).strict();
export type NpcScene = z.infer<typeof NpcSceneZ>;

// ───────────────────────── Economy ─────────────────────────
export const ShopDefZ = z.object({
  id: Id,
  name: z.string(),
  owner: Id,
  location: Id,
  stock: z.array(z.object({ item: Id, qty: z.number().int().positive(), restockDays: z.number().int().positive() }).strict()),
  buysCategories: z.array(z.enum(ITEM_CATEGORIES)),
  markup: z.number().positive(),
  buyRate: z.number().min(0).max(0.9),
  services: z.array(z.object({
    id: Key, label: z.string(), price: z.number().int().min(0), minutes: z.number().int().min(0),
    when: ConditionZ.optional(), text: TextZ, effects: z.array(EffectZ),
  }).strict()).default([]),
}).strict();
export type ShopDef = z.infer<typeof ShopDefZ>;

export const JobDefZ = z.object({
  id: Id,
  name: z.string(),
  employer: Id,
  location: Id,
  hours: z.tuple([z.number(), z.number()]),
  shiftHours: z.number().int().positive(),
  basePay: z.number().int().positive(),
  skill: Id,
  ability: AbilityId,
  dc: z.number().int(),
  needs: z.record(NeedId, z.number()),
  description: z.string(),
  text: z.object({ success: z.string(), partial: z.string(), failure: z.string() }).strict(),
  when: ConditionZ.optional(),
}).strict();
export type JobDef = z.infer<typeof JobDefZ>;

// ───────────────────────── Creatures & combat ─────────────────────────
export const CreatureDefZ = z.object({
  id: Id,
  name: z.string(),
  category: z.enum(['beast', 'bird', 'fish', 'insect', 'amphibian', 'spirit', 'aberration', 'humanoid']),
  habitat: z.array(Id),
  active: z.string(),
  diet: z.string(),
  description: z.string(),
  lore: z.array(z.object({ level: z.number().int().min(1).max(3), text: z.string() }).strict()).min(1),
  hostile: z.boolean(),
  stats: z.object({
    hp: z.number().int().positive(), ac: z.number().int(), toHit: z.number().int(), damage: Dice, damageType: DamageType,
    initiative: z.number().int(), resist: z.array(DamageType).default([]), weak: z.array(DamageType).default([]),
    immune: z.array(DamageType).default([]),
    /** 生命值低於此比例會嘗試逃跑。 */
    morale: z.number().min(0).max(1),
    attackName: z.string(),
    special: z.object({ name: z.string(), every: z.number().int().positive(), text: z.string(), status: z.object({ id: Key, turns: z.number().int().positive() }).strict().optional(), damage: Dice.optional() }).strict().optional(),
  }).strict().optional(),
  drops: z.array(z.object({ item: Id, chance: z.number().min(0).max(1), qty: z.tuple([z.number().int(), z.number().int()]) }).strict()).default([]),
}).strict();
export type CreatureDef = z.infer<typeof CreatureDefZ>;

export const EncounterDefZ = z.object({
  id: Id,
  name: z.string(),
  enemies: z.array(z.object({ creature: Id, count: z.number().int().positive() }).strict()).min(1),
  intro: TextZ,
  environment: z.array(z.object({
    id: Key, label: z.string(), ability: AbilityId, skill: Id.optional(), dc: z.number().int(),
    success: z.string(), failure: z.string(),
    damage: Dice.optional(), damageType: DamageType.optional(), enemyStatus: z.object({ id: Key, turns: z.number().int() }).strict().optional(),
    once: z.boolean().default(true),
  }).strict()).default([]),
  fleeDc: z.number().int(),
  negotiate: z.object({ ability: AbilityId, skill: Id, dc: z.number().int(), success: z.string(), failure: z.string() }).strict().optional(),
  victory: OutcomeZ,
  defeat: OutcomeZ,
  fled: OutcomeZ,
  negotiated: OutcomeZ.optional(),
}).strict();
export type EncounterDef = z.infer<typeof EncounterDefZ>;

// ───────────────────────── Quests ─────────────────────────
export const QuestDefZ = z.object({
  id: Id,
  title: z.string(),
  giver: Id.optional(),
  category: z.enum(['main', 'side', 'personal', 'town', 'profession']),
  summary: z.string(),
  stages: z.array(z.object({
    id: Key,
    journal: z.string(),
    /** 每次行動後檢查；成立即推進。 */
    advanceWhen: ConditionZ.optional(),
    to: Key.optional(),
    effects: z.array(EffectZ).default([]),
  }).strict()).min(1),
  rewards: z.array(EffectZ).default([]),
  failWhen: ConditionZ.optional(),
  failText: z.string().optional(),
  /** 可行的解法（用於任務頁的提示與測試），例如 combat、stealth、social、craft。 */
  solutions: z.array(z.string()).min(1),
}).strict();
export type QuestDef = z.infer<typeof QuestDefZ>;

// ───────────────────────── Calendar & lore ─────────────────────────
export const CalendarDefZ = z.object({
  daysPerMonth: z.number().int().positive(),
  months: z.array(z.object({ name: z.string(), season: Season }).strict()).length(12),
  weekdays: z.array(z.string()).length(7),
  moonCycleDays: z.number().int().positive(),
  moonPhases: z.array(z.string()).min(4),
  sunrise: z.record(Season, z.number()),
  sunset: z.record(Season, z.number()),
  startYear: z.number().int(),
  era: z.string(),
  festivals: z.array(z.object({ id: Id, name: z.string(), month: z.number().int().min(1).max(12), day: z.number().int().min(1), description: z.string() }).strict()),
}).strict();
export type CalendarDef = z.infer<typeof CalendarDefZ>;

export const LoreDefZ = z.object({ id: Id, title: z.string(), category: z.string(), text: z.string() }).strict();
export type LoreDef = z.infer<typeof LoreDefZ>;

/** 整個內容庫。 */
export interface ContentDB {
  version: string;
  skills: Map<string, SkillDef>;
  races: Map<string, RaceDef>;
  classes: Map<string, ClassDef>;
  backgrounds: Map<string, BackgroundDef>;
  traits: Map<string, TraitDef>;
  regions: Map<string, RegionDef>;
  locations: Map<string, LocationDef>;
  items: Map<string, ItemDef>;
  npcs: Map<string, NpcDef>;
  npcScenes: NpcScene[];
  events: Map<string, EventDef>;
  shops: Map<string, ShopDef>;
  jobs: Map<string, JobDef>;
  creatures: Map<string, CreatureDef>;
  encounters: Map<string, EncounterDef>;
  quests: Map<string, QuestDef>;
  lore: Map<string, LoreDef>;
  calendar: CalendarDef;
  /** 衍生索引：依地點與觸發類型分組的事件。 */
  eventIndex: Map<string, EventDef[]>;
  /** 物件 ID → 所在地點。 */
  objectIndex: Map<string, { location: string; object: ObjectDef }>;
}
