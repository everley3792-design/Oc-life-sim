/**
 * 存檔遷移：每次 SAVE_SCHEMA_VERSION 加一，就在這裡加一個 from→from+1 的函式。
 * 遷移只能「補欄位、改格式」，不能丟掉玩家的進度。
 */
import { SAVE_SCHEMA_VERSION } from '../state';

type Raw = Record<string, unknown>;
export const MIGRATIONS: Record<number, (s: Raw) => Raw> = {
  // 範例：1: (s) => ({ ...s, newField: defaultValue, schema: 2 }),
};

export function migrate(raw: Raw): Raw {
  let s = raw;
  let v = Number(s.schema ?? 0);
  if (v > SAVE_SCHEMA_VERSION) throw new Error(`這份存檔來自較新的版本（結構 v${v}），請先更新遊戲。`);
  while (v < SAVE_SCHEMA_VERSION) {
    const fn = MIGRATIONS[v];
    if (!fn) throw new Error(`缺少存檔遷移 v${v} → v${v + 1}`);
    s = fn(s);
    v = Number(s.schema);
  }
  return s;
}
