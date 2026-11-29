import type { Card } from '../../engine/state';

export function CardOverlay({ card, onDone, remaining }: { card: Card; onDone: () => void; remaining: number }) {
  return (
    <div className={`card-overlay ${card.kind}`} role="dialog" aria-modal="true" aria-label={card.title} onClick={onDone}>
      <div className="card-inner">
        {card.kicker && <div className="card-kicker">{card.kicker}</div>}
        <h1 className="card-title">{card.title}</h1>
        <div className="card-rule" />
        <p className="card-text">{card.text}</p>
        <button className="btn primary card-btn" onClick={(e) => { e.stopPropagation(); onDone(); }}>{remaining > 1 ? '繼續' : card.kind === 'day' ? '開始這一天' : card.kind === 'prologue' ? '走進白蘆渡' : '繼續'}</button>
      </div>
    </div>
  );
}
