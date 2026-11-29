import { useEffect, useRef, useState } from 'react';
import type { GameSession } from '../session';
import type { SaveSummary, SlotId } from '../../engine/save/save';

const SLOT_LABEL: Record<SlotId, string> = { auto: '自動存檔', slot1: '存檔一', slot2: '存檔二', slot3: '存檔三' };
export { SLOT_LABEL };

export function TitleScreen({ session, storageKind, onNew, onLoaded }: { session: GameSession; storageKind: string; onNew: () => void; onLoaded: () => void }) {
  const [slots, setSlots] = useState<{ slot: SlotId; summary: SaveSummary | null; error?: string }[]>([]);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { void session.saves.list().then(setSlots); }, [session]);
  const latest = slots.filter((s) => s.summary).sort((a, b) => b.summary!.savedAt - a.summary!.savedAt)[0];

  async function load(slot: SlotId) {
    try {
      const { state, fromBackup } = await session.saves.load(slot);
      session.start(state, false);
      if (fromBackup) setErr('主存檔損壞，已從備份讀取。');
      onLoaded();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }
  async function importFile(f: File) {
    try {
      const state = await session.saves.importTo('slot3', await f.text());
      session.start(state, false);
      onLoaded();
    } catch (e) { setErr(`匯入失敗：${e instanceof Error ? e.message : String(e)}`); }
  }

  return (
    <main className="title-screen">
      <h1 className="logo">ELYSIUM</h1>
      <p className="tagline">鈴聲迴盪的蘆風谷。<br />沒有既定的路，只有你的一生。</p>
      {latest && <button className="btn primary block" onClick={() => void load(latest.slot)}>繼續：{latest.summary!.name}・{latest.summary!.location}</button>}
      <button className={`btn block ${latest ? '' : 'primary'}`} onClick={onNew}>開始新的人生</button>
      {slots.some((s) => s.summary) && <h3 className="muted" style={{ fontSize: '.8em', margin: '16px 0 0' }}>讀取存檔</h3>}
      {slots.filter((s) => s.summary || s.error).map((s) => (
        <button key={s.slot} className="option" onClick={() => void load(s.slot)}>
          {SLOT_LABEL[s.slot]}{s.summary ? `：${s.summary.name}（${s.summary.race}${s.summary.cls}）` : ''}
          <small>{s.error ?? `${s.summary!.location}・${s.summary!.date}・存於 ${new Date(s.summary!.savedAt).toLocaleString('zh-TW')}`}</small>
        </button>
      ))}
      <button className="btn block" onClick={() => fileRef.current?.click()}>匯入存檔（JSON）</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
      {err && <p className="err">{err}</p>}
      {storageKind === 'memory' && <p className="err">此裝置無法使用本機儲存：存檔只會保留到關閉 App 為止。請用「匯出存檔」備份。</p>}
      <p className="muted" style={{ textAlign: 'center', fontSize: '.75em', marginTop: 24 }}>完全離線運作・內容版本 {session.db.version}</p>
    </main>
  );
}
