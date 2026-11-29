import type { ContentDB } from '../content/schema';
import type { GameState } from '../state';

/** 引擎函式的共同參數：狀態（可變）＋內容（唯讀）。 */
export interface Ctx {
  gs: GameState;
  db: ContentDB;
}
