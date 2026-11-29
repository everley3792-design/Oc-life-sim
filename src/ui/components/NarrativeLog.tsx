import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameSession } from '../session';
import { usePrefs } from '../prefs';

/**
 * 敘事流：新內容出現時自動捲到底；玩家往上捲動閱讀時，不打斷閱讀位置，改顯示「有新內容」按鈕。
 */
export function NarrativeLog({ session }: { session: GameSession }) {
  const log = session.game!.gs.log;
  const { prefs } = usePrefs();
  const ref = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);
  const [unread, setUnread] = useState(false);
  const lastId = log.at(-1)?.id ?? 0;
  const seenRef = useRef(lastId);
  const shown = log.slice(-160);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (pinned) { el.scrollTop = el.scrollHeight; setUnread(false); }
    else if (lastId !== seenRef.current) setUnread(true);
    seenRef.current = lastId;
  }, [lastId, pinned]);

  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, []);

  const onScroll = () => {
    const el = ref.current!;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setPinned(atBottom);
    if (atBottom) setUnread(false);
  };
  const freshFrom = useRef(lastId);
  useEffect(() => { const t = setTimeout(() => { freshFrom.current = lastId; }, 400); return () => clearTimeout(t); }, [lastId]);

  return (
    <div className="scroll" ref={ref} onScroll={onScroll} aria-live="polite">
      <div className="story">
        {shown.map((e) => (
          <p key={e.id} className={`entry ${e.kind} ${prefs.reveal === 'fade' && e.id > freshFrom.current ? 'fade' : ''}`}>
            {e.kind === 'dialogue' && e.speaker && <span className="who">{e.speaker}</span>}
            {e.text}
          </p>
        ))}
        {unread && <button className="new-below" onClick={() => { const el = ref.current!; el.scrollTop = el.scrollHeight; setPinned(true); }}>↓ 有新的內容</button>}
      </div>
    </div>
  );
}
