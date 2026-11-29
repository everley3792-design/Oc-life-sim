import type { ReactNode } from 'react';
import type { WeatherKind } from '../../engine/content/schema';
import { mix, rnd, shade } from './palette';

export interface SceneProps { loc: string; hour: number; weather: WeatherKind; season: 'spring' | 'summer' | 'autumn' | 'winter'; hush?: boolean; restored?: boolean }

// 天空關鍵幀：[時刻, 天頂色, 地平線色]
const SKY: [number, string, string][] = [
  [0, '#0b1226', '#1d2a4d'], [4.5, '#10193a', '#2a3a66'], [6, '#4a5c92', '#f0a679'], [8, '#6fa3dc', '#cfe3f3'],
  [12, '#5b9be0', '#d4ebfa'], [16.5, '#6a9bd2', '#f3dca6'], [18.5, '#4b4a86', '#f08a5a'], [20, '#1c2347', '#5a456e'], [24, '#0b1226', '#1d2a4d'],
];
export function skyColors(h: number): [string, string] {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i]!, b = SKY[i + 1]!;
    if (h >= a[0] && h <= b[0]) { const t = (h - a[0]) / (b[0] - a[0]); return [mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  }
  return [SKY[0]![1], SKY[0]![2]];
}
const isNight = (h: number) => h < 5.5 || h >= 20;

function Sky({ hour, weather }: { hour: number; weather: WeatherKind }) {
  let [top, bot] = skyColors(hour);
  const grey = weather === 'clear' ? 0 : weather === 'cloudy' ? 0.35 : weather === 'fog' ? 0.5 : weather === 'storm' ? 0.75 : 0.55;
  top = mix(top, '#59616e', grey * 0.8); bot = mix(bot, '#9aa2ad', grey);
  const night = isNight(hour);
  const sunT = (hour - 6) / 14; // 6→20
  const sx = 40 + sunT * 320, sy = 150 - Math.sin(Math.max(0, Math.min(1, sunT)) * Math.PI) * 120;
  return (
    <g>
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bot} /></linearGradient></defs>
      <rect width="400" height="240" fill="url(#sky)" />
      {night && Array.from({ length: 36 }, (_, i) => <circle key={i} cx={rnd('st', i) * 400} cy={rnd('st2', i) * 120} r={0.5 + rnd('st3', i) * 1.1} fill="#fff" opacity={(0.4 + rnd('st4', i) * 0.6) * (1 - grey)} />)}
      {night ? <g opacity={1 - grey * 0.8}><circle cx="310" cy="46" r="17" fill="#f4f0dc" /><circle cx="316" cy="42" r="15" fill={top} opacity=".25" /></g>
        : hour >= 5.5 && hour < 20 && <g opacity={1 - grey * 0.85}><circle cx={sx} cy={sy} r="34" fill="#fff6c8" opacity=".25" /><circle cx={sx} cy={sy} r="15" fill="#fff3b0" /></g>}
      {weather !== 'clear' && Array.from({ length: weather === 'cloudy' ? 4 : 7 }, (_, i) => {
        const x = rnd('cl', i) * 380, y = 14 + rnd('cl2', i) * 70, w = 60 + rnd('cl3', i) * 70;
        return <ellipse key={i} cx={x} cy={y} rx={w} ry={13 + rnd('cl4', i) * 8} fill={mix('#ffffff', '#6d7480', weather === 'storm' ? 0.75 : weather === 'cloudy' ? 0.1 : 0.4)} opacity=".85" />;
      })}
    </g>
  );
}

function Weather({ weather, indoor }: { weather: WeatherKind; indoor: boolean }) {
  if (weather === 'clear' || weather === 'cloudy') return null;
  if (weather === 'fog') return <g>{[70, 120, 170].map((y, i) => <ellipse key={y} cx={100 + i * 90} cy={y} rx="220" ry="22" fill="#fff" opacity={indoor ? 0.06 : 0.26} />)}</g>;
  if (indoor) return null;
  const n = weather === 'drizzle' ? 26 : weather === 'snow' ? 40 : 60;
  return (
    <g className={weather === 'snow' ? 'snowfall' : 'rainfall'}>
      {Array.from({ length: n }, (_, i) => {
        const x = rnd('r', i) * 420 - 10, y = rnd('r2', i) * 240;
        return weather === 'snow' ? <circle key={i} cx={x} cy={y} r="1.6" fill="#fff" opacity=".85" /> : <line key={i} x1={x} y1={y} x2={x - 6} y2={y + 14} stroke="#cfe0f2" strokeWidth="1" opacity=".55" />;
      })}
    </g>
  );
}

const Hills = ({ c, y = 150, k = 1 }: { c: string; y?: number; k?: number }) => <path d={`M0 ${y} Q60 ${y - 40 * k} 130 ${y - 10} T260 ${y - 20 * k} T400 ${y - 6} L400 240 L0 240Z`} fill={c} />;
const Tree = ({ x, y, s, c, bells }: { x: number; y: number; s: number; c: string; bells?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-4" y="-6" width="8" height="40" fill={shade(c, -0.55)} />
    <ellipse cx="0" cy="-22" rx="26" ry="34" fill={c} /><ellipse cx="-14" cy="-6" rx="18" ry="22" fill={shade(c, -0.12)} /><ellipse cx="15" cy="-8" rx="17" ry="20" fill={shade(c, 0.08)} />
    {bells && [[-12, 2], [10, -6], [0, 14], [18, 8]].map(([bx, by], i) => <g key={i}><line x1={bx} y1={by! - 6} x2={bx} y2={by} stroke="#4a3d2a" strokeWidth=".8" /><path d={`M${bx! - 3} ${by! + 5} Q${bx} ${by! - 2} ${bx! + 3} ${by! + 5}Z`} fill="#b08a3a" /></g>)}
  </g>
);
const Bell = ({ x, y, s = 1, c = '#c49a3c' }: { x: number; y: number; s?: number; c?: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><line x1="0" y1="-10" x2="0" y2="0" stroke="#3d3222" strokeWidth="1" /><path d="M-6 12 Q-6 0 0 0 Q6 0 6 12Z" fill={c} /><rect x="-7" y="11" width="14" height="2.4" rx="1" fill={shade(c, -0.15)} /></g>
);
const Window = ({ x, y, w = 60, h = 70, hour, weather }: { x: number; y: number; w?: number; h?: number; hour: number; weather: WeatherKind }) => {
  const [t, b] = skyColors(hour);
  const id = `w${x}${y}`;
  return (
    <g>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={mix(t, '#59616e', weather === 'clear' ? 0 : 0.5)} /><stop offset="1" stopColor={mix(b, '#9aa2ad', weather === 'clear' ? 0 : 0.5)} /></linearGradient></defs>
      <rect x={x - 4} y={y - 4} width={w + 8} height={h + 8} fill="#3a2a1c" /><rect x={x} y={y} width={w} height={h} fill={`url(#${id})`} />
      {weather === 'rain' || weather === 'storm' ? Array.from({ length: 8 }, (_, i) => <line key={i} x1={x + rnd(id, i) * w} y1={y + rnd(id, i + 9) * h} x2={x + rnd(id, i) * w - 3} y2={y + rnd(id, i + 9) * h + 9} stroke="#cfe0f2" strokeWidth=".8" opacity=".6" />) : null}
      <line x1={x + w / 2} y1={y} x2={x + w / 2} y2={y + h} stroke="#3a2a1c" strokeWidth="3" /><line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} stroke="#3a2a1c" strokeWidth="3" />
    </g>
  );
};
const Fire = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} className="flicker"><ellipse cx="0" cy="-8" rx="26" ry="26" fill="#ff9a3c" opacity=".22" /><path d="M-9 0 Q-12 -14 0 -26 Q12 -14 9 0Z" fill="#ff7a2a" /><path d="M-5 0 Q-6 -9 0 -17 Q6 -9 5 0Z" fill="#ffd25a" /></g>
);
const Room = ({ wall, floor, hour, glow }: { wall: string; floor: string; hour: number; glow?: string }) => (
  <g>
    <rect width="400" height="240" fill={wall} />
    <rect y="170" width="400" height="70" fill={floor} />
    <rect y="166" width="400" height="6" fill={shade(floor, -0.3)} />
    {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={i * 90 - 10} y="0" width="10" height="170" fill={shade(wall, -0.2)} opacity=".5" />)}
    {glow && <rect width="400" height="240" fill={glow} opacity={isNight(hour) ? 0.18 : 0.08} />}
  </g>
);

function Content({ p }: { p: SceneProps }): ReactNode {
  const { loc, hour, weather, season } = p;
  const night = isNight(hour);
  const leaf = season === 'autumn' ? '#b5733a' : season === 'winter' ? '#cfd8d6' : season === 'spring' ? '#6f9a5a' : '#4d7e45';
  const ground = season === 'winter' ? '#dfe6e8' : season === 'autumn' ? '#8a7a45' : '#5f8a4c';
  const dim = night ? 0.45 : weather === 'clear' ? 0 : 0.18;
  const fog = (c: string) => mix(c, '#0d1226', dim);
  switch (loc) {
    case 'loc.tavern':
      return <g>
        <Room wall="#5a3f2b" floor="#3a2718" hour={hour} glow="#ff9a3c" />
        <Window x={36} y={46} hour={hour} weather={weather} />
        <rect x="150" y="24" width="220" height="12" fill="#2d1d12" />
        {[170, 210, 250, 290, 330].map((x, i) => <g key={x}><line x1={x} y1="36" x2={x} y2={52 + (i % 2) * 8} stroke="#2d1d12" strokeWidth="1.5" /><ellipse cx={x} cy={58 + (i % 2) * 8} rx="7" ry="9" fill={i % 2 ? '#d9c9a0' : '#b5483a'} /></g>)}
        <rect x="262" y="96" width="110" height="76" fill="#4a4a50" /><rect x="272" y="110" width="90" height="62" fill="#17110c" /><Fire x={317} y={170} s={1.3} />
        <rect x="258" y="88" width="118" height="12" fill="#6a6a72" />
        <ellipse cx="120" cy="196" rx="64" ry="10" fill="#2a1a10" /><rect x="64" y="176" width="112" height="10" rx="3" fill="#7a5233" /><rect x="76" y="186" width="8" height="22" fill="#5a3b22" /><rect x="156" y="186" width="8" height="22" fill="#5a3b22" />
        <rect x="96" y="164" width="12" height="12" rx="2" fill="#c9a24a" /><rect x="126" y="166" width="12" height="10" rx="2" fill="#c9a24a" />
        <rect x="0" y="140" width="52" height="100" fill="#3b2616" /><rect x="6" y="148" width="40" height="8" fill="#6a4a2c" /><rect x="6" y="168" width="40" height="8" fill="#6a4a2c" />
      </g>;
    case 'loc.tavern_room': case 'loc.home_hest': case 'loc.inn_guest': case 'loc.home_garda': case 'loc.home_gren': case 'loc.home_freya': case 'loc.home_victor': case 'loc.home_sima': case 'loc.temple_quarters':
      return <g>
        <Room wall="#6a5440" floor="#4a3524" hour={hour} glow="#ffb04a" />
        <Window x={290} y={44} w={70} h={80} hour={hour} weather={weather} />
        <rect x="40" y="132" width="150" height="42" rx="4" fill="#8a6a4a" /><rect x="40" y="118" width="48" height="22" rx="6" fill="#e8e0d0" /><rect x="40" y="136" width="150" height="26" fill="#9a4a42" opacity=".85" />
        <rect x="224" y="150" width="26" height="24" fill="#5a3b22" /><rect x="232" y="132" width="3" height="20" fill="#d9d2b0" /><circle cx="233.5" cy="128" r="6" fill="#ffd25a" className="flicker" /><circle cx="233.5" cy="128" r="22" fill="#ffd25a" opacity=".15" />
      </g>;
    case 'loc.market': {
      const houses = [[10, 80, 110], [135, 92, 100], [265, 74, 125]];
      return <g>
        <Hills c={fog(season === 'winter' ? '#c8d2d8' : '#6c8a60')} y={120} />
        {houses.map(([x, y, w], i) => <g key={i}><rect x={x} y={y} width={w} height={150 - y! + 20} fill={fog(['#a87c58', '#b98e64', '#9a7050'][i]!)} /><path d={`M${x! - 8} ${y} L${x! + w! / 2} ${y! - 34} L${x! + w! + 8} ${y}Z`} fill={fog('#6a3f2e')} />
          <rect x={x! + 14} y={y! + 20} width="22" height="26" fill={fog('#3a2a1c')} /><rect x={x! + w! - 38} y={y! + 20} width="22" height="26" fill={night ? '#ffc86a' : fog('#3a2a1c')} />
          {[0, 1, 2, 3].map((k) => <Bell key={k} x={x! + 16 + k * (w! / 4)} y={y! + 2} s={0.55 + (k % 2) * 0.2} c={fog('#c49a3c')} />)}</g>)}
        <rect y="168" width="400" height="72" fill={fog('#9a9486')} />{Array.from({ length: 30 }, (_, i) => <ellipse key={i} cx={rnd('cb', i) * 400} cy={176 + rnd('cb2', i) * 60} rx={10 + rnd('cb3', i) * 8} ry="3" fill={fog('#857f72')} opacity=".6" />)}
        <ellipse cx="200" cy="198" rx="30" ry="9" fill={fog('#6a655a')} /><rect x="172" y="176" width="56" height="22" fill={fog('#8a8478')} /><ellipse cx="200" cy="176" rx="28" ry="8" fill={fog('#2c4a66')} />
        <rect x="294" y="196" width="70" height="26" fill={fog('#c9a24a')} /><path d="M288 196 L329 176 L370 196Z" fill={fog('#b5483a')} />
      </g>;
    }
    case 'loc.smithy':
      return <g>
        <Room wall="#2c2824" floor="#1c1a18" hour={12} glow="#ff6a1a" />
        <radialGradient id="fg"><stop offset="0" stopColor="#ff8a2a" stopOpacity=".7" /><stop offset="1" stopColor="#ff8a2a" stopOpacity="0" /></radialGradient>
        <rect width="400" height="240" fill="url(#fg)" opacity=".7" transform="translate(120 40) scale(.6)" />
        <rect x="250" y="70" width="120" height="104" fill="#4a4540" /><rect x="262" y="104" width="96" height="70" fill="#120c08" /><Fire x={310} y={172} s={1.6} /><rect x="246" y="62" width="128" height="12" fill="#6a645e" />
        <rect x="110" y="156" width="70" height="16" fill="#3a3a40" /><path d="M100 156 L190 156 L180 144 L110 144Z" fill="#4a4a52" /><rect x="132" y="172" width="26" height="40" fill="#3a3a40" />
        {[30, 56, 82, 108].map((x, i) => <g key={x}><line x1={x} y1="30" x2={x} y2={64 + i * 4} stroke="#6a6a72" strokeWidth="3" /><rect x={x - 6} y={64 + i * 4} width="12" height="8" fill="#6a6a72" /></g>)}
      </g>;
    case 'loc.temple':
      return <g>
        <Room wall="#8a867c" floor="#6a665e" hour={12} />
        {[40, 150, 260, 370].map((x) => <g key={x}><rect x={x - 12} y="20" width="24" height="150" fill="#a8a498" /><rect x={x - 16} y="14" width="32" height="10" fill="#bcb8aa" /></g>)}
        <path d="M0 24 Q55 -30 110 24" fill="none" stroke="#a8a498" strokeWidth="8" /><path d="M110 24 Q205 -40 300 24" fill="none" stroke="#a8a498" strokeWidth="8" />
        <path d="M150 0 L240 0 L290 170 L100 170Z" fill="#fff6d0" opacity={night ? 0.06 : 0.17} />
        <line x1="200" y1="0" x2="200" y2="50" stroke="#3d3222" strokeWidth="4" />
        <path d="M150 140 Q150 56 200 52 Q250 56 250 140Z" fill="#8a6a2a" /><path d="M150 140 Q150 56 200 52 Q222 56 236 96 Q210 74 190 80 Q172 100 170 140Z" fill="#a8843a" opacity=".6" />
        <ellipse cx="200" cy="141" rx="50" ry="8" fill="#5a4418" /><ellipse cx="200" cy="143" rx="40" ry="5" fill="#1a1208" />
        {[60, 340].map((x) => <g key={x}><rect x={x - 3} y="150" width="6" height="22" fill="#e8e0c0" /><circle cx={x} cy="146" r="5" fill="#ffd25a" className="flicker" /><circle cx={x} cy="146" r="18" fill="#ffd25a" opacity=".15" /></g>)}
      </g>;
    case 'loc.dock':
      return <g>
        <Hills c={fog('#4f6e58')} y={128} k={0.6} />
        <rect y="140" width="400" height="100" fill={fog('#3f6a8a')} />
        {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${rnd('wv', i) * 380} ${150 + i * 9} q10 -5 20 0 q10 5 20 0`} stroke="#fff" strokeWidth="1" fill="none" opacity=".25" />)}
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${rnd('rd', i) * 400} 142 l${(rnd('rd2', i) - 0.5) * 6} -${14 + rnd('rd3', i) * 14}`} stroke={fog('#7a8a4a')} strokeWidth="2" />)}
        <rect x="0" y="176" width="260" height="14" fill={fog('#7a5a3a')} />{Array.from({ length: 12 }, (_, i) => <line key={i} x1={i * 22} y1="176" x2={i * 22} y2="190" stroke={fog('#4a3220')} strokeWidth="1" />)}
        {[30, 130, 230].map((x) => <rect key={x} x={x} y="170" width="8" height="52" fill={fog('#4a3220')} />)}
        <path d="M270 168 L380 168 L360 190 L290 190Z" fill={fog('#8a5a3a')} /><line x1="330" y1="168" x2="330" y2="120" stroke={fog('#4a3220')} strokeWidth="3" /><path d="M330 124 L330 164 L360 164Z" fill={fog('#e8e0cc')} />
        {night && <g><circle cx="26" cy="166" r="14" fill="#ffc86a" opacity=".3" /><circle cx="26" cy="166" r="4" fill="#ffd98a" /></g>}
      </g>;
    case 'loc.herbalist':
      return <g>
        <Room wall="#6a7a52" floor="#4a3a28" hour={hour} glow="#9ad06a" />
        {[0, 1, 2].map((r) => <g key={r}><rect x="20" y={50 + r * 40} width="170" height="5" fill="#4a3322" />{Array.from({ length: 6 }, (_, i) => <rect key={i} x={28 + i * 27} y={32 + r * 40} width="16" height="18" rx="3" fill={['#7aa86a', '#c87a8a', '#d9c27a', '#7a9ac8', '#a87ac8', '#9ac8a8'][(i + r) % 6]} opacity=".9" />)}</g>)}
        {Array.from({ length: 7 }, (_, i) => <g key={i}><line x1={220 + i * 24} y1="0" x2={220 + i * 24} y2={30 + (i % 3) * 12} stroke="#3a2a1a" strokeWidth="1" /><ellipse cx={220 + i * 24} cy={42 + (i % 3) * 12} rx="7" ry="14" fill={['#6a9a52', '#a8a852', '#8aaa6a'][i % 3]} /></g>)}
        <rect x="236" y="130" width="120" height="14" fill="#5a4330" /><rect x="244" y="144" width="8" height="60" fill="#5a4330" /><rect x="340" y="144" width="8" height="60" fill="#5a4330" />
        <circle cx="270" cy="118" r="16" fill="#9ad06a" opacity=".75" /><rect x="264" y="98" width="12" height="10" fill="#d8d8d0" /><circle cx="270" cy="118" r="30" fill="#9ad06a" opacity=".15" className="flicker" />
        <circle cx="320" cy="122" r="11" fill="#c87a8a" opacity=".8" /><rect x="315" y="106" width="10" height="8" fill="#d8d8d0" />
      </g>;
    case 'loc.reedbank':
      return <g>
        <Hills c={fog('#5a7a50')} y={120} k={0.5} />
        <rect y="136" width="400" height="104" fill={fog('#4a7388')} />
        {Array.from({ length: 22 }, (_, i) => { const x = rnd('rb', i) * 420 - 10, h = 60 + rnd('rb2', i) * 80; return <g key={i} className="sway" style={{ animationDelay: `${rnd('rb3', i)}s` }}><path d={`M${x} 240 Q${x + (rnd('rb4', i) - 0.5) * 30} ${240 - h / 2} ${x + (rnd('rb4', i) - 0.5) * 20} ${240 - h}`} stroke={fog(season === 'autumn' ? '#b59a52' : '#6a8a46')} strokeWidth="3" fill="none" /><ellipse cx={x + (rnd('rb4', i) - 0.5) * 20} cy={240 - h - 6} rx="3" ry="10" fill={fog('#8a6a3a')} /></g>; })}
        {!night && <g transform="translate(300 150)"><ellipse cx="0" cy="0" rx="10" ry="5" fill="#f4f4f0" /><path d="M6 -2 Q18 -22 14 -42" stroke="#f4f4f0" strokeWidth="3" fill="none" /><path d="M14 -42 L26 -40" stroke="#e8a83a" strokeWidth="2" /><line x1="-2" y1="4" x2="-2" y2="22" stroke="#5a4a3a" strokeWidth="2" /></g>}
      </g>;
    case 'loc.forest_edge':
      return <g>
        <Hills c={fog(mix(ground, '#2a3a2a', 0.4))} y={130} k={0.5} />
        {[20, 90, 340, 380].map((x, i) => <Tree key={x} x={x} y={150 + (i % 2) * 6} s={0.9 + (i % 2) * 0.2} c={fog(leaf)} bells />)}
        <rect y="176" width="400" height="64" fill={fog(ground)} />
        <rect x="120" y="164" width="210" height="18" fill={fog('#7a766c')} />{Array.from({ length: 9 }, (_, i) => <line key={i} x1={120 + i * 24} y1="164" x2={120 + i * 24} y2="182" stroke={fog('#5a564c')} strokeWidth="1.5" />)}
        <path d="M200 240 Q220 200 250 182" stroke={fog('#a89a78')} strokeWidth="14" fill="none" opacity=".7" />
        {[160, 230, 300].map((x, i) => <Bell key={x} x={x} y={92 + i * 6} s={0.8} c={fog('#a37a30')} />)}
      </g>;
    case 'loc.hunter_cabin':
      return <g>
        <Hills c={fog('#3f5a40')} y={140} k={0.5} />
        {[30, 360].map((x) => <Tree key={x} x={x} y={156} s={1} c={fog(leaf)} />)}
        <rect y="180" width="400" height="60" fill={fog(ground)} />
        <rect x="110" y="96" width="180" height="90" fill={fog('#7a5a3a')} />{Array.from({ length: 6 }, (_, i) => <line key={i} x1="110" y1={108 + i * 14} x2="290" y2={108 + i * 14} stroke={fog('#5a4026')} strokeWidth="1.5" />)}
        <path d="M100 98 L200 54 L300 98Z" fill={fog('#4a3220')} /><rect x="184" y="130" width="34" height="56" fill={fog('#2a1c10')} /><rect x="238" y="122" width="30" height="26" fill={night ? '#ffc86a' : fog('#3a2a1c')} />
        <rect x="312" y="122" width="40" height="64" fill={fog('#6a4a2a')} /><ellipse cx="332" cy="146" rx="14" ry="22" fill={fog('#9a9a98')} />
      </g>;
    case 'loc.bell_grove':
      return <g>
        <rect width="400" height="240" fill={mix('#1c2a24', '#050810', night ? 0.7 : 0.1)} opacity=".55" />
        {[10, 70, 150, 230, 300, 380].map((x, i) => <Tree key={x} x={x} y={130 + (i % 3) * 10} s={1.3 - (i % 2) * 0.25} c={fog(mix(leaf, '#1d3328', 0.55))} bells />)}
        <rect y="190" width="400" height="50" fill={fog('#2a3d2e')} />
        {Array.from({ length: 22 }, (_, i) => <Bell key={i} x={rnd('gb', i) * 400} y={20 + rnd('gb2', i) * 90} s={0.4 + rnd('gb3', i) * 0.4} c={fog('#9a7a30')} />)}
        {night && Array.from({ length: 12 }, (_, i) => <g key={i}><circle cx={rnd('mu', i) * 400} cy={200 + rnd('mu2', i) * 36} r="9" fill="#7affc8" opacity=".15" /><circle cx={rnd('mu', i) * 400} cy={200 + rnd('mu2', i) * 36} r="2.4" fill="#aaffdc" /></g>)}
        <ellipse cx="200" cy="215" rx="260" ry="26" fill="#cfe8dc" opacity=".12" />
      </g>;
    case 'loc.old_watchtower':
      return <g>
        <Hills c={fog('#3f5a48')} y={150} k={0.8} />
        <path d="M0 190 Q120 140 200 150 Q300 140 400 190 L400 240 L0 240Z" fill={fog('#4a6a50')} />
        <path d="M150 60 L246 60 L240 160 L156 160Z" fill={fog('#7a766e')} /><path d="M148 60 L168 40 L188 56 L206 36 L226 54 L248 60Z" fill={fog('#6a665e')} />
        <rect x="186" y="112" width="26" height="48" fill="#1a1612" /><rect x="164" y="80" width="14" height="22" fill="#1a1612" /><rect x="222" y="80" width="14" height="22" fill="#1a1612" />
        {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${160 + rnd('vn', i) * 80} 60 q${(rnd('vn2', i) - 0.5) * 10} 30 ${(rnd('vn2', i) - 0.5) * 6} ${30 + rnd('vn3', i) * 40}`} stroke="#4a7a46" strokeWidth="1.5" fill="none" />)}
        <g transform="translate(300 176) rotate(-14)"><path d="M-22 0 Q-22 -30 0 -32 Q22 -30 22 0Z" fill="#8a6a2a" /><path d="M-2 -32 L4 0 L-6 0 L0 -20Z" fill="#1a1208" /></g>
        {p.hush && <g><circle cx="300" cy="150" r="46" fill="#05030a" opacity=".78" /><circle cx="300" cy="150" r="64" fill="#05030a" opacity=".3" /></g>}
        {p.restored && <g>{[0, 1, 2].map((i) => <path key={i} d={`M${290 + i * 12} ${120 - i * 8} q8 -8 0 -16`} stroke="#fff3b0" strokeWidth="2" fill="none" opacity=".6" />)}</g>}
      </g>;
    default:
      return <g><Hills c={fog('#5a7a50')} y={150} /></g>;
  }
}

const INDOOR = new Set(['loc.tavern', 'loc.tavern_room', 'loc.smithy', 'loc.temple', 'loc.herbalist', 'loc.home_hest', 'loc.home_garda', 'loc.home_gren', 'loc.home_freya', 'loc.home_victor', 'loc.home_sima', 'loc.temple_quarters', 'loc.inn_guest', 'loc.hunter_cabin']);
const FULLY_INDOOR = new Set([...INDOOR].filter((x) => x !== 'loc.hunter_cabin'));

export function SceneArt(p: SceneProps) {
  const indoor = FULLY_INDOOR.has(p.loc);
  const night = isNight(p.hour);
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" role="img" aria-label="場景插畫" style={{ display: 'block' }}>
      {!indoor && <Sky hour={p.hour} weather={p.weather} />}
      <Content p={p} />
      <Weather weather={p.weather} indoor={indoor} />
      {!indoor && night && <rect width="400" height="240" fill="#0a1030" opacity=".2" />}
      <rect width="400" height="240" fill="url(#vig)" />
      <defs><radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".38" /></radialGradient></defs>
    </svg>
  );
}
