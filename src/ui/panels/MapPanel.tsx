import type { GameSession } from '../session';
import { findPath } from '../../engine/world/travel';
import { durationText } from '../../engine/world/time';

export function MapPanel({ session, onTravel }: { session: GameSession; onTravel: () => void }) {
  const game = session.game!;
  const { db, gs } = game;
  const here = gs.player.location;
  const pub = [...db.locations.values()].filter((l) => l.exits.length > 0);
  const known = pub.filter((l) => (gs.discoveries.location[l.id] ?? 0) > 0);
  const rumoured = pub.filter((l) => !known.includes(l));
  const region = db.regions.get(db.locations.get(here)!.region);
  const go = (to: string) => { const r = session.act({ t: 'travel', to }); if (r.ok) onTravel(); };
  return (
    <div className="panel">
      <h2>{region?.name ?? '地圖'}</h2>
      <p className="muted">{region?.continent}・{region?.description}</p>
      <h3>已去過的地方</h3>
      {known.map((l) => {
        const route = findPath(db, here, l.id);
        const npcs = Object.entries(gs.npcs).filter(([id, s]) => s.location === l.id && gs.player.known.includes(id)).map(([id]) => db.npcs.get(id)!.name);
        return (
          <div key={l.id} className="card">
            <div className="row"><b>{l.name}{l.id === here ? '（你在這裡）' : ''}</b>
              {l.id !== here && route && <button className="btn" onClick={() => go(l.id)}>前往<span className="muted">・{durationText(route.minutes)}</span></button>}</div>
            <p className="meta">{l.kind === 'wild' ? `野外・危險度 ${'●'.repeat(l.danger)}${'○'.repeat(Math.max(0, 3 - l.danger))}` : l.openHours ? `營業 ${l.openHours[0]}:00–${l.openHours[1]}:00` : '全天開放'}{npcs.length ? `・目前在這裡：${npcs.join('、')}` : ''}</p>
          </div>
        );
      })}
      {rumoured.length > 0 && <><h3>聽說過的地方</h3>
        {rumoured.map((l) => { const route = findPath(db, here, l.id); return (
          <div key={l.id} className="card row"><span>{l.name}<span className="meta">　尚未造訪</span></span>{route && <button className="btn" onClick={() => go(l.id)}>前往<span className="muted">・{durationText(route.minutes)}</span></button>}</div>
        ); })}</>}
      <p className="muted" style={{ fontSize: '.8em' }}>蘆風谷以外的地區（王都、霜冠高地、東方群島……）會在之後的版本開放。</p>
    </div>
  );
}
