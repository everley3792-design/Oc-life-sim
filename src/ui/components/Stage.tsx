import type { GameSession, Beat } from '../session';
import { SceneArt } from '../art/SceneArt';
import { Portrait, type Mood } from '../art/Portrait';
import { playerLook } from '../art/palette';
import { hourFloat } from '../../engine/world/time';
import { dateOf } from '../../engine/world/time';
import { npcPresent } from '../../engine/rules/conditions';

export function speakerId(session: GameSession, beat: Beat | undefined): string | null {
  if (!beat || beat.kind !== 'dialogue' || !beat.speaker) return null;
  for (const n of session.db.npcs.values()) if (beat.speaker === n.name || beat.speaker === n.unknownName || beat.speaker === n.fullName) return n.id;
  return null;
}

export function moodOfNpc(session: GameSession, id: string): Mood {
  const st = session.game!.gs.npcs[id]!;
  if (st.rel.hostility > 40) return 'angry';
  if (st.mood > 28) return 'happy';
  if (st.mood < -28) return 'sad';
  return 'neutral';
}

export function Stage({ session, onTalk }: { session: GameSession; onTalk: (id: string) => void }) {
  const game = session.game!;
  const { gs, db } = game;
  const ctx = game.ctx;
  const beat = session.beats[session.beatIdx];
  const scene = gs.scene;
  const spotlight = scene?.kind === 'dialogue' ? scene.npc : speakerId(session, beat);
  const here = [...db.npcs.keys()].filter((id) => npcPresent(ctx, id));
  const others = here.filter((id) => id !== spotlight);
  const d = dateOf(gs.time, db.calendar);
  const hush = !!gs.flags['hush_beast_present'] || (gs.player.location === 'loc.old_watchtower' && !gs.flags['hush_beast_defeated'] && !gs.flags['ward_bell_restored']);
  const spot = spotlight && db.npcs.get(spotlight);
  return (
    <div className="stage" aria-label="場景">
      <SceneArt loc={gs.player.location} hour={hourFloat(gs.time)} weather={gs.weather.kind} season={d.season} hush={hush} restored={!!gs.flags['ward_bell_restored']} />
      <div className="stage-shade" />
      <div className="stage-row">
        {others.slice(0, 5).map((id) => {
          const def = db.npcs.get(id)!;
          const st = gs.npcs[id]!;
          const party = gs.party.includes(id);
          return (
            <button key={id} className={`stage-npc ${st.available ? '' : 'busy'}`} disabled={!st.available || !!scene || !!gs.combat} onClick={() => onTalk(id)} aria-label={`與${gs.player.known.includes(id) ? def.name : def.unknownName}交談`}>
              <Portrait look={def.look} mood={moodOfNpc(session, id)} size={52} ring={party ? 'var(--accent)' : undefined} />
              <span>{gs.player.known.includes(id) ? def.name : '？'}{party ? '・同行' : ''}</span>
            </button>
          );
        })}
      </div>
      {spot && (
        <div className="stage-spot">
          <Portrait look={spot.look} mood={moodOfNpc(session, spot.id)} size={118} />
          <span className="nameplate">{gs.player.known.includes(spot.id) ? spot.name : spot.unknownName}</span>
        </div>
      )}
      <div className="stage-player"><Portrait look={playerLook(gs.player)} size={40} /></div>
    </div>
  );
}
