import { useEffect, useRef } from 'react';
import type { GameSession } from '../session';
import { DiceRoll } from './DiceRoll';
import { usePrefs } from '../prefs';

/** 一次顯示一段：DM 敘述、對話、擲骰。點擊或按「繼續」翻到下一段。 */
export function BeatPanel({ session }: { session: GameSession }) {
  const { prefs } = usePrefs();
  const beat = session.beats[session.beatIdx];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: 0 }); }, [session.beatIdx, session.beats]);
  if (!beat) return null;
  const more = session.beatIdx < session.beats.length - 1;
  const left = session.beats.length - session.beatIdx - 1;
  const blocked = beat.kind === 'check' && !session.diceDone;
  const advance = () => { if (!blocked && more) session.nextBeat(); };
  return (
    <div className="beat" onClick={advance}>
      <div className="beat-scroll" ref={ref}>
        {beat.kind === 'check' && beat.check && <DiceRoll key={`${session.beatIdx}-${beat.check.line}`} check={beat.check} instant={prefs.reveal === 'instant'} onDone={() => { if (!session.diceDone) { session.diceDone = true; session.bump(); } }} />}
        {beat.kind === 'text' && <p key={session.beatIdx} className={`beat-text ${beat.world ? 'world' : ''} fade`}>{beat.text}</p>}
        {beat.kind === 'dialogue' && <div key={session.beatIdx} className="beat-dialogue fade">{beat.speaker && <div className="who">{beat.speaker}</div>}<p className="beat-text">{beat.text}</p></div>}
        {beat.kind === 'combat' && <div key={session.beatIdx} className="beat-combat fade">{beat.lines!.map((l, i) => <p key={i}>{l}</p>)}</div>}
        {beat.notes.length > 0 && !blocked && <ul className="beat-notes">{beat.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </div>
      {more && !blocked && <div className="beat-foot"><button className="link" onClick={(e) => { e.stopPropagation(); session.skipBeats(); }}>略過 {left} 段</button><button className="btn primary" onClick={(e) => { e.stopPropagation(); advance(); }}>繼續 ▸</button></div>}
    </div>
  );
}
