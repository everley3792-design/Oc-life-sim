/** 打包在 App 內的內容（Vite 在建置時把 content/ 底下所有 JSON 收進來）。 */
import { buildContent } from './loader';
import type { ContentDB } from './schema';

const files = import.meta.glob('../../../content/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

let cached: ContentDB | null = null;
export function bundledContent(): ContentDB {
  if (!cached) cached = buildContent(Object.fromEntries(Object.entries(files).map(([k, v]) => [k.replace(/^(\.\.\/)+/, ''), v])));
  return cached;
}
