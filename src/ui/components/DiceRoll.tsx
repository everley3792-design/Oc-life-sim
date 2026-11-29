import { useEffect, useState } from 'react';
import type { CheckLog } from '../../engine/state';
import { signed } from '../../engine/core/util';

const TONE: Record<string, string> = { critSuccess: 'var(--good)', success: 'var(--good)', partial: 'var(--warn)', failure: 'var(--bad)', critFailure: 'var(--bad)' };

/** d20 擲骰：數字快速跳動 → 停在結果 → 顯示加值明細與判定等級。 */
export function DiceRoll({ check, onDone, instant }: { check: CheckLog; onDone: () => void; instant: boolean }) {
  const [shown, setShown] = useState<number | null>(instant ? check.roll : 1 + Math.floor(Math.random() * 20));
  const [phase, setPhase] = useState<'rolling' | 'result'>(instant || check.roll === null ? 'result' : 'rolling');
  useEffect(() => {
    if (phase === 'result') { onDone(); return; }
    let n = 0;
    const iv = window.setInterval(() => {
      n++;
      setShown(1 + Math.floor(Math.random() * 20));
      if (n >= 14) { window.clearInterval(iv); setShown(check.roll); setPhase('result'); }
    }, 70);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  const nat = check.roll === 20 ? 'nat20' : check.roll === 1 ? 'nat1' : '';
  const tone = TONE[check.tier] ?? 'var(--ink)';
  return (
    <div className="dice-card" role="status" aria-live="polite">
      <div className="dice-title">{check.label}　<span className="muted">DC {check.dc}</span></div>
      <div className={`d20 ${phase} ${nat}`} aria-label={check.roll === null ? '取十' : `擲出 ${check.roll}`}>
        <svg viewBox="0 0 100 100" className="d20-shape" aria-hidden><polygon points="50,4 92,28 92,72 50,96 8,72 8,28" fill="var(--surface)" stroke={phase === 'result' ? tone : 'var(--ink-3)'} strokeWidth="4" /><polygon points="50,4 92,28 50,40 8,28" fill="none" stroke="var(--line)" strokeWidth="2" /><polygon points="50,40 92,72 8,72" fill="none" stroke="var(--line)" strokeWidth="2" /></svg>
        <span className="d20-num">{check.roll === null ? '10' : shown ?? '?'}</span>
      </div>
      {phase === 'result' && <>
        <div className="dice-mods">{check.roll === null ? '熟練處理（取 10）' : `d20 ${check.roll}`}{check.mods.map((m) => <span key={m.label}>　{m.label} {signed(m.value)}</span>)}</div>
        <div className="dice-total" style={{ color: tone }}>{check.total} 對 {check.dc}　→　{check.tierLabel}{nat === 'nat20' ? '　✦ 天然 20！' : nat === 'nat1' ? '　✖ 天然 1……' : ''}</div>
      </>}
    </div>
  );
}
