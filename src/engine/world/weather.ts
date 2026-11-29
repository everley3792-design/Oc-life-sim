/**
 * 天氣：每個區域每 6 小時一個時段。結果只依賴（種子、區域、時段序號、上一時段天氣），
 * 跟玩家做了什麼無關，所以讀檔重玩不會因為多走一步而改變天氣。
 */
import type { ContentDB, Season, WeatherKind } from '../content/schema';
import { WEATHERS } from '../content/schema';
import { hashRand } from '../core/rng';
import { round1 } from '../core/util';
import type { GameState, WeatherState } from '../state';
import { seasonOf } from './time';

export const SEGMENT_MIN = 360;

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: '晴朗', cloudy: '多雲', fog: '起霧', drizzle: '毛毛雨', rain: '下雨', storm: '雷雨', snow: '下雪',
};

const SEASON_TEMP: Record<Season, number> = { spring: 14, summer: 25, autumn: 13, winter: 1 };
const WEATHER_TEMP: Record<WeatherKind, number> = { clear: 2, cloudy: 0, fog: -1, drizzle: -2, rain: -3, storm: -4, snow: -6 };
const DIURNAL = [-4, 2, 4, -1];

export function segmentIndex(time: number): number {
  return Math.floor(time / SEGMENT_MIN);
}

function pickWeather(table: Partial<Record<WeatherKind, number>>, r: number): WeatherKind {
  const entries = WEATHERS.filter((w) => (table[w] ?? 0) > 0);
  const total = entries.reduce((s, w) => s + (table[w] ?? 0), 0);
  let acc = r * total;
  for (const w of entries) {
    acc -= table[w] ?? 0;
    if (acc < 0) return w;
  }
  return entries[entries.length - 1] ?? 'clear';
}

export function rollWeather(db: ContentDB, region: string, seed: number, seg: number, prev: WeatherKind | null): WeatherState {
  const time = seg * SEGMENT_MIN;
  const season = seasonOf(time, db.calendar);
  const reg = db.regions.get(region);
  const table = reg ? reg.climate[season] : { clear: 1 };
  const persist = hashRand(seed, region, seg, 'persist');
  let kind: WeatherKind;
  if (prev && (table[prev] ?? 0) > 0 && persist < 0.55) kind = prev;
  else kind = pickWeather(table, hashRand(seed, region, seg, 'kind'));
  // 霧只在清晨時段出現。
  if (kind === 'fog' && seg % 4 !== 1 && seg % 4 !== 0) kind = 'cloudy';
  const noise = (hashRand(seed, region, seg, 'temp') - 0.5) * 4;
  const temperature = round1(SEASON_TEMP[season] + WEATHER_TEMP[kind] + DIURNAL[seg % 4]! + noise);
  return { kind, temperature, segmentStart: seg * SEGMENT_MIN };
}

/** 把天氣推進到目前時間所在的時段（逐段計算，保留連續性）。回傳是否改變。 */
export function updateWeather(gs: GameState, db: ContentDB, region: string): WeatherKind | null {
  const target = segmentIndex(gs.time);
  let seg = segmentIndex(gs.weather.segmentStart);
  if (seg >= target) return null;
  const before = gs.weather.kind;
  // 長時間離開（例如睡很久）最多逐段算 28 段，再往前直接重算，避免無謂迴圈。
  if (target - seg > 28) seg = target - 28;
  let prev = gs.weather.kind;
  while (seg < target) {
    seg++;
    const w = rollWeather(db, region, gs.seed, seg, prev);
    prev = w.kind;
    gs.weather = w;
  }
  return gs.weather.kind !== before ? gs.weather.kind : null;
}

export function weatherIsWet(kind: WeatherKind): boolean {
  return kind === 'drizzle' || kind === 'rain' || kind === 'storm' || kind === 'snow';
}
