/** 美術共用：色盤、顏色運算、確定性雜湊。 */
import type { Look } from '../../engine/content/schema';
import type { PlayerState } from '../../engine/state';

export const SKIN: Record<string, string> = { 白皙: '#f3dcc8', 淺膚: '#ecc9a6', 小麥: '#d3a37a', 橄欖: '#c8a574', 古銅: '#b07d55', 深褐: '#7c5238' };
export const HAIR: Record<string, string> = { 黑: '#1f1a17', 深棕: '#4a3022', 栗: '#7a4a2c', 金: '#d9b45a', 赤: '#a8442a', 銀白: '#dcdcdf', 藍灰: '#5a6c85', 粉: '#d98fb0' };
export const EYES: Record<string, string> = { 棕: '#5a3d28', 灰: '#7d8590', 藍: '#4a78b0', 綠: '#4f8a5a', 琥珀: '#c18a2a', 紫: '#7b5aa8' };
export const STYLES: Record<string, Look['hairStyle']> = { 短髮: 'short', 長髮: 'long', 馬尾: 'ponytail', 盤髮: 'bun', 辮子: 'braid', 凌亂: 'messy', 光頭: 'bald' };
export const CLASS_OUTFIT: Record<string, [string, string]> = {
  'class.warrior': ['#5b6470', '#c9ced6'], 'class.ranger': ['#4f6b45', '#c8b27a'], 'class.inscriber': ['#2f4a7a', '#d9c27a'], 'class.bard': ['#8a3b55', '#e8d29a'],
};

export function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a: string, b: string, t: number): string {
  const x = hex(a), y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
export const shade = (c: string, t: number) => mix(c, t < 0 ? '#000000' : '#ffffff', Math.abs(t));

/** 穩定的偽隨機：同一個鍵永遠得到同一個值，畫面不會每次重繪就變。 */
export function rnd(seed: string | number, i = 0): number {
  let h = 2166136261 ^ i;
  const s = String(seed);
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function playerLook(p: PlayerState): Look {
  const race = p.race;
  const [outfit, accent] = CLASS_OUTFIT[p.cls] ?? ['#555', '#ccc'];
  const sub = p.subrace?.split('.').pop();
  const ears: Look['ears'] = race === 'race.elf' ? 'pointed' : race === 'race.fenn' ? ((sub === 'wolf' ? 'wolf' : sub === 'fox' ? 'fox' : sub === 'hare' ? 'hare' : 'cat') as Look['ears']) : 'round';
  const beardOpt = p.appearance.features['beard'];
  return {
    skin: SKIN[p.appearance.skin] ?? '#d3a37a', hair: HAIR[p.appearance.hair] ?? '#4a3022', hairStyle: STYLES[p.appearance.hairStyle] ?? 'short',
    eyes: EYES[p.appearance.eyes] ?? '#5a3d28', ears, beard: race === 'race.dwarf' ? (beardOpt?.includes('長') ? 'long' : beardOpt?.includes('無') ? 'none' : 'short') : 'none',
    outfit, accent, extra: 'none', tall: race === 'race.dwarf' ? 0.82 : 1,
  };
}
