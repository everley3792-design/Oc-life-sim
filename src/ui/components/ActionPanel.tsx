import { useState } from 'react';
import type { GameSession } from '../session';
import type { Tab } from '../screens/GameScreen';
import { combatView, locationActions, sceneChoices, shopView } from '../../engine/view';
import { moneyText } from '../../engine/rules/inventory';
import { npcName } from '../../engine/narrative/text';

type Cat = 'people' | 'look' | 'act' | 'go' | 'shop';

export function ActionPanel({ session, onOpen }: { session: GameSession; onOpen: (t: Tab) => void }) {
  const game = session.game!;
  const gs = game.gs;
  const act = session.act.bind(session);
  const [cat, setCat] = useState<Cat | null>(null);
  if (gs.combat) return <CombatActions session={session} />;
  const scene = gs.scene;
  if (scene?.kind === 'shop') return <ShopActions session={session} shopId={scene.shop} />;
  if (scene) {
    const choices = sceneChoices(game.ctx);
    return (
      <section className="actions" aria-label="選擇">
        <div className="scene-title"><span>{scene.kind === 'dialogue' ? `與${npcName(game.ctx, scene.npc)}交談` : scene.title}</span>
          {scene.kind !== 'event' && <button className="link" onClick={() => act({ t: 'leave' })}>{scene.kind === 'dialogue' && scene.topicId ? '返回' : '離開'}</button>}</div>
        {choices.map((c) => (
          <button key={c.id} className={`choice ${c.check ? 'check' : ''}`} disabled={!c.enabled} onClick={() => act({ t: 'choose', id: c.id })}>
            <span>{c.label}</span>{(c.check || c.hint) && <small className={c.check && c.enabled ? 'badge' : ''}>{c.enabled ? c.check : c.hint}</small>}
          </button>
        ))}
        {scene.kind === 'event' && choices.every((c) => !c.enabled) && <p className="err">沒有可行的選項。</p>}
        {scene.kind === 'dialogue' && !scene.topicId && <DialogueExtras session={session} npc={scene.npc} onOpen={onOpen} />}
      </section>
    );
  }
  const la = locationActions(game.ctx);
  const actId = (id: string) => {
    if (id === 'explore') return act({ t: 'explore' });
    if (id === 'fish') return act({ t: 'fish' });
    if (id === 'sleep') return act({ t: 'sleep' });
    if (id === 'wait') return act({ t: 'wait', minutes: 60 });
    if (id.startsWith('act:')) return act({ t: 'activity', id: id.slice(4) });
    if (id.startsWith('gather:')) return act({ t: 'gather', node: id.slice(7) });
    if (id.startsWith('work:')) return act({ t: 'work', job: id.slice(5) });
  };
  const tabs: { id: Cat; label: string; n: number }[] = [
    { id: 'people', label: '交談', n: la.people.length }, { id: 'look', label: '查看', n: la.objects.length },
    { id: 'act', label: '行動', n: la.activities.length }, { id: 'shop', label: '店家', n: la.shops.length }, { id: 'go', label: '前往', n: la.exits.length },
  ];
  const visible = tabs.filter((t) => t.n > 0);
  const cur = cat && visible.some((t) => t.id === cat) ? cat : (visible.find((t) => t.id === 'people') ?? visible.find((t) => t.id === 'look') ?? visible[0])?.id;
  return (
    <section className="actions hub" aria-label="行動" key={gs.player.location}>
      <div className="hub-tabs" role="tablist">{visible.map((t) => <button key={t.id} role="tab" aria-selected={cur === t.id} onClick={() => setCat(t.id)}>{t.label}<i>{t.n}</i></button>)}</div>
      <div className="hub-list">
        {cur === 'people' && la.people.map((p) => <button key={p.id} className="row-btn" disabled={!p.enabled} onClick={() => act({ t: 'talk', npc: p.id })}><span>{p.label}</span><small>{p.sub}・{p.rel}</small></button>)}
        {cur === 'look' && la.objects.map((o) => <button key={o.id} className="row-btn" onClick={() => act({ t: 'object', id: o.id })}><span>{o.label}</span><small>查看</small></button>)}
        {cur === 'shop' && la.shops.map((x) => <button key={x.id} className="row-btn" disabled={!x.enabled} onClick={() => act({ t: 'openShop', shop: x.id })}><span>{x.label}</span><small>{x.hint ?? '進去看看'}</small></button>)}
        {cur === 'act' && la.activities.map((a) => <button key={a.id} className="row-btn" disabled={!a.enabled} onClick={() => actId(a.id)}><span>{a.label}</span><small>{a.enabled ? a.sub : a.hint}</small></button>)}
        {cur === 'go' && la.exits.map((e) => <button key={e.id} className="row-btn" disabled={!e.enabled} onClick={() => act({ t: 'move', to: e.id })}><span>{e.label}</span><small>{e.enabled ? e.sub : e.hint}</small></button>)}
      </div>
    </section>
  );
}

function DialogueExtras({ session, npc, onOpen }: { session: GameSession; npc: string; onOpen: (t: Tab) => void }) {
  const game = session.game!;
  const [gifting, setGifting] = useState(false);
  const inv = Object.entries(game.gs.player.inventory).filter(([id]) => game.db.items.get(id)!.category !== 'quest');
  return (
    <>
      <div className="chips" style={{ marginTop: 4 }}>
        <button className="chip" onClick={() => session.act({ t: 'smalltalk' })}>閒聊</button>
        <button className="chip" onClick={() => setGifting(!gifting)}>送禮…</button>
        <button className="chip" onClick={() => session.act({ t: 'observe', npc })}>觀察</button>
        <button className="chip" onClick={() => session.act({ t: 'invite', npc })}>邀請吃飯<small>在酒館</small></button>
        <button className="chip" onClick={() => onOpen('people')}>人物資料</button>
      </div>
      {gifting && <div className="chips" style={{ marginTop: 8 }}>
        {inv.length === 0 && <span className="muted">背包裡沒有可以送的東西。</span>}
        {inv.map(([id, n]) => <button key={id} className="chip" onClick={() => { setGifting(false); session.act({ t: 'gift', npc, item: id }); }}>{game.db.items.get(id)!.name}<small>×{n}</small></button>)}
      </div>}
      <p className="muted" style={{ fontSize: '.75em', marginTop: 8 }}>也可以在下方輸入「問{npcName(game.ctx, npc)}關於……」直接提問。</p>
    </>
  );
}

function ShopActions({ session, shopId }: { session: GameSession; shopId: string }) {
  const game = session.game!;
  const v = shopView(game.ctx, shopId);
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  return (
    <section className="actions" aria-label="商店">
      <div className="scene-title"><span>{v.name}・{v.owner}</span><button className="link" onClick={() => session.act({ t: 'leave' })}>離開</button></div>
      <div className="row" style={{ marginBottom: 8 }}>
        <div className="tabs" role="tablist" style={{ margin: 0 }}>
          <button role="tab" aria-selected={mode === 'buy'} onClick={() => setMode('buy')}>購買</button>
          <button role="tab" aria-selected={mode === 'sell'} onClick={() => setMode('sell')}>出售</button>
        </div>
        <span className="muted" style={{ fontSize: '.85em' }}>錢包 {moneyText(game.gs.player.money)}</span>
      </div>
      {mode === 'buy' && <>
        {v.stock.map((s) => <button key={s.id} className="choice" disabled={game.gs.player.money < s.price} onClick={() => session.act({ t: 'buy', item: s.id })}>
          {s.name}　<b>{moneyText(s.price)}</b><small>庫存 {s.qty}・{s.description}</small></button>)}
        {v.services.map((s) => <button key={s.id} className="choice" disabled={game.gs.player.money < s.price} onClick={() => session.act({ t: 'service', id: s.id })}>{s.label}<small>{moneyText(s.price)}{s.minutes ? `・${s.minutes} 分鐘` : ''}</small></button>)}
        {v.stock.length === 0 && v.services.length === 0 && <p className="muted">今天的貨都賣完了。</p>}
      </>}
      {mode === 'sell' && <>
        {v.sellable.length === 0 && <p className="muted">這裡不收你身上的東西。</p>}
        {v.sellable.map((s) => <button key={s.id} className="choice" onClick={() => session.act({ t: 'sell', item: s.id })}>{s.name} ×{s.qty}<small>收購價 {moneyText(s.price)}</small></button>)}
      </>}
      <button className="chip" disabled={v.haggled} onClick={() => session.act({ t: 'haggle' })}>議價<small>{v.haggled ? '今天談過了' : '魅力・議價'}</small></button>
    </section>
  );
}

function CombatActions({ session }: { session: GameSession }) {
  const game = session.game!;
  const v = combatView(game.ctx)!;
  const [target, setTarget] = useState<string | null>(null);
  const alive = v.enemies.filter((e) => !e.down && !e.fled);
  const t = alive.find((e) => e.key === target)?.key ?? alive[0]?.key ?? '';
  const a = (x: Parameters<GameSession['act']>[0]) => session.act(x);
  return (
    <section className="actions" aria-label="戰鬥">
      <div className="scene-title"><span>⚔ {v.name}・第 {v.round} 回合</span><span className="muted" style={{ fontSize: '.85em' }}>生命 {v.player.hp}/{v.player.maxHp}・體力 {v.player.stamina}・魔力 {v.player.mana}・AC {v.player.ac}</span></div>
      {v.enemies.map((e) => (
        <button key={e.key} className={`choice enemy ${e.down || e.fled ? 'down' : ''}`} disabled={e.down || e.fled} aria-pressed={t === e.key} onClick={() => setTarget(e.key)} style={t === e.key ? { borderColor: 'var(--accent)' } : undefined}>
          <span>{t === e.key ? '▶ ' : ''}{e.name}{e.statuses.length ? `（${e.statuses.join('、')}）` : ''}{e.info && <small>{e.info}</small>}</span>
          <span className="muted">{e.fled ? '逃走' : `${e.hp}/${e.maxHp}`}</span>
        </button>
      ))}
      {v.allies.length > 0 && <p className="muted" style={{ fontSize: '.8em' }}>同伴：{v.allies.map((al) => `${al.name} ${al.down ? '（倒下）' : `${al.hp}/${al.maxHp}`}`).join('、')}</p>}
      {v.player.statuses.length > 0 && <p className="muted" style={{ fontSize: '.8em' }}>你的狀態：{v.player.statuses.join('、')}</p>}
      <div className="chips">
        <button className="chip primary" onClick={() => a({ t: 'combat', a: { action: 'attack', target: t } })}>攻擊<small>{v.weapon}</small></button>
        {v.abilities.map((ab) => <button key={ab.id} className="chip" disabled={!ab.enabled} title={ab.description} onClick={() => a({ t: 'combat', a: { action: 'ability', ability: ab.id, target: t } })}>{ab.name}<small>{ab.cost}</small></button>)}
        <button className="chip" onClick={() => a({ t: 'combat', a: { action: 'defend' } })}>防禦<small>AC +2</small></button>
        <button className="chip" onClick={() => a({ t: 'combat', a: { action: 'observe', target: t } })}>觀察敵人<small>智力・生物</small></button>
        {v.environment.map((e) => <button key={e.id} className="chip" onClick={() => a({ t: 'combat', a: { action: 'env', env: e.id, target: t } })}>{e.label}<small>環境</small></button>)}
        {v.items.map((it) => <button key={it.id} className="chip" onClick={() => a({ t: 'combat', a: { action: 'item', item: it.id } })}>{it.name}<small>×{it.qty}</small></button>)}
        {v.canNegotiate && <button className="chip" onClick={() => a({ t: 'combat', a: { action: 'negotiate' } })}>談判</button>}
        <button className="chip" onClick={() => a({ t: 'combat', a: { action: 'flee' } })}>逃跑</button>
        <button className="chip" onClick={() => a({ t: 'combat', a: { action: 'surrender' } })}>投降</button>
      </div>
    </section>
  );
}
