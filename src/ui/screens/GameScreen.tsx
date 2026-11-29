import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { GameSession } from '../session';
import { useSession } from '../session';
import { headerView } from '../../engine/view';
import { NarrativeLog } from '../components/NarrativeLog';
import { ActionPanel } from '../components/ActionPanel';
import { MapPanel } from '../panels/MapPanel';
import { PeoplePanel } from '../panels/PeoplePanel';
import { InventoryPanel } from '../panels/InventoryPanel';
import { CharacterPanel } from '../panels/CharacterPanel';
import { QuestPanel } from '../panels/QuestPanel';
import { JournalPanel } from '../panels/JournalPanel';
import { CodexPanel } from '../panels/CodexPanel';
import { SavePanel } from '../panels/SavePanel';
import { SettingsPanel } from '../panels/SettingsPanel';

export type Tab = 'world' | 'map' | 'people' | 'bag' | 'more' | 'character' | 'quests' | 'journal' | 'codex' | 'saves' | 'settings';
const NAV: { id: Tab; label: string; ico: string }[] = [
  { id: 'world', label: '世界', ico: '◎' }, { id: 'map', label: '地圖', ico: '⌖' }, { id: 'people', label: '人物', ico: '☺' },
  { id: 'bag', label: '背包', ico: '▣' }, { id: 'more', label: '更多', ico: '≡' },
];
const MORE: { id: Tab; label: string; ico: string }[] = [
  { id: 'character', label: '角色', ico: '♙' }, { id: 'quests', label: '任務', ico: '✦' }, { id: 'journal', label: '日記', ico: '✎' },
  { id: 'codex', label: '圖鑑', ico: '❖' }, { id: 'saves', label: '存檔', ico: '⤓' }, { id: 'settings', label: '設定', ico: '⚙' },
];
const NEED_LABEL: [keyof import('../../engine/state').Needs, string][] = [['hunger', '飽足'], ['thirst', '口渴'], ['energy', '精力'], ['hygiene', '清潔']];

export function GameScreen({ session, onQuit }: { session: GameSession; onQuit: () => void }) {
  useSession(session);
  const game = session.game!;
  const [tab, setTab] = useState<Tab>('world');
  const [toast, setToast] = useState('');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const h = headerView(game.ctx);
  const p = game.gs.player;

  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(''), 2200); };

  // Android 返回鍵：先關面板，再離開場景，最後才回標題（先自動存檔）。
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      if (tabRef.current !== 'world') { setTab(MORE.some((m) => m.id === tabRef.current) ? 'more' : 'world'); return; }
      const g = session.game;
      if (g?.gs.scene && g.gs.scene.kind !== 'event') { session.act({ t: 'leave' }); return; }
      void session.save('auto').then(onQuit);
    }).catch(() => null);
    return () => { void sub.then((x) => x?.remove()); };
  }, [session, onQuit]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row"><span className="place">{h.location}</span><span className="clock">{h.clock}・{h.part}</span></div>
        <div className="sub">{h.date}・{h.season}・{h.weather} {h.temperature}°C・{h.moon}{h.festival ? `・🎐${h.festival}` : ''}</div>
        <div className="needs" aria-label="需求">
          {NEED_LABEL.map(([k, label]) => {
            const v = Math.round(p.needs[k]);
            return <div key={k} className={`need ${v < 25 ? 'low' : ''}`}>{label} {v}<div className="bar"><i style={{ width: `${v}%` }} /></div></div>;
          })}
        </div>
      </header>

      {tab === 'world' && <>
        <NarrativeLog session={session} />
        <ActionPanel session={session} onOpen={setTab} />
        <FreeInput session={session} />
      </>}
      {tab !== 'world' && (
        <div className="scroll">
          {tab === 'map' && <MapPanel session={session} onTravel={() => setTab('world')} />}
          {tab === 'people' && <PeoplePanel session={session} onTalk={() => setTab('world')} />}
          {tab === 'bag' && <InventoryPanel session={session} />}
          {tab === 'more' && (
            <div className="panel"><h2>更多</h2><div className="more-grid">
              {MORE.map((m) => <button key={m.id} onClick={() => setTab(m.id)}><span className="ico" aria-hidden>{m.ico}</span>{m.label}</button>)}
            </div>
            <h3>離開</h3>
            <button className="btn block" onClick={() => void session.save('auto').then(onQuit)}>存檔並回到標題畫面</button></div>
          )}
          {tab === 'character' && <CharacterPanel session={session} />}
          {tab === 'quests' && <QuestPanel session={session} />}
          {tab === 'journal' && <JournalPanel session={session} />}
          {tab === 'codex' && <CodexPanel session={session} />}
          {tab === 'saves' && <SavePanel session={session} flash={flash} />}
          {tab === 'settings' && <SettingsPanel session={session} />}
        </div>
      )}
      <nav className="nav" aria-label="主要導覽">
        {NAV.map((n) => {
          const current = tab === n.id || (n.id === 'more' && MORE.some((m) => m.id === tab));
          return <button key={n.id} aria-current={current ? 'page' : undefined} onClick={() => setTab(n.id)}><span className="ico" aria-hidden>{n.ico}</span>{n.label}</button>;
        })}
      </nav>
      {(toast || session.lastSaveError) && <div className="toast" role="status">{toast || `存檔失敗：${session.lastSaveError}`}</div>}
    </div>
  );
}

function FreeInput({ session }: { session: GameSession }) {
  const [text, setText] = useState('');
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    session.act({ t: 'free', text: t });
    setText('');
  };
  return (
    <form className="inputbar" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="想做什麼？例如：問老闆最近有什麼怪事" enterKeyHint="send" aria-label="自由行動" maxLength={80} />
      <button type="submit">行動</button>
    </form>
  );
}
