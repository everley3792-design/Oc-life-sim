/**
 * 決定性亂數。狀態存在 GameState.rng，因此「同一份存檔＋同一串指令＝同一個結果」，
 * 讀檔後不能靠重新讀取來刷骰子結果（狀態跟著存檔走）。
 */
import type { GameState } from '../state';

/** mulberry32 一步：回傳 [下一個狀態, 0–1 浮點數]。 */
export function mulberry32(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

export function rand(gs: GameState): number {
  const [next, value] = mulberry32(gs.rng);
  gs.rng = next;
  return value;
}

export function randInt(gs: GameState, min: number, max: number): number {
  return min + Math.floor(rand(gs) * (max - min + 1));
}

export function d(gs: GameState, sides: number): number {
  return randInt(gs, 1, sides);
}

export function pick<T>(gs: GameState, arr: readonly T[]): T {
  if (arr.length === 0) throw new Error('pick() 收到空陣列');
  return arr[Math.floor(rand(gs) * arr.length)]!;
}

export function weightedPick<T>(gs: GameState, arr: readonly T[], weight: (t: T) => number): T {
  const total = arr.reduce((s, x) => s + Math.max(0, weight(x)), 0);
  if (total <= 0) return pick(gs, arr);
  let r = rand(gs) * total;
  for (const x of arr) {
    r -= Math.max(0, weight(x));
    if (r < 0) return x;
  }
  return arr[arr.length - 1]!;
}

export interface DiceRoll { total: number; rolls: number[]; bonus: number }

export function parseDice(expr: string): { n: number; sides: number; bonus: number } {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(expr);
  if (!m) throw new Error(`骰子格式錯誤：${expr}`);
  return { n: Number(m[1]), sides: Number(m[2]), bonus: m[3] ? Number(m[3]) : 0 };
}

export function rollDice(gs: GameState, expr: string): DiceRoll {
  const { n, sides, bonus } = parseDice(expr);
  const rolls = Array.from({ length: n }, () => d(gs, sides));
  return { total: rolls.reduce((a, b) => a + b, 0) + bonus, rolls, bonus };
}

/** 與玩家行動無關的穩定雜湊亂數（天氣、每日 NPC 自由行程），不消耗 gs.rng。 */
export function hashRand(...keys: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  for (const k of keys) {
    const s = String(k);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return mulberry32(h)[1];
}
