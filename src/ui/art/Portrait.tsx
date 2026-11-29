import type { Look } from '../../engine/content/schema';
import { shade } from './palette';

export type Mood = 'neutral' | 'happy' | 'worried' | 'angry' | 'sad';

/** 向量立繪：由 Look 參數程式繪製，viewBox 100×120。 */
export function Portrait({ look, mood = 'neutral', size = 96, ring }: { look: Look; mood?: Mood; size?: number; ring?: string }) {
  const { skin, hair, eyes, outfit, accent } = look;
  const sk2 = shade(skin, -0.14);
  const hair2 = shade(hair, -0.25);
  const h = size * 1.2;
  const brow = mood === 'angry' ? [-6, 6] : mood === 'worried' || mood === 'sad' ? [5, -5] : [0, 0];
  const mouth = { neutral: 'M42 82 Q50 85 58 82', happy: 'M40 80 Q50 92 60 80', worried: 'M42 85 Q50 80 58 85', angry: 'M42 85 Q50 80 58 85', sad: 'M42 86 Q50 80 58 86' }[mood];
  const earShape = (side: -1 | 1) => {
    const x = 50 + side * 29;
    switch (look.ears) {
      case 'pointed': return <path d={`M${x} 62 L${x + side * 17} 44 L${x + side * 2} 78 Z`} fill={skin} stroke={sk2} strokeWidth="1" />;
      case 'fox': return <path d={`M${x - side * 4} 56 L${x + side * 10} 22 L${x + side * 3} 64 Z`} fill={hair} stroke={hair2} strokeWidth="1" />;
      case 'wolf': return <path d={`M${x - side * 6} 52 L${x + side * 9} 24 L${x + side * 4} 62 Z`} fill={hair} stroke={hair2} strokeWidth="1" />;
      case 'hare': return <path d={`M${x - side * 4} 46 Q${x + side * 8} -2 ${x + side * 2} 56 Z`} fill={hair} stroke={hair2} strokeWidth="1" />;
      case 'cat': return <path d={`M${x - side * 6} 54 L${x + side * 6} 28 L${x + side * 6} 62 Z`} fill={hair} stroke={hair2} strokeWidth="1" />;
      default: return <ellipse cx={x} cy={68} rx="5" ry="8" fill={skin} stroke={sk2} strokeWidth="1" />;
    }
  };
  const frontHair = (() => {
    switch (look.hairStyle) {
      case 'bald': return null;
      case 'long': return <path d="M24 66 Q22 22 50 20 Q78 22 76 66 Q70 40 50 38 Q30 40 24 66Z" fill={hair} />;
      case 'ponytail': return <path d="M26 62 Q26 24 50 22 Q74 24 74 62 Q66 42 50 40 Q34 42 26 62Z" fill={hair} />;
      case 'bun': return <><circle cx="50" cy="16" r="10" fill={hair} /><path d="M26 60 Q26 24 50 24 Q74 24 74 60 Q64 42 50 40 Q36 42 26 60Z" fill={hair} /></>;
      case 'braid': return <path d="M26 62 Q24 24 50 22 Q76 24 74 62 Q64 40 50 40 Q36 40 26 62Z" fill={hair} />;
      case 'messy': return <path d="M25 62 Q18 34 32 24 L38 18 L46 24 L54 16 L62 24 L72 20 Q82 34 75 62 Q66 40 50 42 Q34 40 25 62Z" fill={hair} />;
      case 'cap': return <path d="M26 56 Q26 22 50 22 Q74 22 74 56 Z" fill={hair} />;
      default: return <path d="M26 62 Q24 26 50 24 Q76 26 74 62 Q66 42 50 42 Q34 42 26 62Z" fill={hair} />;
    }
  })();
  const backHair = look.hairStyle === 'long' ? <path d="M22 70 Q18 24 50 18 Q82 24 78 70 L76 112 L24 112Z" fill={hair2} />
    : look.hairStyle === 'ponytail' ? <path d="M72 44 Q92 52 84 96 Q76 70 70 58Z" fill={hair2} />
    : look.hairStyle === 'braid' ? <path d="M70 50 Q90 60 82 108 L74 108 Q78 70 68 58Z" fill={hair2} /> : null;
  return (
    <svg viewBox="0 0 100 120" width={size} height={h} role="img" aria-hidden style={{ display: 'block', overflow: 'visible', transform: `scaleY(${look.tall})`, transformOrigin: 'bottom' }}>
      {ring && <circle cx="50" cy="60" r="56" fill="none" stroke={ring} strokeWidth="3" opacity=".8" />}
      {backHair}
      <path d="M8 120 Q10 94 36 92 L64 92 Q90 94 92 120Z" fill={outfit} />
      <path d="M38 92 L50 106 L62 92Z" fill={accent} opacity=".9" />
      <rect x="43" y="78" width="14" height="18" fill={sk2} />
      {earShape(-1)}{earShape(1)}
      <ellipse cx="50" cy="60" rx="25" ry="28" fill={skin} />
      {look.extra === 'freckles' && [[40, 66], [44, 69], [56, 69], [60, 66], [38, 70], [62, 70]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.1" fill={sk2} />)}
      {look.extra === 'scar' && <path d="M60 48 L66 70" stroke="#a65a4a" strokeWidth="1.6" strokeLinecap="round" />}
      {look.beard !== 'none' && <path d={look.beard === 'long' ? 'M28 66 Q34 112 50 112 Q66 112 72 66 Q64 86 50 86 Q36 86 28 66Z' : 'M30 68 Q38 90 50 90 Q62 90 70 68 Q62 80 50 80 Q38 80 30 68Z'} fill={hair2} />}
      {frontHair}
      {look.extra === 'headband' && <rect x="25" y="44" width="50" height="6" rx="2" fill={accent} />}
      <g stroke={hair2} strokeWidth="2" strokeLinecap="round" fill="none">
        <path d={`M34 ${54 + brow[0]!} L46 ${54 + brow[1]!}`} /><path d={`M54 ${54 + brow[1]!} L66 ${54 + brow[0]!}`} />
      </g>
      <ellipse cx="40" cy="62" rx="4.2" ry={mood === 'happy' ? 2.2 : 4.4} fill="#fff" /><ellipse cx="60" cy="62" rx="4.2" ry={mood === 'happy' ? 2.2 : 4.4} fill="#fff" />
      {mood !== 'happy' && <><circle cx="40" cy="62.5" r="2.7" fill={eyes} /><circle cx="60" cy="62.5" r="2.7" fill={eyes} /><circle cx="40.8" cy="61.6" r=".8" fill="#fff" /><circle cx="60.8" cy="61.6" r=".8" fill="#fff" /></>}
      {look.extra === 'glasses' && <g stroke="#3a3a3a" strokeWidth="1.4" fill="none"><circle cx="40" cy="62" r="7" /><circle cx="60" cy="62" r="7" /><path d="M47 62 L53 62" /></g>}
      <path d="M50 66 L48 74 L52 74" stroke={sk2} strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <path d={mouth} stroke="#7a3a35" strokeWidth="1.8" fill={mood === 'happy' ? '#b5584f' : 'none'} strokeLinecap="round" />
    </svg>
  );
}
