import { Fragment, useState } from 'react';
import type { GameSession } from '../session';
import { peopleView } from '../../engine/view';
import { likeLabel } from '../../engine/npc/dialogue';
import type { RelAxis } from '../../engine/content/schema';

const AX: [RelAxis, string][] = [['affinity', '好感'], ['trust', '信任'], ['respect', '尊敬'], ['familiarity', '熟悉'], ['intimacy', '親密'], ['romance', '心動'], ['hostility', '敵意']];

export function PeoplePanel({ session, onTalk }: { session: GameSession; onTalk: () => void }) {
  const game = session.game!;
  const people = peopleView(game.ctx);
  const [open, setOpen] = useState<string | null>(null);
  if (people.length === 0) return <div className="panel"><h2>人物</h2><p className="empty">還沒有認識任何人。去和鎮上的人說說話吧。</p></div>;
  return (
    <div className="panel">
      <h2>人物（{people.length}）</h2>
      {people.map((p) => (
        <div key={p.id} className="card">
          <button className="row" style={{ width: '100%', background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', minHeight: 44 }} onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
            <span><b>{p.name}</b><span className="meta">　{p.occupation}</span><br /><span className="meta">{p.where}</span></span>
            <span className="tag">{p.relation}</span>
          </button>
          {open === p.id && <>
            <p className="meta">{p.race}・{p.age} 歲・{p.pronoun}</p>
            <p>{p.appearance}</p>
            {p.bio.map((b) => <p key={b}>{b}</p>)}
            <div className="kv" style={{ margin: '10px 0' }}>
              {AX.filter(([a]) => a !== 'romance' || p.rel.romance > 0).filter(([a]) => a !== 'hostility' || p.rel.hostility > 0).map(([a, label]) => (
                <Fragment key={a}><dt>{label}</dt><dd><div className={`meter ${p.rel[a] < 0 || a === 'hostility' ? 'neg' : ''}`}><i style={{ width: `${Math.min(100, Math.abs(p.rel[a]))}%` }} /></div></dd></Fragment>
              ))}
            </div>
            {p.likes.length > 0 && <p className="meta">喜歡：{p.likes.map(likeLabel).join('、')}</p>}
            {p.memories.length > 0 && <><p className="meta" style={{ marginTop: 8 }}>{p.short}記得：</p>{p.memories.map((m) => <span key={m} className="tag">{m}</span>)}</>}
            {game.gs.npcs[p.id]!.location === game.gs.player.location && game.gs.npcs[p.id]!.available && !game.gs.combat && game.gs.scene?.kind !== 'event' &&
              <button className="btn primary" style={{ marginTop: 8 }} onClick={() => { if (session.act({ t: 'talk', npc: p.id }).ok) onTalk(); }}>交談</button>}
          </>}
        </div>
      ))}
    </div>
  );
}
