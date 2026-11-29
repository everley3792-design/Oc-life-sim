import { useState } from 'react';
import type { GameSession } from '../session';

const CAT = { beast: '野獸', bird: '鳥類', fish: '魚類', insect: '昆蟲', amphibian: '兩棲', spirit: '精怪', aberration: '異形', humanoid: '人形' } as const;

export function CodexPanel({ session }: { session: GameSession }) {
  const { db, gs } = session.game!;
  const [tab, setTab] = useState<'creature' | 'lore' | 'place'>('creature');
  const creatures = [...db.creatures.values()];
  return (
    <div className="panel">
      <h2>圖鑑</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'creature'} onClick={() => setTab('creature')}>生物 {Object.keys(gs.discoveries.creature).length}/{creatures.length}</button>
        <button role="tab" aria-selected={tab === 'lore'} onClick={() => setTab('lore')}>知識 {Object.keys(gs.discoveries.lore).length}/{db.lore.size}</button>
        <button role="tab" aria-selected={tab === 'place'} onClick={() => setTab('place')}>地點</button>
      </div>
      {tab === 'creature' && creatures.map((c) => {
        const lv = gs.discoveries.creature[c.id] ?? 0;
        if (!lv) return <div key={c.id} className="card muted">？？？<span className="meta">　{CAT[c.category]}</span></div>;
        return (
          <div key={c.id} className="card">
            <div className="row"><b>{c.name}</b><span className="tag">{CAT[c.category]}・{'★'.repeat(lv)}{'☆'.repeat(3 - lv)}</span></div>
            <p>{c.description}</p>
            <p className="meta">活動：{c.active}・食性：{c.diet}・棲地：{c.habitat.map((h) => db.locations.get(h)?.name).join('、')}</p>
            {c.lore.filter((l) => l.level <= lv).map((l) => <p key={l.level} className="meta">・{l.text}</p>)}
          </div>
        );
      })}
      {tab === 'lore' && [...db.lore.values()].map((l) => gs.discoveries.lore[l.id]
        ? <div key={l.id} className="card"><div className="row"><b>{l.title}</b><span className="tag">{l.category}</span></div><p>{l.text}</p></div>
        : <div key={l.id} className="card muted">尚未得知的{l.category}知識</div>)}
      {tab === 'place' && [...db.locations.values()].filter((l) => gs.discoveries.location[l.id]).map((l) => (
        <div key={l.id} className="card"><b>{l.name}</b><p className="meta">{typeof l.description === 'string' ? l.description : l.description[0]!.text}</p></div>
      ))}
    </div>
  );
}
