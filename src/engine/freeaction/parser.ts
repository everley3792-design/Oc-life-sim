/**
 * 自由輸入行動（本機規則式，不需網路或大模型）。
 *
 *   玩家輸入 → 正規化 → 作弊／越權偵測 → 分句（「去市場買食物」→ 去市場｜買食物）
 *   → 每句：動詞辨識（同義詞字典）＋實體辨識（人物、地點、物件、物品、話題）
 *   → 轉成引擎 Command（之後照一般規則驗證與執行）
 *
 * 自由輸入永遠不能直接改數值：它只會產生一般玩家也能下的指令。
 * 解析不了時，回覆原因並列出現在能做的事。
 */
import type { Ctx } from '../core/context';
import type { Command } from '../game';
import { npcPresent } from '../rules/conditions';
import { evalCond } from '../rules/conditions';
import { shopOpen } from '../economy/shop';
import { ACTIVITIES } from '../world/activities';
import { findPath } from '../world/travel';
import { npcName } from '../narrative/text';

export interface ParseResult { commands: Command[]; reply?: string; intent: string }

const FILLER = /^(我|我們)?(想要|想|要|打算|準備|試著|嘗試|決定|來|先|就)+/;
const PUNCT = /[，。！？、；：,.!?;:"'「」『』（）()\s]+/g;

const CN_NUM: Record<string, number> = { 一: 1, 兩: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 };

export function parseNumber(s: string): number | null {
  const m = /(\d+(?:\.\d+)?)/.exec(s);
  if (m) return Number(m[1]);
  const c = /([一兩二三四五六七八九十半]+)/.exec(s);
  if (!c) return null;
  const t = c[1]!;
  if (t === '十') return 10;
  if (t.startsWith('十')) return 10 + (CN_NUM[t[1]!] ?? 0);
  if (t.length === 2 && t[1] === '十') return (CN_NUM[t[0]!] ?? 1) * 10;
  if (t.length === 3 && t[1] === '十') return (CN_NUM[t[0]!] ?? 1) * 10 + (CN_NUM[t[2]!] ?? 0);
  return CN_NUM[t[0]!] ?? null;
}

const CHEAT = [
  /(獲得|得到|拿到|增加|變出|給我|生出|印出|加)\s*([\d一二三四五六七八九十百千萬億兩]+)\s*(枚|個|點|塊|顆|級)?\s*(金幣|金子|金|銀幣|銀|銅幣|銅|錢|經驗|等級|生命|血|屬性|能力)/,
  /(無敵|滿級|作弊|開掛|上帝模式|秒殺|變成神|全部技能|修改數值|刷錢)/,
  /(我|直接)(是|變成)(國王|神|最強|有錢人|富翁)/,
];

interface Lexicon { intent: string; words: string[] }
const VERBS: Lexicon[] = [
  { intent: 'help', words: ['幫助', '說明', '能做什麼', '可以做什麼', '指令', 'help'] },
  { intent: 'ask', words: ['詢問', '打聽', '請教', '請問', '問問', '問'] },
  { intent: 'haggle', words: ['討價還價', '交換條件', '談條件', '殺價', '議價', '講價', '算便宜', '便宜一點', '打折'] },
  { intent: 'buy', words: ['購買', '採購', '買'] },
  { intent: 'sell', words: ['賣掉', '出售', '販售', '賣'] },
  { intent: 'gift', words: ['送給', '贈送', '送', '給'] },
  { intent: 'invite', words: ['邀請', '請客', '約'] },
  { intent: 'observe', words: ['偷偷觀察', '觀察', '偷看', '盯著', '打量', '注視', '看著', '偷聽'] },
  { intent: 'talk', words: ['聊天', '交談', '說話', '搭話', '打招呼', '攀談', '聊聊', '聊', '找'] },
  { intent: 'attack', words: ['攻擊', '砍', '揍', '殺', '打'] },
  { intent: 'steal', words: ['偷', '扒', '順手牽羊', '搶'] },
  { intent: 'fish', words: ['釣魚', '垂釣', '釣'] },
  { intent: 'gather', words: ['採集', '摘', '採', '挖', '撿'] },
  { intent: 'explore', words: ['探索', '搜索', '搜尋', '四處看看', '到處看看', '探查', '巡視'] },
  { intent: 'work', words: ['打工', '工作', '上班', '幫忙'] },
  { intent: 'sleep', words: ['睡覺', '就寢', '上床', '睡'] },
  { intent: 'bath', words: ['洗澡', '沐浴', '泡澡'] },
  { intent: 'wash', words: ['洗臉', '洗手', '梳洗', '整理儀容'] },
  { intent: 'toilet', words: ['上廁所', '如廁', '廁所', '尿尿', '解手'] },
  { intent: 'drink_water', words: ['喝水'] },
  { intent: 'warm', words: ['烤火', '取暖'] },
  { intent: 'rest', words: ['休息', '坐下', '歇一下', '歇'] },
  { intent: 'wait', words: ['等待', '等', '消磨時間', '發呆'] },
  { intent: 'eat', words: ['吃', '喝', '食用', '飲用', '品嘗'] },
  { intent: 'equip', words: ['裝備', '穿上', '換上', '拿起', '握住'] },
  { intent: 'use', words: ['使用', '用'] },
  { intent: 'look', words: ['環顧四周', '看看四周', '這裡有什麼', '四周', '環顧', '看看', '查看', '檢查', '調查'] },
  { intent: 'travel', words: ['前往', '走去', '走到', '回到', '回去', '進入', '離開', '去', '到', '回'] },
  { intent: 'leave', words: ['結束對話', '告辭', '再見', '離開對話'] },
];

const FOOD_WORDS = ['食物', '吃的', '東西吃', '食材', '糧食', '晚餐', '早餐', '午餐', '飯'];
const DRINK_WORDS = ['喝的', '飲料', '酒'];

function findVerb(s: string): { intent: string; word: string; index: number } | null {
  let best: { intent: string; word: string; index: number } | null = null;
  for (const v of VERBS) {
    for (const w of v.words) {
      const i = s.indexOf(w);
      if (i < 0) continue;
      // 較早出現、較長的動詞優先；但專門的意圖（ask、haggle…）列在前面，同位置時勝出。
      if (!best || i < best.index || (i === best.index && w.length > best.word.length)) best = { intent: v.intent, word: w, index: i };
    }
  }
  return best;
}

interface Match { id: string; len: number; index: number }

function bestMatch(s: string, entries: { id: string; names: string[] }[]): Match | null {
  let best: Match | null = null;
  for (const e of entries) {
    for (const n of e.names) {
      if (!n) continue;
      const i = s.indexOf(n);
      if (i >= 0 && (!best || n.length > best.len)) best = { id: e.id, len: n.length, index: i };
    }
  }
  return best;
}

function npcEntries(ctx: Ctx, presentOnly: boolean) {
  return [...ctx.db.npcs.values()]
    .filter((n) => !presentOnly || npcPresent(ctx, n.id))
    .map((n) => ({
      id: n.id,
      names: [n.unknownName, ...n.aliases, ...(ctx.gs.player.known.includes(n.id) ? [n.name, n.fullName] : [])],
    }));
}

function findNpc(ctx: Ctx, s: string): string | null {
  const here = bestMatch(s, npcEntries(ctx, true));
  if (here) return here.id;
  const anywhere = bestMatch(s, npcEntries(ctx, false));
  if (anywhere) return anywhere.id;
  if (/(那個人|那名|陌生人|他|她|對方|老闆|店主|店員|你)/.test(s)) {
    const scene = ctx.gs.scene;
    if (scene?.kind === 'dialogue') return scene.npc;
    const shopHere = [...ctx.db.shops.values()].find((x) => x.location === ctx.gs.player.location);
    if (/(老闆|店主|店員)/.test(s) && shopHere) return shopHere.owner;
    const present = [...ctx.db.npcs.keys()].filter((id) => npcPresent(ctx, id));
    if (/陌生人|那名|那個人/.test(s)) {
      const stranger = present.find((id) => !ctx.gs.player.known.includes(id));
      if (stranger) return stranger;
    }
    if (present.length === 1) return present[0]!;
  }
  return null;
}

function findLocation(ctx: Ctx, s: string): string | null {
  const known = [...ctx.db.locations.values()]
    // 公開地點（有出入口的）都算常識：鎮上的人都知道森林在北邊。私人住處不在其中。
    .filter((l) => l.exits.length > 0)
    .map((l) => ({ id: l.id, names: [l.name, ...l.aliases] }));
  return bestMatch(s, known)?.id ?? null;
}

function findObject(ctx: Ctx, s: string): string | null {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  const objs = loc.objects.filter((o) => !o.when || evalCond(ctx, o.when)).map((o) => ({ id: o.id, names: [o.name, ...o.aliases] }));
  return bestMatch(s, objs)?.id ?? null;
}

function findItem(ctx: Ctx, s: string, pool: 'inventory' | 'shop' | 'any'): string | null {
  const inv = Object.keys(ctx.gs.player.inventory);
  const shop = [...ctx.db.shops.values()].filter((x) => x.location === ctx.gs.player.location).flatMap((x) => x.stock.map((e) => e.item));
  const ids = pool === 'inventory' ? inv : pool === 'shop' ? shop : [...new Set([...inv, ...shop])];
  return bestMatch(s, ids.map((id) => ({ id, names: [ctx.db.items.get(id)!.name, ...ctx.db.items.get(id)!.aliases] })))?.id ?? null;
}

function shopHere(ctx: Ctx): string | null {
  return [...ctx.db.shops.values()].find((x) => x.location === ctx.gs.player.location)?.id ?? null;
}

/** 把「去 X 做 Y」拆成兩句。 */
export function splitClauses(text: string): string[] {
  const parts = text.split(/(?:然後|接著|之後|再來|並且|順便|，|。|；)/).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const m = /^(.*?(?:去|到|前往|走去|走到|回到|回))(.+?)(買|找|問|詢問|打聽|吃|喝|看|跟|和|向|釣|採|探索|工作|打工|睡|休息|洗|坐|賣)(.*)$/.exec(p);
    if (m && m[2]!.length >= 1) out.push(m[1]! + m[2]!, m[3]! + m[4]!);
    else out.push(p);
  }
  return out;
}

function suggestions(ctx: Ctx): string {
  const loc = ctx.db.locations.get(ctx.gs.player.location)!;
  const ideas: string[] = [];
  const npc = [...ctx.db.npcs.keys()].find((id) => npcPresent(ctx, id));
  if (npc) ideas.push(`「跟${npcName(ctx, npc)}聊天」`);
  const exit = loc.exits[0];
  if (exit) ideas.push(`「去${ctx.db.locations.get(exit.to)!.name}」`);
  if (loc.explorable) ideas.push('「探索」');
  if (shopHere(ctx)) ideas.push('「買東西」');
  if (loc.objects[0]) ideas.push(`「查看${loc.objects[0].name}」`);
  return ideas.length ? `可以試試：${ideas.join('、')}。` : '';
}

export function parseFreeText(ctx: Ctx, raw: string): ParseResult {
  const text = raw.toLowerCase();
  for (const re of CHEAT) {
    if (re.test(text.replace(PUNCT, ''))) {
      return {
        intent: 'cheat', commands: [],
        reply: '世界不會因為一句話就改變。想要金錢或成長，得靠打工、買賣、冒險與練習——白蘆渡的人們會記得你是怎麼得到它們的。',
      };
    }
  }
  const clauses = splitClauses(text);
  const commands: Command[] = [];
  const replies: string[] = [];
  let intent = 'unknown';
  for (const clause of clauses) {
    const r = parseClause(ctx, clause.replace(PUNCT, '').replace(FILLER, ''));
    intent = r.intent;
    commands.push(...r.commands);
    if (r.reply) replies.push(r.reply);
    if (r.commands.length === 0 && r.intent === 'unknown') break;
  }
  return { commands, intent, ...(replies.length ? { reply: replies.join('\n') } : {}) };
}

function parseClause(ctx: Ctx, s: string): ParseResult {
  const { gs, db } = ctx;
  const stealth = /(偷偷|悄悄|暗中|躲著|不被發現|偷看|偷聽)/.test(s);
  const verb = findVerb(s);
  const rest = verb ? s.slice(verb.index + verb.word.length) : s;
  const npc = findNpc(ctx, s);
  const intent = verb?.intent ?? 'unknown';
  const none = (reply: string): ParseResult => ({ intent, commands: [], reply });

  switch (intent) {
    case 'help':
      return none(`可以用一般的句子描述行動，例如「去市場」「問酒館老闆最近有沒有怪事」「偷偷觀察那個陌生人」「買兩個麵包」「睡覺」「等一小時」。${suggestions(ctx)}`);
    case 'leave': return { intent, commands: [{ t: 'leave' }] };
    case 'look': {
      const obj = findObject(ctx, s);
      if (obj) return { intent: 'object', commands: [{ t: 'object', id: obj }] };
      if (npc && npcPresent(ctx, npc)) return { intent: 'observe', commands: [{ t: 'observe', npc, stealth }] };
      return { intent, commands: [{ t: 'look' }] };
    }
    case 'travel': {
      if (/(房間|客房|我的房)/.test(s) && gs.player.lodging) return { intent, commands: [{ t: 'travel', to: gs.player.lodging.location }] };
      const loc = findLocation(ctx, rest) ?? findLocation(ctx, s);
      if (loc) {
        if (!findPath(db, gs.player.location, loc)) return none('不知道怎麼去那裡。');
        return { intent, commands: [{ t: 'travel', to: loc }] };
      }
      // 「去上廁所」「去睡覺」：去 只是語氣，真正的動作在後面。
      const inner = findVerb(rest);
      if (inner && inner.intent !== 'travel') return parseClause(ctx, rest);
      if (/(家|住處)/.test(s)) return none(gs.player.lodging ? '你目前住在醉鷺酒館樓上的客房。輸入「回房間」就能回去。' : '你在白蘆渡還沒有落腳處。可以向醉鷺酒館的老闆租房間。');
      if (npc) return none(`想找${npcName(ctx, npc)}的話，直接說「找${npcName(ctx, npc)}」或先去${npcName(ctx, npc)}常待的地方。`);
      return none(`不確定你想去哪裡。這裡可以前往：${db.locations.get(gs.player.location)!.exits.map((e) => db.locations.get(e.to)!.name).join('、')}。`);
    }
    case 'ask': {
      const target = npc ?? (gs.scene?.kind === 'dialogue' ? gs.scene.npc : null);
      if (!target) return none('要問誰呢？這裡沒有可以問的人。');
      return { intent, commands: [{ t: 'ask', npc: target, words: s }] };
    }
    case 'talk': {
      if (!npc) {
        const loc = findLocation(ctx, rest);
        if (loc && verb?.word === '找') return { intent: 'travel', commands: [{ t: 'travel', to: loc }] };
        return none('想跟誰說話？');
      }
      if (/(天氣|最近|近況|工作|興趣|秘密|遺跡|傳聞|鐘|事情)/.test(rest)) return { intent: 'ask', commands: [{ t: 'ask', npc, words: s }] };
      return { intent, commands: gs.scene?.kind === 'dialogue' && gs.scene.npc === npc ? [{ t: 'smalltalk' }] : [{ t: 'talk', npc }] };
    }
    case 'observe': {
      if (npc) return { intent, commands: [{ t: 'observe', npc, stealth: stealth || verb?.word.startsWith('偷') === true }] };
      const obj = findObject(ctx, s);
      if (obj) return { intent: 'object', commands: [{ t: 'object', id: obj }] };
      return { intent, commands: [{ t: 'look' }] };
    }
    case 'gift': {
      if (/給我/.test(s)) return parseClause(ctx, `買${s.replace(/.*給我/, '')}`);
      const item = findItem(ctx, s, 'inventory');
      const target = npc ?? (gs.scene?.kind === 'dialogue' ? gs.scene.npc : null);
      if (!item) return none('要送什麼？背包裡沒有符合的東西。');
      if (!target) return none('要送給誰？');
      return { intent, commands: [{ t: 'gift', npc: target, item }] };
    }
    case 'invite': {
      if (/(家|房間|住處)/.test(s)) {
        return none(`你還沒有自己的家可以招待客人——目前只租了旅店的一間小客房（住宅系統尚未開放）。可以改成「邀請${npc ? npcName(ctx, npc) : '朋友'}在酒館一起吃飯」。`);
      }
      if (!npc) return none('要邀請誰？');
      return { intent, commands: [{ t: 'invite', npc }] };
    }
    case 'haggle': {
      if (!shopHere(ctx)) return none('這裡沒有可以談價錢的店家。');
      return { intent, commands: [{ t: 'haggle' }] };
    }
    case 'buy': case 'sell': {
      const shop = shopHere(ctx);
      if (!shop) {
        const where = [...db.shops.values()].map((x) => x.name).join('、');
        return none(`這裡沒有店。白蘆渡可以買東西的地方有：${where}。`);
      }
      const def = db.shops.get(shop)!;
      if (!shopOpen(ctx, def)) return none(`${def.name}現在沒人顧店。`);
      const qty = parseNumber(rest) ?? 1;
      const item = findItem(ctx, rest || s, intent === 'buy' ? 'shop' : 'inventory');
      if (item) return { intent, commands: [{ t: 'openShop', shop }, { t: intent, item, qty: Math.max(1, Math.floor(qty)) }] };
      let hint = '';
      if (intent === 'buy' && FOOD_WORDS.some((w) => s.includes(w))) {
        const foods = def.stock.filter((e) => ['food', 'drink', 'ingredient'].includes(db.items.get(e.item)!.category)).map((e) => db.items.get(e.item)!.name);
        hint = foods.length ? `這裡的吃食有：${foods.join('、')}。` : '這家店不賣吃的。';
      }
      return { intent, commands: [{ t: 'openShop', shop }], ...(hint ? { reply: hint } : {}) };
    }
    case 'eat': {
      const item = findItem(ctx, s, 'inventory');
      if (item) return { intent, commands: [{ t: 'use', item }] };
      const want = s.includes('喝') || DRINK_WORDS.some((w) => s.includes(w)) ? ['drink'] : ['food'];
      const inv = Object.keys(gs.player.inventory).filter((id) => want.includes(db.items.get(id)!.category) && db.items.get(id)!.use);
      if (inv.length) return { intent, commands: [{ t: 'use', item: inv[0]! }] };
      if (s.includes('水') && db.locations.get(gs.player.location)!.amenities.includes('water')) return { intent, commands: [{ t: 'activity', id: 'drink_water' }] };
      const shop = shopHere(ctx);
      return none(shop ? '身上沒有吃的。這裡的店家有賣，可以說「買食物」。' : '身上沒有能吃的東西。醉鷺酒館和市集都有賣吃的。');
    }
    case 'use': case 'equip': {
      const item = findItem(ctx, s, 'inventory');
      if (!item) {
        const obj = findObject(ctx, s);
        if (obj) return { intent: 'object', commands: [{ t: 'object', id: obj }] };
        return none('背包裡沒有那個東西。');
      }
      return { intent, commands: [{ t: intent, item }] };
    }
    case 'sleep': return { intent, commands: [{ t: 'sleep' }] };
    case 'bath': case 'wash': case 'toilet': case 'drink_water': case 'warm':
      return { intent, commands: [{ t: 'activity', id: intent }] };
    case 'rest': return { intent, commands: [{ t: 'activity', id: 'sit' }] };
    case 'wait': {
      const n = parseNumber(s) ?? 1;
      const minutes = /分/.test(s) ? n : n * 60;
      return { intent, commands: [{ t: 'wait', minutes }] };
    }
    case 'explore': return { intent, commands: [{ t: 'explore' }] };
    case 'fish': return { intent, commands: [{ t: 'fish' }] };
    case 'gather': {
      const loc = db.locations.get(gs.player.location)!;
      const node = bestMatch(s, loc.gather.map((g) => ({ id: g.id, names: [g.label, db.items.get(g.item)!.name] })));
      if (node) return { intent, commands: [{ t: 'gather', node: node.id }] };
      if (loc.gather.length === 1) return { intent, commands: [{ t: 'gather', node: loc.gather[0]!.id }] };
      if (loc.gather.length) return none(`這裡可以採：${loc.gather.map((g) => g.label).join('、')}。`);
      return none('這附近沒有能採集的東西。');
    }
    case 'work': {
      const job = [...db.jobs.values()].find((j) => j.location === gs.player.location);
      if (!job) return none(`這裡沒有工作可做。可以打工的地方：${[...db.jobs.values()].map((j) => `${db.locations.get(j.location)!.name}（${j.name}）`).join('、')}。`);
      return { intent, commands: [{ t: 'work', job: job.id }] };
    }
    case 'attack': {
      if (npc) return none(`${npcName(ctx, npc)}只是個普通的白蘆渡居民，衛兵隊就在鎮上——你打消了動手的念頭。（城鎮犯罪系統尚未開放。）`);
      return none('這裡沒有需要動手的對象。');
    }
    case 'steal':
      return none('你盤算了一下，但這裡人來人往，失手的代價太高。（偷竊與犯罪系統尚未開放。）');
  }
  // 沒有動詞：以實體猜測。
  const obj = findObject(ctx, s);
  if (obj) return { intent: 'object', commands: [{ t: 'object', id: obj }] };
  if (npc && npcPresent(ctx, npc)) {
    if (gs.scene?.kind === 'dialogue' && gs.scene.npc === npc) return { intent: 'ask', commands: [{ t: 'ask', npc, words: s }] };
    return { intent: 'talk', commands: [{ t: 'talk', npc }] };
  }
  if (gs.scene?.kind === 'dialogue') return { intent: 'ask', commands: [{ t: 'ask', npc: gs.scene.npc, words: s }] };
  const loc = findLocation(ctx, s);
  if (loc) return { intent: 'travel', commands: [{ t: 'travel', to: loc }] };
  const act = ACTIVITIES.find((a) => s.includes(a.label));
  if (act) return { intent: 'activity', commands: [{ t: 'activity', id: act.id }] };
  return { intent: 'unknown', commands: [], reply: `「${s}」……不太確定要怎麼做到這件事。${suggestions(ctx)}` };
}
