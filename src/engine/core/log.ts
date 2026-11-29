import type { Ctx } from './context';
import { JOURNAL_LIMIT, LOG_LIMIT, type CheckLog, type JournalEntry, type LogKind } from '../state';

export function log(ctx: Ctx, kind: LogKind, text: string, speaker?: string): void {
  const { gs } = ctx;
  if (!text) return;
  gs.logSeq += 1;
  gs.log.push({ id: gs.logSeq, time: gs.time, kind, text, ...(speaker ? { speaker } : {}) });
  if (gs.log.length > LOG_LIMIT) gs.log.splice(0, gs.log.length - LOG_LIMIT);
}

export function journal(ctx: Ctx, kind: JournalEntry['kind'], text: string): void {
  const { gs } = ctx;
  gs.journal.push({ time: gs.time, kind, text });
  if (gs.journal.length > JOURNAL_LIMIT) gs.journal.splice(0, gs.journal.length - JOURNAL_LIMIT);
}

export function logCheck(ctx: Ctx, c: CheckLog): void {
  const { gs } = ctx;
  gs.logSeq += 1;
  gs.log.push({ id: gs.logSeq, time: gs.time, kind: 'check', text: c.line, check: c });
  if (gs.log.length > LOG_LIMIT) gs.log.splice(0, gs.log.length - LOG_LIMIT);
}
