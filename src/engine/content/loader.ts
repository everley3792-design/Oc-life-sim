/**
 * 內容載入：把原始 JSON（依路徑分類）解析成 ContentDB。
 * 純函式：遊戲執行期、測試、驗證工具共用同一份邏輯。
 */
import { z } from 'zod';
import {
  BackgroundDefZ, CalendarDefZ, ClassDefZ, CreatureDefZ, EncounterDefZ, EventDefZ, ItemDefZ, JobDefZ, LocationDefZ, LoreDefZ,
  NpcDefZ, NpcSceneZ, QuestDefZ, RaceDefZ, RegionDefZ, ShopDefZ, SkillDefZ, TraitDefZ, type ContentDB, type EventDef,
} from './schema';

export class ContentError extends Error {
  constructor(readonly issues: string[]) {
    super(`內容載入失敗：\n${issues.join('\n')}`);
  }
}

const KINDS = {
  skills: SkillDefZ, races: RaceDefZ, classes: ClassDefZ, backgrounds: BackgroundDefZ, traits: TraitDefZ,
  regions: RegionDefZ, locations: LocationDefZ, items: ItemDefZ, npcs: NpcDefZ, npcScenes: NpcSceneZ, events: EventDefZ,
  shops: ShopDefZ, jobs: JobDefZ, creatures: CreatureDefZ, encounters: EncounterDefZ, quests: QuestDefZ, lore: LoreDefZ,
} as const;
type Kind = keyof typeof KINDS;

/** 路徑 → 種類。例如 content/npcs/orm.json → npcs。 */
export function kindOf(path: string): Kind | 'calendar' | 'manifest' | null {
  const p = path.replace(/\\/g, '/');
  if (p.endsWith('manifest.json')) return 'manifest';
  if (p.endsWith('rules/calendar.json')) return 'calendar';
  const m = /content\/(?:[a-z_]+\/)*?([a-z_]+)(?:\/[a-z0-9_]+)?\.json$/.exec(p);
  const seg = p.split('/');
  const dir = seg[seg.length - 2]!;
  const file = seg[seg.length - 1]!.replace('.json', '');
  const map: Record<string, Kind> = {
    skills: 'skills', races: 'races', classes: 'classes', backgrounds: 'backgrounds', traits: 'traits', regions: 'regions',
    locations: 'locations', items: 'items', npcs: 'npcs', npc_scenes: 'npcScenes', events: 'events', shops: 'shops', jobs: 'jobs',
    creatures: 'creatures', encounters: 'encounters', quests: 'quests', lore: 'lore',
  };
  void m;
  return map[file] ?? map[dir] ?? null;
}

function fmt(path: string, err: z.ZodError): string[] {
  return err.issues.map((i) => `${path} → ${i.path.join('.')}: ${i.message}`);
}

export function buildContent(files: Record<string, unknown>): ContentDB {
  const issues: string[] = [];
  const buckets: Record<Kind, unknown[]> = Object.fromEntries(Object.keys(KINDS).map((k) => [k, []])) as unknown as Record<Kind, unknown[]>;
  let calendar: ContentDB['calendar'] | null = null;
  let version = '0';
  const origin = new Map<string, string>();
  for (const [path, data] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const kind = kindOf(path);
    if (!kind) { issues.push(`${path}：無法判斷內容種類`); continue; }
    if (kind === 'manifest') { version = String((data as { version?: string }).version ?? '0'); continue; }
    if (kind === 'calendar') {
      const r = CalendarDefZ.safeParse(data);
      if (r.success) calendar = r.data; else issues.push(...fmt(path, r.error));
      continue;
    }
    const arr = Array.isArray(data) ? data : [data];
    arr.forEach((entry, i) => {
      const r = (KINDS[kind] as z.ZodTypeAny).safeParse(entry);
      if (!r.success) { issues.push(...fmt(`${path}[${i}]`, r.error)); return; }
      const id = (r.data as { id: string }).id;
      const key = `${kind}:${id}`;
      if (origin.has(key)) issues.push(`重複的 ID：${id}（${origin.get(key)} 與 ${path}）`);
      origin.set(key, path);
      buckets[kind].push(r.data);
    });
  }
  if (!calendar) issues.push('缺少 rules/calendar.json');
  if (issues.length) throw new ContentError(issues);
  const toMap = <T extends { id: string }>(xs: unknown[]) => new Map((xs as T[]).map((x) => [x.id, x]));
  const db: ContentDB = {
    version,
    skills: toMap(buckets.skills), races: toMap(buckets.races), classes: toMap(buckets.classes), backgrounds: toMap(buckets.backgrounds),
    traits: toMap(buckets.traits), regions: toMap(buckets.regions), locations: toMap(buckets.locations), items: toMap(buckets.items),
    npcs: toMap(buckets.npcs), npcScenes: buckets.npcScenes as ContentDB['npcScenes'], events: toMap(buckets.events),
    shops: toMap(buckets.shops), jobs: toMap(buckets.jobs), creatures: toMap(buckets.creatures), encounters: toMap(buckets.encounters),
    quests: toMap(buckets.quests), lore: toMap(buckets.lore), calendar: calendar!, eventIndex: new Map(), objectIndex: new Map(),
  };
  for (const ev of db.events.values()) {
    const locs = ev.locations ?? ['*'];
    for (const l of locs) {
      const k = `${ev.trigger}:${l}`;
      const list = db.eventIndex.get(k) ?? [];
      list.push(ev as EventDef);
      db.eventIndex.set(k, list);
    }
  }
  for (const loc of db.locations.values()) for (const o of loc.objects) db.objectIndex.set(o.id, { location: loc.id, object: o });
  return db;
}
