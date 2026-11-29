/** 地點之間的移動與路徑。地點圖由 exits 組成；跨多個地點的旅行用 Dijkstra 找最短時間路線。 */
import type { ContentDB } from '../content/schema';
import type { Ctx } from '../core/context';
import { evalCond } from '../rules/conditions';
import { inHourRange } from '../core/util';
import { hourFloat } from './time';

export function exitBlocker(ctx: Ctx, from: string, to: string): string | null {
  const loc = ctx.db.locations.get(from);
  const exit = loc?.exits.find((e) => e.to === to);
  if (!exit) return '從這裡過不去。';
  if (exit.require && !evalCond(ctx, exit.require)) return exit.lockedText ?? '路被擋住了。';
  const dest = ctx.db.locations.get(to)!;
  if (dest.openHours && !inHourRange(hourFloat(ctx.gs.time), dest.openHours[0], dest.openHours[1])) {
    return `${dest.name}現在沒開（${dest.openHours[0]}:00–${dest.openHours[1]}:00）。`;
  }
  return null;
}

export function findPath(db: ContentDB, from: string, to: string): { path: string[]; minutes: number } | null {
  if (from === to) return { path: [], minutes: 0 };
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const todo = new Set<string>([from]);
  while (todo.size) {
    let cur = '';
    let best = Infinity;
    for (const k of todo) if ((dist.get(k) ?? Infinity) < best) { best = dist.get(k)!; cur = k; }
    todo.delete(cur);
    if (cur === to) break;
    for (const e of db.locations.get(cur)?.exits ?? []) {
      const nd = best + e.minutes;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, cur); todo.add(e.to); }
    }
  }
  if (!dist.has(to)) return null;
  const path: string[] = [];
  for (let k = to; k !== from; k = prev.get(k)!) path.unshift(k);
  return { path, minutes: dist.get(to)! };
}
