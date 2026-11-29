import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { GameSession } from '../session';
import { useSession } from '../session';
import { headerView } from '../../engine/view';
import { Stage } from '../components/Stage';
import { BeatPanel } from '../components/BeatPanel';
import { ActionPanel } from '../components/ActionPanel';
import { CardOverlay } from '../components/CardOverlay';
import { Portrait } from '../art/Portrait';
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
  { id: 'world', label: '場景', ico: '◎' }, { id: 'map', label: '地圖', ico: '⌖' }, { id: 'people', label: '人物', ico: '☺' },
  { id: 'bag', label: '背包', ico: '▣' }, { id: 'more', label: '更多', ico: '≡' },
];
const MORE: { id: Tab; label: string; ico: string }[] = [
  { id: 'character', label: '角色', ico: '♙' }, { id: 'quests', label: '任務', ico: '✦' }, { id: 'journal', label: '日記', ico: '✎' },
  { id: 'codex', label: '圖鑑', ico: '❖' }, { id: 'saves', label: '存檔', ico: '⤓' }, { id: 'settings', label: '設定', ico: '⚙' },
];
const WEATHER_ICO: Record<string, string> = { 晴朗: '☀', 多雲: '☁', 起霧: '≋', 毛毛雨: '☂', 下雨: '☂', 雷雨: '⚡', 下雪: '❄' };

export function GameScreen({ session, onQuit }: { session: GameSession; onQuit: () => void }) {
  useSession(session);
  const game = session.game!;
  const [tab, setTab] = useState<Tab>('world');
  const [toast, setToast] = useState('');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const h = headerView(game.ctx);
  const p = game.gs.player;
  const cards = game.gs.cards;
  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(''), 2200); };
  const low = (['hunger', 'thirst', 'energy', 'hygiene', 'bladder'] as const).filter((k) => p.needs[k] < 20);
  const NEED: Record<string, string> = { hunger: '餓了', thirst: '口渴', energy: '很累', hygiene: '髒兮兮', bladder: '急' };

  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      if (game.gs.cards.length) { session.act({ t: 'dismissCard' }); return; }
      if (tabRef.current !== 'world') { setTab(MORE.some((m) => m.id === tabRef.current) ? 'more' : 'world'); return; }
      const g = session.game;
      if (g?.gs.scene && g.gs.scene.kind !== 'event') { session.act({ t: 'leave' }); return; }
      void session.save('auto').then(onQuit);
    }).catch(() => null);
    return () => { void sub.then((x) => x?.remove()); };
  }, [session, onQuit, game]);

  const talk = (id: string) => { setTab('world'); session.act({ t: 'talk', npc: id }); };
  const reading = session.reading;

  return (
    <div className="app">
      <header className="topbar" onClick={() => setTab('character')} role="button" aria-label="角色狀態">
        <div className="topbar-row"><span className="place">{h.location}</span><span className="clock">{WEATHER_ICO[h.weather] ?? ''} {h.clock}・{h.part}</span></div>
        <div className="topbar-row sub"><span>{h.date.replace('復聲曆', '')}{h.festival ? `・${h.festival}` : ''}</span>
          <span className="vitals"><b>♥ {p.hp}/{p.maxHp}</b>{low.length > 0 && <em>{low.map((k) => NEED[k]).join('・')}</em>}</span></div>
        {game.gs.party.length > 0 && <div className="party">{game.gs.party.map((id) => <Portrait key={id} look={game.db.npcs.get(id)!.look} size={22} />)}<span>同伴 {game.gs.party.length}/3</span></div>}
      </header>

      {tab === 'world' && <>
        <Stage session={session} onTalk={talk} />
        <BeatPanel session={session} />
        {!reading && <ActionPanel session={session} onOpen={setTab} />}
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
      {cards.length > 0 && <CardOverlay card={cards[0]!} remaining={cards.length} onDone={() => session.act({ t: 'dismissCard' })} />}
      {(toast || session.lastSaveError) && <div className="toast" role="status">{toast || `存檔失敗：${session.lastSaveError}`}</div>}
    </div>
  );
}
