/**
 * 內容驗證 CLI：npm run validate:content
 * 讀取 content/ 下的所有 JSON → schema 驗證 → 跨檔案引用驗證 → 內容統計。
 * 有任何錯誤時以非零狀態結束（給 CI 用）。
 */
import { ContentError } from '../src/engine/content/loader';
import { validateContent } from '../src/engine/content/validator';
import { loadContentFromDisk } from './disk-content';

try {
  const db = loadContentFromDisk();
  const { errors, warnings } = validateContent(db);
  const objects = [...db.locations.values()].reduce((s, l) => s + l.objects.length, 0);
  console.log(`內容版本 ${db.version}`);
  console.log(`種族 ${db.races.size}｜職業 ${db.classes.size}｜背景 ${db.backgrounds.size}｜個性 ${db.traits.size}｜技能 ${db.skills.size}`);
  console.log(`地點 ${db.locations.size}｜物件 ${objects}｜NPC ${db.npcs.size}｜NPC 場景 ${db.npcScenes.length}｜事件 ${db.events.size}`);
  console.log(`物品 ${db.items.size}｜商店 ${db.shops.size}｜工作 ${db.jobs.size}｜生物 ${db.creatures.size}｜遭遇 ${db.encounters.size}｜任務 ${db.quests.size}｜知識 ${db.lore.size}`);
  for (const w of warnings) console.log(`⚠ ${w}`);
  for (const e of errors) console.log(`✖ ${e}`);
  console.log(errors.length ? `\n${errors.length} 個錯誤、${warnings.length} 個警告。` : `\n驗證通過（${warnings.length} 個警告）。`);
  process.exit(errors.length ? 1 : 0);
} catch (e) {
  if (e instanceof ContentError) { console.log(e.issues.map((x) => `✖ ${x}`).join('\n')); process.exit(1); }
  throw e;
}

