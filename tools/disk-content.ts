/** 從磁碟讀取 content/ 目錄（Node 端：驗證工具與測試共用）。 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildContent } from '../src/engine/content/loader';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.json') ? [p] : [];
  });
}

export function loadContentFromDisk(root = 'content') {
  const files: Record<string, unknown> = {};
  for (const p of walk(root)) files[relative('.', p).replace(/\\/g, '/')] = JSON.parse(readFileSync(p, 'utf8'));
  return buildContent(files);
}

