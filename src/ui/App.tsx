import { useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { bundledContent } from '../engine/content/bundle';
import { SaveManager } from '../engine/save/save';
import { loadPrefs, openStorage, savePrefs, type Prefs } from '../platform/storage';
import { GameSession, useSession } from './session';
import { TitleScreen } from './screens/TitleScreen';
import { CreateScreen } from './screens/CreateScreen';
import { GameScreen } from './screens/GameScreen';
import { PrefsContext } from './prefs';

type Route = 'title' | 'create' | 'game';

export function App() {
  const db = useMemo(() => bundledContent(), []);
  const [session, setSession] = useState<GameSession | null>(null);
  const [storageKind, setStorageKind] = useState('');
  const [route, setRoute] = useState<Route>('title');
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Prefs) => { setPrefsState(p); savePrefs(p); };

  useEffect(() => {
    void openStorage().then(({ storage, kind }) => { setSession(new GameSession(db, new SaveManager(storage, db))); setStorageKind(kind); });
  }, [db]);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', prefs.theme);
    root.style.setProperty('--scale', String(prefs.fontScale));
    root.style.setProperty('--leading', String(prefs.lineHeight));
    root.classList.toggle('reduce-motion', prefs.reveal === 'instant');
    if (session) session.autosave = prefs.autosave;
  }, [prefs, session]);

  // App 進入背景時立刻自動存檔（Android 可能隨時回收行程）。
  useEffect(() => {
    if (!session) return;
    const onHide = () => { if (document.visibilityState === 'hidden' && session.game && prefs.autosave) void session.save('auto'); };
    document.addEventListener('visibilitychange', onHide);
    const sub = CapApp.addListener('pause', () => { if (session.game && prefs.autosave) void session.save('auto'); }).catch(() => null);
    return () => { document.removeEventListener('visibilitychange', onHide); void sub.then((h) => h?.remove()); };
  }, [session, prefs.autosave]);

  useSession(session ?? DUMMY);
  if (!session) return <div className="title-screen"><p className="tagline">載入中……</p></div>;
  return (
    <PrefsContext.Provider value={{ prefs, setPrefs }}>
      {route === 'title' && <TitleScreen session={session} storageKind={storageKind} onNew={() => setRoute('create')} onLoaded={() => setRoute('game')} />}
      {route === 'create' && <CreateScreen session={session} onCancel={() => setRoute('title')} onDone={() => setRoute('game')} />}
      {route === 'game' && session.game && <GameScreen session={session} onQuit={() => { session.close(); setRoute('title'); }} />}
    </PrefsContext.Provider>
  );
}

const DUMMY = { subscribe: () => () => undefined, getVersion: () => 0 } as unknown as GameSession;
