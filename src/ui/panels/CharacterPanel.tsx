import type { GameSession } from '../session';
import { ABILITIES } from '../../engine/content/schema';
import { ABILITY_LABEL } from '../../engine/rules/checks';
import { abilityMod, signed } from '../../engine/core/util';
import { lodgingText, moodOf, statusList } from '../../engine/view';
import { xpForNext } from '../../engine/rules/skills';
import { playerAC } from '../../engine/combat/combat';

const NEEDS: [keyof import('../../engine/state').Needs, string][] = [['hunger', '飽足'], ['thirst', '口渴'], ['energy', '精力'], ['hygiene', '清潔'], ['bladder', '膀胱'], ['social', '社交'], ['fun', '娛樂'], ['comfort', '舒適']];
const CAT = { adventure: '冒險', life: '生活', knowledge: '知識', social: '社交' } as const;

export function CharacterPanel({ session }: { session: GameSession }) {
  const game = session.game!;
  const { db, gs } = game;
  const p = gs.player;
  const race = db.races.get(p.race)!;
  const mood = moodOf(game.ctx);
  const a = p.appearance;
  return (
    <div className="panel">
      <h2>{p.name}{p.surname ? `・${p.surname}` : ''}{p.nickname && <span className="muted">「{p.nickname}」</span>}</h2>
      <p className="muted">{p.age} 歲・{p.gender || '—'}・{race.name}{p.subrace ? `（${race.subraces.find((s) => s.id === p.subrace)?.name}）` : ''}・{db.classes.get(p.cls)!.name}・{db.backgrounds.get(p.background)!.name}</p>
      <div className="grid3" style={{ marginBottom: 10 }}>
        <div className="stat"><b>{p.hp}/{p.maxHp}</b><span>生命</span></div>
        <div className="stat"><b>{p.stamina}/{p.maxStamina}</b><span>體力</span></div>
        <div className="stat"><b>{p.mana}/{p.maxMana}</b><span>魔力</span></div>
        <div className="stat"><b>{playerAC(game.ctx)}</b><span>防禦 AC</span></div>
        <div className="stat"><b>{mood.label}</b><span>心情</span></div>
        <div className="stat"><b>{Math.round(p.stress)}</b><span>壓力</span></div>
      </div>
      <p className="meta">住處：{lodgingText(game.ctx)}</p>
      <h3>能力值</h3>
      <div className="grid3">{ABILITIES.map((k) => <div key={k} className="stat"><b>{p.abilities[k]}</b><span>{ABILITY_LABEL[k]} {signed(abilityMod(p.abilities[k]))}</span></div>)}</div>
      <h3>需求</h3>
      {NEEDS.map(([k, l]) => <div key={k} className="row" style={{ marginBottom: 6 }}><span style={{ width: '4em' }}>{l}</span><div className={`meter ${p.needs[k] < 25 ? 'neg' : ''}`} style={{ flex: 1 }}><i style={{ width: `${p.needs[k]}%` }} /></div><span className="muted" style={{ width: '3ch', textAlign: 'right' }}>{Math.round(p.needs[k])}</span></div>)}
      <h3>狀態</h3>
      {statusList(game.ctx).length === 0 ? <p className="muted">沒有特殊狀態。</p> : statusList(game.ctx).map((s) => <p key={s.id}><span className={`tag ${s.good ? 'good' : 'bad'}`}>{s.label}</span><span className="meta">{s.description}（剩 {s.left}）</span></p>)}
      <h3>個性</h3>
      {p.traits.map((t) => { const d = db.traits.get(t)!; return <p key={t}><b>{d.name}</b>　<span className="meta">{d.tendency}</span></p>; })}
      <h3>種族特性</h3>
      {race.perks.map((k) => <p key={k.id}><b>{k.name}</b>　<span className="meta">{k.description}</span></p>)}
      <h3>技能</h3>
      {(Object.keys(CAT) as (keyof typeof CAT)[]).map((cat) => {
        const list = [...db.skills.values()].filter((s) => s.category === cat);
        return <div key={cat} className="card"><b>{CAT[cat]}</b>
          {list.map((s) => { const st = p.skills[s.id]!; return (
            <div key={s.id} className="row" style={{ fontSize: '.88em', marginTop: 4 }}>
              <span style={{ width: '5em', color: st.rank ? 'var(--ink)' : 'var(--ink-3)' }}>{s.name}</span>
              <div className="meter" style={{ flex: 1 }}><i style={{ width: `${st.rank >= 10 ? 100 : (st.xp / xpForNext(st.rank)) * 100}%` }} /></div>
              <span style={{ width: '3ch', textAlign: 'right' }}>{st.rank}</span>
            </div>); })}
        </div>;
      })}
      <h3>外觀</h3>
      <p>身高 {a.height} 公分，{a.build}的體型。{a.skin && `${a.skin}的皮膚，`}{a.eyes && `${a.eyes}的眼睛，`}{a.hair && `${a.hair}的${a.hairStyle || '頭髮'}`}。{Object.entries(a.features).map(([k, v]) => `${race.features.find((f) => f.id === k)?.label ?? k}：${v}`).join('，')}{a.marks && `　${a.marks}`}</p>
      <h3>統計</h3>
      <p className="meta">度過 {gs.stats.daysLived} 天・檢定 {gs.stats.checks} 次（大成功 {gs.stats.crits}、大失敗 {gs.stats.fumbles}）・賺了 {gs.stats.moneyEarned} 銅、花了 {gs.stats.moneySpent} 銅</p>
    </div>
  );
}
