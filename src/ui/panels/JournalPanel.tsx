import { useState } from 'react';
import type { GameSession } from '../session';
import { clockText, dateText } from '../../engine/world/time';

export function JournalPanel({ session }: { session: GameSession }) {
  const { db, gs } = session.game!;
  const [tab, setTab] = useState<'journal' | 'log'>('journal');
  return (
    <div className="panel">
      <h2>日記</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'journal'} onClick={() => setTab('journal')}>重要紀錄</button>
        <button role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>完整對話紀錄</button>
      </div>
      {tab === 'journal' && (gs.journal.length === 0 ? <p className="empty">日記還是空白的。</p> :
        [...gs.journal].reverse().map((j, i) => <div key={i} className="card"><p className="meta">{dateText(j.time, db.calendar)} {clockText(j.time)}</p><p>{j.text}</p></div>))}
      {tab === 'log' && <div style={{ fontFamily: 'var(--font-story)', lineHeight: 'var(--leading)' }}>
        {gs.log.map((l) => <p key={l.id} className={`entry ${l.kind}`}><span className="muted" style={{ fontSize: '.75em', fontFamily: 'var(--font-ui)' }}>{clockText(l.time)}　</span>{l.speaker ? `${l.speaker}：` : ''}{l.text}</p>)}
      </div>}
    </div>
  );
}
