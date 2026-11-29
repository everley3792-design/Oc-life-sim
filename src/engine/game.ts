/**
 * Game：引擎對外唯一的入口。UI 只能透過 act(Command) 改變世界，透過 view.ts 讀取衍生資料。
 *
 * 每個指令的流程：
 *   驗證 → 執行 → 累積 EffectOutput → flush()：花時間 → 移動 → 戰鬥 → 開店 → 後續事件 → 任務推進
 * 錯誤（不能做的事）會以系統訊息寫進敘事紀錄，並回傳 { ok:false }。
 */
import type { ContentDB } from './content/schema';
import type { Ctx } from './core/context';
import { log, logCheck } from './core/log';
import { combatAct, startCombat, type CombatAction } from './combat/combat';
import { chooseEventOption, rollEvent, startEvent } from './events/events';
import { choiceView, resolveChoice } from './events/choices';
import { chooseTopic, giveGift, observeNpc, smallTalk, speak, startTalk } from './npc/dialogue';
import { addMemory } from './npc/memory';
import { adjustRel } from './npc/relations';
import { placeNpcs } from './npc/schedule';
import { buy, haggleMod, sell, shopOpen } from './economy/shop';
import { work } from './economy/jobs';
import { updateQuests } from './quests/quests';
import { evalCond, npcAvailable, npcPresent } from './rules/conditions';
import { performCheck, checkLog } from './rules/checks';
import { applyEffects, discover, newOutput, type EffectOutput } from './rules/effects';
import { removeItem } from './rules/inventory';
import { gainXp } from './rules/skills';
import { npcName, pickText, render } from './narrative/text';
import type { GameState } from './state';
import { afterSleep, fish, gather, runActivity, sleepBlocker, sleepMinutes } from './world/activities';
import { advanceTime, type TickMode } from './world/tick';
import { dateOf, dayIndex, durationText } from './world/time';
import { WEATHER_LABEL } from './world/weather';
import { exitBlocker, findPath } from './world/travel';

export type Slot = 'weapon' | 'offhand' | 'body' | 'accessory';

export type Command =
  | { t: 'move'; to: string }
  | { t: 'travel'; to: string }
  | { t: 'look' }
  | { t: 'talk'; npc: string }
  | { t: 'topic'; id: string }
  | { t: 'smalltalk' }
  | { t: 'gift'; npc?: string; item: string }
  | { t: 'observe'; npc: string; stealth?: boolean }
  | { t: 'invite'; npc: string }
  | { t: 'leave' }
  | { t: 'object'; id: string }
  | { t: 'choose'; id: string }
  | { t: 'openShop'; shop: string }
  | { t: 'buy'; item: string; qty?: number }
  | { t: 'sell'; item: string; qty?: number }
  | { t: 'haggle' }
  | { t: 'service'; id: string }
  | { t: 'use'; item: string }
  | { t: 'equip'; item: string }
  | { t: 'unequip'; slot: Slot }
  | { t: 'drop'; item: string }
  | { t: 'activity'; id: string }
  | { t: 'explore' }
  | { t: 'gather'; node: string }
  | { t: 'fish' }
  | { t: 'work'; job: string }
  | { t: 'wait'; minutes: number }
  | { t: 'sleep' }
  | { t: 'combat'; a: CombatAction }
  | { t: 'dismissCard' };

export interface ActResult { ok: boolean; error?: string }

/** 場景中不允許的指令（避免在事件選擇中途跑去別的地方）。 */
const SCENE_SAFE = new Set<Command['t']>(['choose', 'topic', 'smalltalk', 'gift', 'observe', 'leave', 'buy', 'sell', 'haggle', 'service', 'use', 'equip', 'unequip', 'drop', 'look', 'invite', 'dismissCard']);

export class Game {
  readonly ctx: Ctx;
  private out: EffectOutput = newOutput();
  private depth = 0;

  constructor(readonly db: ContentDB, readonly state: GameState) {
    this.ctx = { db, gs: state };
  }

  get gs(): GameState { return this.state; }

  /** 開新遊戲後呼叫一次：放置 NPC、描述起點、播放開場。 */
  begin(): void {
    this.gs.cards.push({ kind: 'prologue', kicker: '序章', title: '鈴聲之鎮', text: '復聲曆 412 年，春。\n四百年前，世界曾失去聲音整整一年。\n如今，人們把鈴掛滿屋簷，假裝那件事已經過去。\n\n而你，在一個下雨的傍晚，走進了白蘆渡。' });
    placeNpcs(this.ctx, true);
    this.arrive(this.gs.player.location, true, false);
    startEvent(this.ctx, 'ev.intro_arrival', this.out);
    this.flush();
  }

  act(cmd: Command): ActResult {
    this.depth++;
    try {
      const err = this.dispatch(cmd);
      this.flush();
      if (err) { log(this.ctx, 'system', err); return { ok: false, error: err }; }
      return { ok: true };
    } finally {
      this.depth--;
    }
  }

  // ─────────────────────────── dispatch ───────────────────────────
  private dispatch(cmd: Command): string | null {
    const { gs, db } = this;
    const ctx = this.ctx;
    if (!gs.player.alive) return '角色已經無法行動。';
    if (gs.combat && cmd.t !== 'combat' && cmd.t !== 'dismissCard') return '戰鬥中！先處理眼前的敵人。';
    if (!gs.combat && cmd.t === 'combat') return '目前沒有在戰鬥。';
    if (gs.scene?.kind === 'event' && !SCENE_SAFE.has(cmd.t)) return '先做出眼前的選擇。';

    switch (cmd.t) {
      case 'move': {
        const block = exitBlocker(ctx, gs.player.location, cmd.to);
        if (block) return block;
        gs.scene = null;
        const exit = db.locations.get(gs.player.location)!.exits.find((e) => e.to === cmd.to)!;
        this.spend(exit.minutes);
        if (gs.scene || gs.combat) return null; // 路上發生了事
        this.arrive(cmd.to);
        return null;
      }
      case 'travel': {
        if (cmd.to === gs.player.location) return '你已經在這裡了。';
        const route = findPath(db, gs.player.location, cmd.to);
        if (!route) return '不知道怎麼去那裡。';
        gs.scene = null;
        if (route.path.length > 1) log(ctx, 'travel', `前往${db.locations.get(cmd.to)!.name}（約 ${durationText(route.minutes)}）。`);
        for (const step of route.path) {
          if (gs.scene || gs.combat) break;
          const err = this.dispatch({ t: 'move', to: step });
          if (err) return err;
          this.flush();
        }
        return null;
      }
      case 'look': {
        const loc = db.locations.get(gs.player.location)!;
        log(ctx, 'narration', pickText(ctx, loc.description, `loc:${loc.id}`));
        this.describePresence();
        return null;
      }
      case 'talk': return startTalk(ctx, cmd.npc);
      case 'topic': return chooseTopic(ctx, cmd.id, this.out);
      case 'smalltalk': {
        if (gs.scene?.kind !== 'dialogue') return '目前沒有在交談。';
        smallTalk(ctx, gs.scene.npc, this.out);
        return null;
      }
      case 'gift': {
        const npc = cmd.npc ?? (gs.scene?.kind === 'dialogue' ? gs.scene.npc : undefined);
        if (!npc) return '要送給誰？';
        if (!npcAvailable(ctx, npc)) return this.whereIs(npc);
        if (gs.scene?.kind !== 'dialogue' || gs.scene.npc !== npc) { const e = startTalk(ctx, npc); if (e) return e; }
        this.out.minutes += 5;
        return giveGift(ctx, npc, cmd.item);
      }
      case 'observe': return observeNpc(ctx, cmd.npc, !!cmd.stealth, this.out);
      case 'invite': return this.invite(cmd.npc);
      case 'leave': {
        if (gs.scene?.kind === 'event') return '先做出眼前的選擇。';
        if (gs.scene?.kind === 'dialogue') {
          const n = gs.scene.npc;
          if (gs.scene.topicId) { gs.scene.topicId = undefined; return null; }
          speak(ctx, n, pickText(ctx, [{ text: '「回頭見。」' }, { text: '「嗯，路上小心。」' }, { text: '「有事再來找我。」' }], `bye:${n}`));
        }
        gs.scene = null;
        return null;
      }
      case 'object': {
        const hit = db.objectIndex.get(cmd.id);
        if (!hit || hit.location !== gs.player.location) return '這裡沒有那個東西。';
        if (hit.object.when && !evalCond(ctx, hit.object.when)) return '這裡沒有那個東西。';
        log(ctx, 'narration', pickText(ctx, hit.object.description, `obj:${cmd.id}`));
        gs.scene = { kind: 'object', objectId: cmd.id, title: hit.object.name };
        return null;
      }
      case 'choose': {
        if (gs.scene?.kind === 'event') return chooseEventOption(ctx, cmd.id, this.out);
        if (gs.scene?.kind === 'dialogue') return chooseTopic(ctx, cmd.id, this.out);
        if (gs.scene?.kind === 'object') {
          const obj = db.objectIndex.get(gs.scene.objectId)!.object;
          const choice = obj.interactions.find((c) => c.id === cmd.id);
          if (!choice) return '沒有這個選項。';
          const r = resolveChoice(ctx, `obj:${obj.id}`, choice, this.out);
          if ('error' in r) return r.error;
          // 物件場景預設保留，讓玩家可以接著做別的；除非結果把你帶走了。
          if (this.out.move || this.out.combat || this.out.events.length || this.out.shop) gs.scene = null;
          else if (!obj.interactions.some((c) => choiceView(ctx, `obj:${obj.id}`, c)?.enabled)) gs.scene = null;
          return null;
        }
        return '目前沒有可選擇的事。';
      }
      case 'openShop': {
        const shop = db.shops.get(cmd.shop);
        if (!shop) return '沒有這家店。';
        if (!shopOpen(ctx, shop)) return `${shop.name}現在沒人顧店。${this.whereIs(shop.owner)}`;
        gs.scene = { kind: 'shop', shop: shop.id, title: shop.name };
        return null;
      }
      case 'buy': case 'sell': {
        const shop = this.currentShop();
        if (!shop) return '要先在店裡才能買賣。';
        const r = cmd.t === 'buy' ? buy(ctx, shop, cmd.item, cmd.qty ?? 1) : sell(ctx, shop, cmd.item, cmd.qty ?? 1);
        if (!r.ok) return r.reason;
        this.out.minutes += 2;
        return null;
      }
      case 'haggle': {
        const shopId = this.currentShop();
        if (!shopId) return '要在店裡才能議價。';
        const shop = db.shops.get(shopId)!;
        const st = gs.shops[shopId]!;
        if (st.haggle?.day === dayIndex(gs.time)) return `${npcName(ctx, shop.owner)}擺擺手：「今天的價錢已經談過了。」`;
        const res = performCheck(ctx, { ability: 'cha', skill: 'skill.haggle', dc: 13, tags: ['social'] });
        logCheck(ctx, checkLog(res));
        st.haggle = { day: dayIndex(gs.time), mod: haggleMod(res.tier) };
        const lines: Record<string, string> = {
          critSuccess: '「……好吧好吧，算你厲害。今天全部給你打八五折，別到處講。」',
          success: '「行，看在你這麼有誠意，今天九折。」',
          partial: '「最多九五折，再低我就要喝西北風了。」',
          failure: '「我的價錢很公道，愛買不買。」',
          critFailure: '「你這是在侮辱我的貨？今天的價錢，加一成。」',
        };
        speak(ctx, shop.owner, lines[res.tier]!);
        if (res.tier === 'critFailure') adjustRel(ctx, shop.owner, 'affinity', -3);
        this.out.minutes += 5;
        return null;
      }
      case 'service': {
        const shopId = this.currentShop();
        if (!shopId) return '要在店裡才行。';
        const shop = db.shops.get(shopId)!;
        const sv = shop.services.find((s) => s.id === cmd.id);
        if (!sv) return '沒有這項服務。';
        if (sv.when && !evalCond(ctx, sv.when)) return '現在沒辦法提供這項服務。';
        if (gs.player.money < sv.price) return '錢不夠。';
        gs.player.money -= sv.price;
        gs.stats.moneySpent += sv.price;
        log(ctx, 'narration', pickText(ctx, sv.text, `sv:${sv.id}`));
        applyEffects(ctx, sv.effects, this.out);
        this.out.minutes += sv.minutes;
        return null;
      }
      case 'use': return this.useItem(cmd.item);
      case 'equip': {
        const item = db.items.get(cmd.item);
        if (!item?.equip) return '這個東西不能裝備。';
        if ((gs.player.inventory[cmd.item] ?? 0) < 1) return '身上沒有這個。';
        gs.player.equipment[item.equip.slot] = cmd.item;
        log(ctx, 'system', `裝備了「${item.name}」。`);
        return null;
      }
      case 'unequip': {
        const cur = gs.player.equipment[cmd.slot];
        if (!cur) return '那個位置沒有裝備。';
        gs.player.equipment[cmd.slot] = null;
        log(ctx, 'system', `卸下了「${db.items.get(cur)!.name}」。`);
        return null;
      }
      case 'drop': {
        const item = db.items.get(cmd.item);
        if (!item) return '沒有這個東西。';
        if (item.category === 'quest') return '這是重要物品，不能丟。';
        if (!removeItem(ctx, cmd.item, 1)) return '身上沒有這個。';
        log(ctx, 'system', `丟掉了「${item.name}」。`);
        return null;
      }
      case 'activity': {
        const r = runActivity(ctx, cmd.id);
        if ('error' in r) return r.error;
        this.spend(r.minutes, r.mode);
        return null;
      }
      case 'explore': {
        const loc = db.locations.get(gs.player.location)!;
        if (!loc.explorable) return '這裡沒有什麼好探索的；試試鎮外的森林。';
        log(ctx, 'narration', render(ctx, '{我}放慢腳步，沿著沒人走的方向探查。'));
        this.spend(30);
        if (gs.scene || gs.combat) return null;
        gainXp(ctx, 'skill.survival', 5);
        if (!rollEvent(ctx, 'explore', this.out)) {
          const amb = loc.ambient.filter((a) => !a.when || evalCond(ctx, a.when));
          log(ctx, 'narration', amb.length ? pickText(ctx, amb, `amb:${loc.id}`) : '轉了一圈，沒有特別的發現。');
        }
        return null;
      }
      case 'gather': {
        const r = gather(ctx, cmd.node);
        if ('error' in r) return r.error;
        this.spend(r.minutes, 'work');
        return null;
      }
      case 'fish': {
        const r = fish(ctx);
        if ('error' in r) return r.error;
        this.spend(r.minutes, 'rest');
        return null;
      }
      case 'work': {
        const job = db.jobs.get(cmd.job);
        if (!job) return '沒有這份工作。';
        const r = work(ctx, job);
        if ('error' in r) return r.error;
        this.spend(r.minutes, 'work');
        return null;
      }
      case 'wait': {
        const m = Math.max(10, Math.min(480, Math.round(cmd.minutes)));
        log(ctx, 'narration', render(ctx, `{我}在這裡待了 ${durationText(m)}。`));
        this.spend(m, 'rest');
        if (!gs.scene && !gs.combat) rollEvent(ctx, 'idle', this.out);
        return null;
      }
      case 'sleep': {
        const block = sleepBlocker(ctx);
        if (block) return block;
        gs.scene = null;
        const m = sleepMinutes(ctx);
        log(ctx, 'narration', render(ctx, '{我}吹熄了燈，躺進被窩。'));
        this.spend(m, 'sleep');
        afterSleep(ctx, m);
        this.pushDayCard();
        rollEvent(ctx, 'sleep', this.out);
        return null;
      }
      case 'combat': return combatAct(ctx, cmd.a, this.out);
      case 'dismissCard': this.gs.cards.shift(); return null;
    }
  }

  // ─────────────────────────── helpers ───────────────────────────
  /** 立刻推進時間並處理副作用（昏倒、出糗、整點事件）。 */
  private spend(minutes: number, mode: TickMode = 'awake'): void {
    const ctx = this.ctx;
    const rep = advanceTime(ctx, minutes, this.out, mode);
    const p = this.gs.player;
    if (rep.accident) {
      log(ctx, 'narration', render(ctx, '……來不及了。{我}僵在原地，感覺到一陣溫熱。臉燒得發燙，只能低著頭快步離開人群的視線。'));
      p.needs.hygiene = Math.min(p.needs.hygiene, 5);
      p.stress = Math.min(100, p.stress + 12);
      for (const [id, st] of Object.entries(this.gs.npcs)) {
        if (st.location === p.location) addMemory(ctx, id, 'saw_accident', 1, -1, '看到你當眾出糗');
      }
    }
    if (rep.passedOut) {
      log(ctx, 'narration', render(ctx, '眼前一黑。{我}撐不住了，就這樣倒在原地睡了過去。'));
      advanceTime(ctx, 360, this.out, 'sleep');
      p.stress = Math.min(100, p.stress + 10);
    }
    if (!this.gs.scene && !this.gs.combat) rollEvent(ctx, 'time', this.out);
  }

  private pushDayCard(): void {
    const { gs, db } = this;
    const d = dateOf(gs.time, db.calendar);
    const hooks = Object.entries(gs.quests).filter(([, q]) => q.status === 'active').map(([id, q]) => db.quests.get(id)!.stages.find((st) => st.id === q.stage)?.journal ?? '').filter(Boolean).slice(0, 3);
    const lines = [`${WEATHER_LABEL[gs.weather.kind]}，${gs.weather.temperature}°C。${d.festival ? `今天是${d.festival}。` : ''}`, ...(hooks.length ? ['', '今天的牽掛：', ...hooks.map((h) => `・${h}`)] : [])];
    gs.cards.push({ kind: 'day', kicker: `${d.monthName}${d.day}日・${d.weekdayName}`, title: '新的一天', text: lines.join('\n') });
  }

  /** 夥伴在進入地點時的隨口一句：每次抵達最多一句，各有冷卻。 */
  private banter(): void {
    const { gs, db } = this;
    const ctx = this.ctx;
    for (const id of gs.party) {
      const def = db.npcs.get(id)!;
      for (const b of def.banter) {
        if (b.location && b.location !== gs.player.location) continue;
        if (b.when && !evalCond(ctx, b.when)) continue;
        const k = `banter:${id}:${b.id}`;
        const last = gs.npcScenesLast[k];
        if (last !== undefined && gs.time - last < b.cooldownHours * 60) continue;
        gs.npcScenesLast[k] = gs.time;
        speak(ctx, id, pickText(ctx, b.text, k));
        return;
      }
    }
  }

  private arrive(to: string, silentFirst = false, events = true): void {
    const { gs, db } = this;
    const ctx = this.ctx;
    gs.player.location = to;
    placeNpcs(ctx);
    const loc = db.locations.get(to)!;
    const first = discover(ctx, 'location', to, 1);
    const lastKey = `visit:${to}`;
    const last = gs.events.last[lastKey];
    gs.events.last[lastKey] = gs.time;
    log(ctx, 'travel', `— ${loc.name} —`);
    if (first && loc.firstVisit && !silentFirst) log(ctx, 'narration', render(ctx, loc.firstVisit));
    else if (first || last === undefined || gs.time - last > 360) log(ctx, 'narration', pickText(ctx, loc.description, `loc:${to}`));
    else {
      const amb = loc.ambient.filter((a) => !a.when || evalCond(ctx, a.when));
      if (amb.length) log(ctx, 'narration', pickText(ctx, amb, `amb:${to}`));
    }
    this.describePresence();
    if (events) { this.banter(); rollEvent(ctx, 'enter', this.out); }
  }

  private describePresence(): void {
    const ctx = this.ctx;
    const here = [...this.db.npcs.keys()].filter((id) => npcPresent(ctx, id));
    if (here.length === 0) return;
    const parts = here.map((id) => `${npcName(ctx, id)}（${this.gs.npcs[id]!.activity}）`);
    log(ctx, 'narration', `這裡有：${parts.join('、')}。`);
  }

  private whereIs(npc: string): string {
    const def = this.db.npcs.get(npc);
    if (!def) return '找不到這個人。';
    if (!this.gs.player.known.includes(npc)) return `${def.unknownName}不在這裡。`;
    const st = this.gs.npcs[npc]!;
    if (st.location === this.gs.player.location) return `${def.name}正在${st.activity}，現在不方便。`;
    return `${def.name}不在這裡。${st.rel.familiarity >= 10 ? `（這個時間${def.pronoun}多半在${this.db.locations.get(st.location)?.name ?? '別處'}。）` : ''}`;
  }

  private currentShop(): string | null {
    const s = this.gs.scene;
    if (s?.kind === 'shop') return s.shop;
    const here = [...this.db.shops.values()].find((x) => x.location === this.gs.player.location && shopOpen(this.ctx, x));
    return here?.id ?? null;
  }

  private useItem(id: string): string | null {
    const ctx = this.ctx;
    const item = this.db.items.get(id);
    if (!item) return '沒有這個東西。';
    if ((this.gs.player.inventory[id] ?? 0) < 1) return `身上沒有${item.name}。`;
    if (!item.use) return item.equip ? `${item.name}是用來裝備的。` : `${item.name}沒辦法直接使用。`;
    if (item.use.consume) removeItem(ctx, id, 1);
    log(ctx, 'narration', pickText(ctx, item.use.text, `use:${id}`));
    applyEffects(ctx, item.use.effects, this.out);
    this.out.minutes += item.use.minutes;
    return null;
  }

  /** 邀請 NPC 一起吃飯：需要在有供餐的地方、對方有空、關係夠好；雙方都會得到實際效果。 */
  private invite(npc: string): string | null {
    const ctx = this.ctx;
    const { gs } = this;
    if (!npcAvailable(ctx, npc)) return this.whereIs(npc);
    const st = gs.npcs[npc]!;
    const shop = [...this.db.shops.values()].find((s) => s.location === gs.player.location && s.services.some((x) => x.id === 'meal'));
    if (!shop) return '這裡沒有吃飯的地方。邀請對方去醉鷺酒館吧。';
    const meal = shop.services.find((x) => x.id === 'meal')!;
    const price = meal.price * 2;
    if (gs.player.money < price) return `請客要 ${price} 銅，錢不夠。`;
    if (st.daily.topics.includes('__meal')) return `${npcName(ctx, npc)}今天已經和你吃過飯了。`;
    const willing = st.rel.affinity >= 12 || st.rel.familiarity >= 20;
    this.out.minutes += 5;
    if (!willing) {
      speak(ctx, npc, '「呃……謝謝，不過我們還不太熟吧？改天。」');
      adjustRel(ctx, npc, 'familiarity', 1);
      return null;
    }
    st.daily.topics.push('__meal');
    gs.player.money -= price;
    gs.stats.moneySpent += price;
    log(ctx, 'narration', render(ctx, `{我}請${npcName(ctx, npc)}坐下，點了兩份熱食。兩人邊吃邊聊，時間過得比想像中快。`));
    speak(ctx, npc, pickText(ctx, this.db.npcs.get(npc)!.smalltalk, `small:${npc}`));
    applyEffects(ctx, meal.effects, this.out);
    adjustRel(ctx, npc, 'affinity', 6);
    adjustRel(ctx, npc, 'intimacy', 3);
    adjustRel(ctx, npc, 'familiarity', 4);
    gs.player.needs.social = Math.min(100, gs.player.needs.social + 30);
    addMemory(ctx, npc, 'shared_meal', 2, 2, '一起吃過飯');
    this.out.minutes += 60;
    return null;
  }

  /** 處理累積的效果輸出，直到沒有新的副作用為止。 */
  flush(): void {
    const ctx = this.ctx;
    const { gs } = this;
    const out = this.out;
    for (let guard = 0; guard < 25; guard++) {
      let progressed = false;
      if (out.minutes > 0) { const m = out.minutes; out.minutes = 0; this.spend(m); progressed = true; }
      if (out.move) { const to = out.move; out.move = null; gs.scene = null; this.arrive(to); progressed = true; }
      if (out.combat) { const id = out.combat; out.combat = null; startCombat(ctx, id, out); progressed = true; }
      if (out.shop) { const s = out.shop; out.shop = null; if (!gs.combat) gs.scene = { kind: 'shop', shop: s, title: this.db.shops.get(s)!.name }; progressed = true; }
      while (out.events.length) { startEvent(ctx, out.events.shift()!, out); progressed = true; }
      updateQuests(ctx, out);
      // 對話對象離開了（時間過去、行程改變）：結束對話。
      const sc = gs.scene;
      if (sc?.kind === 'dialogue' && !npcAvailable(ctx, sc.npc)) {
        log(ctx, 'system', `${npcName(ctx, sc.npc)}得走了。`);
        gs.scene = null;
      }
      if (sc?.kind === 'shop' && !shopOpen(ctx, this.db.shops.get(sc.shop)!)) gs.scene = null;
      if (!gs.scene && !gs.combat && gs.eventQueue.length) { startEvent(ctx, gs.eventQueue.shift()!, out); progressed = true; }
      if (!progressed && out.minutes === 0 && !out.move && !out.combat && !out.shop && out.events.length === 0) break;
    }
    void this.depth;
  }
}
