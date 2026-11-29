/**
 * 內容驗證器（跨檔案）：schema 只能檢查單筆資料的形狀，這裡檢查整個內容庫的一致性。
 *  - 懸空引用（指向不存在的 NPC、地點、物品、事件、任務、技能…）
 *  - 不可能的條件（同一個 all 裡同一旗標既要真又要假、技能等級超過上限、時段 from=to 以外的異常）
 *  - 無效效果（數量 0、任務階段不存在）
 *  - 循環依賴（事件自動連鎖成環、任務階段自動推進成環）
 *  - 模板錯誤（未知的 {標記}）
 *  - 孤兒內容（沒有任何地方引用的 follow 事件、遭遇）
 */
import type { Choice, Condition, ContentDB, Effect, Text } from './schema';

export interface ValidationReport { errors: string[]; warnings: string[] }

const TOKENS = new Set(['我', '我的', '名', '種族', '職業', '時段', '天氣']);

export function validateContent(db: ContentDB): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (where: string, msg: string) => errors.push(`${where}：${msg}`);
  const warn = (where: string, msg: string) => warnings.push(`${where}：${msg}`);
  const referencedEvents = new Set<string>();
  const referencedEncounters = new Set<string>();

  const has = {
    npc: (id: string) => db.npcs.has(id), loc: (id: string) => db.locations.has(id), item: (id: string) => db.items.has(id),
    quest: (id: string) => db.quests.has(id), event: (id: string) => db.events.has(id), skill: (id: string) => db.skills.has(id),
    creature: (id: string) => db.creatures.has(id), race: (id: string) => db.races.has(id), cls: (id: string) => db.classes.has(id),
    bg: (id: string) => db.backgrounds.has(id), trait: (id: string) => db.traits.has(id), enc: (id: string) => db.encounters.has(id),
    shop: (id: string) => db.shops.has(id), lore: (id: string) => db.lore.has(id),
  };

  function text(where: string, t: Text | string | undefined): void {
    if (!t) return;
    const list = typeof t === 'string' ? [t] : t.map((v) => v.text);
    if (typeof t !== 'string') t.forEach((v, i) => v.when && cond(`${where}.text[${i}]`, v.when));
    for (const s of list) {
      for (const m of s.matchAll(/\{([^{}]+)\}/g)) {
        const k = m[1]!;
        if (TOKENS.has(k)) continue;
        if ((k.startsWith('n:') || k.startsWith('代:')) && has.npc(k.slice(k.indexOf(':') + 1))) continue;
        err(where, `未知的文字標記 {${k}}`);
      }
    }
  }

  function cond(where: string, c: Condition | undefined): void {
    if (!c) return;
    switch (c.type) {
      case 'all': {
        c.of.forEach((x, i) => cond(`${where}.all[${i}]`, x));
        const flags = new Map<string, boolean>();
        for (const x of c.of) if (x.type === 'flag') {
          const v = x.is ?? true;
          if (flags.has(x.id) && flags.get(x.id) !== v) err(where, `不可能的條件：旗標 ${x.id} 同時要求真與假`);
          flags.set(x.id, v);
        }
        return;
      }
      case 'any': c.of.forEach((x, i) => cond(`${where}.any[${i}]`, x)); if (c.of.length === 0) err(where, 'any 是空的，永遠不成立'); return;
      case 'not': cond(`${where}.not`, c.cond); return;
      case 'item': if (!has.item(c.id)) err(where, `未知物品 ${c.id}`); return;
      case 'equipped': if (!has.item(c.id)) err(where, `未知物品 ${c.id}`); return;
      case 'location': c.in.forEach((l) => !has.loc(l) && err(where, `未知地點 ${l}`)); return;
      case 'race': c.in.forEach((l) => !has.race(l) && err(where, `未知種族 ${l}`)); return;
      case 'class': c.in.forEach((l) => !has.cls(l) && err(where, `未知職業 ${l}`)); return;
      case 'background': c.in.forEach((l) => !has.bg(l) && err(where, `未知背景 ${l}`)); return;
      case 'trait': if (!has.trait(c.id)) err(where, `未知個性 ${c.id}`); return;
      case 'skill':
        if (!has.skill(c.id)) err(where, `未知技能 ${c.id}`);
        if ((c.gte ?? 0) > 10) err(where, `技能等級上限是 10，條件 ≥${c.gte} 永遠不成立`);
        return;
      case 'ability': if ((c.gte ?? 0) > 22) err(where, `能力值條件 ≥${c.gte} 實際上無法達成`); return;
      case 'npcHere': case 'party': if (!has.npc(c.npc)) err(where, `未知 NPC ${c.npc}`); return;
      case 'npcAt': if (!has.npc(c.npc)) err(where, `未知 NPC ${c.npc}`); if (!has.loc(c.location)) err(where, `未知地點 ${c.location}`); return;
      case 'rel': case 'npcMemory': if (!has.npc(c.npc)) err(where, `未知 NPC ${c.npc}`); return;
      case 'quest': {
        const q = db.quests.get(c.id);
        if (!q) err(where, `未知任務 ${c.id}`);
        else if (c.stage && !q.stages.some((s) => s.id === c.stage)) err(where, `任務 ${c.id} 沒有階段 ${c.stage}`);
        return;
      }
      case 'eventSeen': if (!has.event(c.id)) err(where, `未知事件 ${c.id}`); return;
      case 'discovered': {
        const ok = c.kind === 'creature' ? has.creature(c.id) : c.kind === 'location' ? has.loc(c.id) : c.kind === 'lore' ? has.lore(c.id) : has.npc(c.id);
        if (!ok) err(where, `未知${c.kind} ${c.id}`);
        return;
      }
      case 'hour': if (c.from === c.to && c.from !== 0) warn(where, 'hour from 等於 to：視為全天'); return;
      default: return;
    }
  }

  function effects(where: string, list: readonly Effect[] | undefined): void {
    (list ?? []).forEach((e, i) => {
      const w = `${where}.effects[${i}]`;
      switch (e.type) {
        case 'item': if (!has.item(e.id)) err(w, `未知物品 ${e.id}`); if (e.delta === 0) err(w, '物品數量變化為 0'); return;
        case 'rel': case 'npcMood': case 'memory': if (!has.npc(e.npc)) err(w, `未知 NPC ${e.npc}`); return;
        case 'npcRel': if (!has.npc(e.a) || !has.npc(e.b)) err(w, `未知 NPC ${e.a}/${e.b}`); return;
        case 'npcOverride': if (!has.npc(e.npc)) err(w, `未知 NPC ${e.npc}`); if (!has.loc(e.location)) err(w, `未知地點 ${e.location}`); return;
        case 'quest': {
          const q = db.quests.get(e.id);
          if (!q) { err(w, `未知任務 ${e.id}`); return; }
          if (e.op === 'stage' && (!e.stage || !q.stages.some((s) => s.id === e.stage))) err(w, `任務 ${e.id} 沒有階段 ${e.stage}`);
          return;
        }
        case 'xp': if (!has.skill(e.skill)) err(w, `未知技能 ${e.skill}`); return;
        case 'move': case 'lodging': if (!has.loc(e.location)) err(w, `未知地點 ${e.location}`); return;
        case 'combat':
          if (!has.enc(e.encounter)) err(w, `未知遭遇 ${e.encounter}`);
          referencedEncounters.add(e.encounter);
          return;
        case 'event': if (!has.event(e.id)) err(w, `未知事件 ${e.id}`); referencedEvents.add(e.id); return;
        case 'openShop': if (!has.shop(e.shop)) err(w, `未知商店 ${e.shop}`); return;
        case 'party': if (!has.npc(e.npc)) err(w, `未知 NPC ${e.npc}`); else if (!db.npcs.get(e.npc)!.companion) err(w, `${e.npc} 沒有同伴資料`); return;
        case 'discover': {
          const ok = e.kind === 'creature' ? has.creature(e.id) : e.kind === 'location' ? has.loc(e.id) : e.kind === 'lore' ? has.lore(e.id) : has.npc(e.id);
          if (!ok) err(w, `未知${e.kind} ${e.id}`);
          return;
        }
        case 'counter': if (e.delta === undefined && e.set === undefined) warn(w, 'counter 沒有 delta 也沒有 set，預設 +1'); return;
        default: return;
      }
    });
  }

  function choices(where: string, list: readonly Choice[] | undefined): void {
    const ids = new Set<string>();
    (list ?? []).forEach((c) => {
      const w = `${where}.${c.id}`;
      if (ids.has(c.id)) err(where, `重複的選項 ID ${c.id}`);
      ids.add(c.id);
      cond(w, c.when); cond(w, c.require);
      if (c.check?.skill && !has.skill(c.check.skill)) err(w, `未知技能 ${c.check.skill}`);
      c.check?.dcMods?.forEach((m, i) => cond(`${w}.dcMods[${i}]`, m.when));
      const outs = c.outcomes ? Object.entries(c.outcomes) : c.result ? [['result', c.result] as const] : [];
      for (const [k, o] of outs) {
        if (!o) continue;
        text(`${w}.${k}`, o.text);
        effects(`${w}.${k}`, o.effects);
        if (o.next) { if (!has.event(o.next)) err(`${w}.${k}`, `未知後續事件 ${o.next}`); referencedEvents.add(o.next); }
      }
    });
  }

  // 種族／職業／背景
  for (const r of db.races.values()) for (const s of Object.keys(r.skillBonus)) if (!has.skill(s)) err(r.id, `未知技能 ${s}`);
  for (const c of db.classes.values()) {
    for (const s of Object.keys(c.skillRanks)) if (!has.skill(s)) err(c.id, `未知技能 ${s}`);
    for (const it of c.startingItems) {
      if (!has.item(it.item)) err(c.id, `未知起始物品 ${it.item}`);
      else if (it.equip && !db.items.get(it.item)!.equip) err(c.id, `${it.item} 標記為裝備但不能裝備`);
    }
  }
  for (const b of db.backgrounds.values()) {
    for (const s of Object.keys(b.skillRanks)) if (!has.skill(s)) err(b.id, `未知技能 ${s}`);
    for (const it of b.items) if (!has.item(it.item)) err(b.id, `未知物品 ${it.item}`);
    for (const r of b.relationships) if (!has.npc(r.npc)) err(b.id, `未知 NPC ${r.npc}`);
  }
  for (const t of db.traits.values()) for (const x of t.excludes) {
    if (!has.trait(x)) err(t.id, `互斥對象不存在 ${x}`);
    else if (!db.traits.get(x)!.excludes.includes(t.id)) err(t.id, `互斥必須雙向：${x} 沒有排除 ${t.id}`);
  }
  // 地點
  for (const l of db.locations.values()) {
    if (!db.regions.has(l.region)) err(l.id, `未知區域 ${l.region}`);
    text(l.id, l.description);
    for (const e of l.exits) {
      if (!has.loc(e.to)) err(l.id, `出口指向不存在的地點 ${e.to}`);
      else if (!db.locations.get(e.to)!.exits.some((b) => b.to === l.id)) warn(l.id, `單向出口 → ${e.to}`);
      cond(`${l.id}.exit`, e.require);
    }
    for (const o of l.objects) { cond(o.id, o.when); text(o.id, o.description); choices(o.id, o.interactions); if (o.interactions.length === 0) err(o.id, '物件沒有任何互動'); }
    for (const g of l.gather) { if (!has.item(g.item)) err(l.id, `採集物品不存在 ${g.item}`); if (!has.skill(g.skill)) err(l.id, `未知技能 ${g.skill}`); }
    for (const f of l.fishing ?? []) { if (!has.item(f.item)) err(l.id, `魚不存在 ${f.item}`); if (f.creature && !has.creature(f.creature)) err(l.id, `未知生物 ${f.creature}`); }
    l.ambient.forEach((a, i) => { cond(`${l.id}.ambient[${i}]`, a.when); text(`${l.id}.ambient[${i}]`, a.text); });
  }
  // 物品
  for (const it of db.items.values()) {
    if (it.use) { effects(it.id, it.use.effects); text(it.id, it.use.text); }
    if (it.equip?.skill && !has.skill(it.equip.skill)) err(it.id, `未知技能 ${it.equip.skill}`);
  }
  // NPC
  for (const n of db.npcs.values()) {
    if (!has.race(n.race)) err(n.id, `未知種族 ${n.race}`);
    if (!has.loc(n.home)) err(n.id, `住處不存在 ${n.home}`);
    n.schedule.forEach((s, i) => { if (!has.loc(s.location)) err(`${n.id}.schedule[${i}]`, `未知地點 ${s.location}`); cond(`${n.id}.schedule[${i}]`, s.when); });
    for (const l of n.loved) if (!has.item(l)) err(n.id, `最愛物品不存在 ${l}`);
    for (const r of n.npcRels) if (!has.npc(r.npc)) err(n.id, `關係對象不存在 ${r.npc}`);
    if (n.shop && !has.shop(n.shop)) err(n.id, `商店不存在 ${n.shop}`);
    text(`${n.id}.greetings`, n.greetings); text(`${n.id}.smalltalk`, n.smalltalk); text(`${n.id}.observe`, n.observe);
    for (const b of n.banter) { cond(`${n.id}.banter.${b.id}`, b.when); text(`${n.id}.banter.${b.id}`, b.text); if (b.location && !has.loc(b.location)) err(n.id, `旁白地點不存在 ${b.location}`); }
    if (n.companion && !n.romanceable && n.age < 18) err(n.id, '未成年角色不能成為戰鬥同伴');
    if (n.topics.length === 0) err(n.id, '缺少對話話題');
    const tids = new Set<string>();
    for (const t of n.topics) {
      const w = `${n.id}.topic.${t.id}`;
      if (tids.has(t.id)) err(n.id, `重複話題 ${t.id}`);
      tids.add(t.id);
      cond(w, t.when); cond(w, t.require); text(w, t.text); effects(w, t.effects); choices(w, t.choices);
    }
  }
  for (const sc of db.npcScenes) {
    if (!has.npc(sc.a) || !has.npc(sc.b)) err(sc.id, '場景角色不存在');
    cond(sc.id, sc.when); text(sc.id, sc.text); effects(sc.id, sc.effects);
  }
  // 事件
  for (const ev of db.events.values()) {
    if (!ev.locations && !['time', 'follow', 'sleep'].includes(ev.trigger)) err(ev.id, `${ev.trigger} 事件必須指定地點`);
    ev.locations?.forEach((l) => !has.loc(l) && err(ev.id, `未知地點 ${l}`));
    if (ev.locations?.length === 0) err(ev.id, 'locations 是空陣列，永遠不會觸發');
    cond(ev.id, ev.when); text(ev.id, ev.text); effects(ev.id, ev.effects); choices(ev.id, ev.choices);
    if (ev.choices.length === 0 && !ev.once && ev.cooldownHours === undefined && ev.trigger !== 'follow') warn(ev.id, '沒有選項也沒有冷卻，可能每次都觸發');
    for (const e of ev.effects ?? []) if (e.type === 'event') referencedEvents.add(e.id);
  }
  // 事件自動連鎖的循環（只看事件本身的 effects，不看玩家選項）。
  const auto = new Map<string, string[]>();
  for (const ev of db.events.values()) auto.set(ev.id, (ev.effects ?? []).filter((e) => e.type === 'event').map((e) => (e as { id: string }).id));
  const color = new Map<string, number>();
  const visit = (id: string, stack: string[]): void => {
    color.set(id, 1);
    for (const nx of auto.get(id) ?? []) {
      if (color.get(nx) === 1) err(id, `事件自動連鎖形成循環：${[...stack, id, nx].join(' → ')}`);
      else if (!color.get(nx)) visit(nx, [...stack, id]);
    }
    color.set(id, 2);
  };
  for (const id of auto.keys()) if (!color.get(id)) visit(id, []);
  // 商店、工作
  for (const s of db.shops.values()) {
    if (!has.npc(s.owner)) err(s.id, `店主不存在 ${s.owner}`);
    if (!has.loc(s.location)) err(s.id, `地點不存在 ${s.location}`);
    for (const e of s.stock) if (!has.item(e.item)) err(s.id, `商品不存在 ${e.item}`);
    if (s.buyRate > 0.55) err(s.id, `收購率 ${s.buyRate} 太高，會造成買低賣高的無限金錢`);
    if (s.markup < 1) err(s.id, 'markup 不可小於 1');
    for (const sv of s.services) { cond(`${s.id}.${sv.id}`, sv.when); text(`${s.id}.${sv.id}`, sv.text); effects(`${s.id}.${sv.id}`, sv.effects); }
    const owner = db.npcs.get(s.owner);
    if (owner && !owner.schedule.some((e) => e.location === s.location && e.available)) err(s.id, '店主的行程從不出現在店裡，商店永遠不會開');
  }
  for (const j of db.jobs.values()) {
    if (!has.npc(j.employer)) err(j.id, `雇主不存在 ${j.employer}`);
    if (!has.loc(j.location)) err(j.id, `地點不存在 ${j.location}`);
    if (!has.skill(j.skill)) err(j.id, `未知技能 ${j.skill}`);
    cond(j.id, j.when);
  }
  // 生物與遭遇
  for (const c of db.creatures.values()) {
    for (const h of c.habitat) if (!has.loc(h)) err(c.id, `棲地不存在 ${h}`);
    for (const d of c.drops) if (!has.item(d.item)) err(c.id, `掉落物不存在 ${d.item}`);
  }
  for (const e of db.encounters.values()) {
    for (const g of e.enemies) {
      const c = db.creatures.get(g.creature);
      if (!c) err(e.id, `未知生物 ${g.creature}`);
      else if (!c.stats) err(e.id, `${g.creature} 沒有戰鬥數值`);
    }
    for (const env of e.environment) if (env.skill && !has.skill(env.skill)) err(e.id, `未知技能 ${env.skill}`);
    if (e.negotiate && !has.skill(e.negotiate.skill)) err(e.id, `未知技能 ${e.negotiate.skill}`);
    for (const [k, o] of [['victory', e.victory], ['defeat', e.defeat], ['fled', e.fled], ['negotiated', e.negotiated]] as const) {
      if (!o) continue;
      text(`${e.id}.${k}`, o.text); effects(`${e.id}.${k}`, o.effects);
      if (o.next) { if (!has.event(o.next)) err(e.id, `未知後續事件 ${o.next}`); referencedEvents.add(o.next); }
    }
    if (e.negotiate && !e.negotiated) err(e.id, '有談判設定但缺少 negotiated 結果');
  }
  // 任務
  for (const q of db.quests.values()) {
    if (q.giver && !has.npc(q.giver)) err(q.id, `委託人不存在 ${q.giver}`);
    const ids = new Set(q.stages.map((s) => s.id));
    for (const s of q.stages) {
      cond(`${q.id}.${s.id}`, s.advanceWhen);
      effects(`${q.id}.${s.id}`, s.effects);
      if (s.to && s.to !== 'complete' && !ids.has(s.to)) err(q.id, `階段 ${s.id} 指向不存在的階段 ${s.to}`);
    }
    // 自動推進的循環
    const next = new Map(q.stages.filter((s) => s.advanceWhen && s.to && s.to !== 'complete').map((s) => [s.id, s.to!]));
    for (const start of next.keys()) {
      const seen = new Set<string>();
      for (let cur: string | undefined = start; cur; cur = next.get(cur)) {
        if (seen.has(cur)) { err(q.id, `任務階段自動推進形成循環（從 ${start}）`); break; }
        seen.add(cur);
      }
    }
    effects(`${q.id}.rewards`, q.rewards);
    cond(`${q.id}.failWhen`, q.failWhen);
  }
  // 孤兒內容
  for (const ev of db.events.values()) if (ev.trigger === 'follow' && !referencedEvents.has(ev.id) && ev.id !== 'ev.intro_arrival') warn(ev.id, 'follow 事件沒有被任何地方引用');
  for (const e of db.encounters.keys()) if (!referencedEncounters.has(e)) warn(e, '遭遇沒有被任何事件引用');
  return { errors, warnings };
}
