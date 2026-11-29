import { useEffect, useRef, useState } from 'react';
import type { GameSession } from '../session';
import { SLOTS, type SaveSummary, type SlotId } from '../../engine/save/save';
import { SLOT_LABEL } from '../screens/TitleScreen';
import { downloadText } from '../../platform/storage';

export function SavePanel({ session, flash }: { session: GameSession; flash: (t: string) => void }) {
  const [slots, setSlots] = useState<{ slot: SlotId; summary: SaveSummary | null; error?: string }[]>([]);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<SlotId>('slot1');
  const refresh = () => void session.saves.list().then(setSlots);
  useEffect(refresh, [session]);
  const busy = !!session.game?.gs.combat || session.game?.gs.scene?.kind === 'event';

  const save = async (slot: SlotId) => { if (await session.save(slot)) flash(`已存到「${SLOT_LABEL[slot]}」`); refresh(); };
  const load = async (slot: SlotId) => {
    if (!confirm(`讀取「${SLOT_LABEL[slot]}」？目前未存檔的進度會遺失。`)) return;
    try { const { state, fromBackup } = await session.saves.load(slot); session.start(state, false); flash(fromBackup ? '主檔損壞，已從備份讀取' : '讀取完成'); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const exp = async (slot: SlotId) => {
    const t = await session.saves.exportSlot(slot);
    if (t) downloadText(`elysium-${slot}-${new Date().toISOString().slice(0, 10)}.json`, t);
  };
  const del = async (slot: SlotId) => { if (confirm(`刪除「${SLOT_LABEL[slot]}」與它的備份？此動作無法復原。`)) { await session.saves.remove(slot); refresh(); } };

  return (
    <div className="panel">
      <h2>存檔</h2>
      {busy && <p className="err">事件或戰鬥進行中，暫時不能手動存檔。</p>}
      {SLOTS.map((slot) => {
        const s = slots.find((x) => x.slot === slot);
        return (
          <div key={slot} className="card">
            <div className="row"><b>{SLOT_LABEL[slot]}</b>{s?.summary && <span className="meta">{new Date(s.summary.savedAt).toLocaleString('zh-TW')}</span>}</div>
            <p className="meta">{s?.error ?? (s?.summary ? `${s.summary.name}・${s.summary.location}・${s.summary.date}` : '空的')}</p>
            <div className="chips">
              {slot !== 'auto' && <button className="chip" disabled={busy} onClick={() => void save(slot)}>存到這裡</button>}
              {s?.summary && <button className="chip" onClick={() => void load(slot)}>讀取</button>}
              {s?.summary && <button className="chip" onClick={() => void exp(slot)}>匯出 JSON</button>}
              {s?.summary && <button className="chip" onClick={() => void del(slot)}>刪除</button>}
            </div>
          </div>
        );
      })}
      <h3>匯入</h3>
      <div className="row"><select value={target} onChange={(e) => setTarget(e.target.value as SlotId)} className="btn">{SLOTS.filter((x) => x !== 'auto').map((x) => <option key={x} value={x}>匯入到{SLOT_LABEL[x]}</option>)}</select>
        <button className="btn" onClick={() => fileRef.current?.click()}>選擇檔案</button></div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        try { await session.saves.importTo(target, await f.text()); flash('匯入成功'); refresh(); } catch (x) { setErr(`匯入失敗：${x instanceof Error ? x.message : String(x)}`); }
      }} />
      {err && <p className="err">{err}</p>}
      <p className="muted" style={{ fontSize: '.8em' }}>每個欄位都保留一份上一次的備份；主檔損壞時會自動改讀備份。匯入的檔案會先完整驗證，壞檔不會覆蓋任何存檔。</p>
    </div>
  );
}
