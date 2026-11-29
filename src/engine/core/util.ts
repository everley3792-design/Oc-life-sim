export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const round1 = (v: number) => Math.round(v * 10) / 10;
export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}
export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}
/** 32 位元 FNV-1a，用於存檔完整性檢查。 */
export function fnv1a(text: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
export function inHourRange(hour: number, from: number, to: number): boolean {
  if (from === to) return true;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}
