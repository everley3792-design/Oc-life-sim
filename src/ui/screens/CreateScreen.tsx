import { useMemo, useState } from 'react';
import type { GameSession } from '../session';
import { ABILITIES, type AbilityId } from '../../engine/content/schema';
import { ABILITY_LABEL } from '../../engine/rules/checks';
import { ABILITY_MAX, ABILITY_MIN, POINT_BUDGET, newGame, pointCost, pointsSpent, validateCreation, type CreationInput } from '../../engine/rules/character';
import { abilityMod, signed } from '../../engine/core/util';
import { EYES, HAIR, SKIN, STYLES, playerLook } from '../art/palette';
import { Portrait } from '../art/Portrait';
import type { PlayerState } from '../../engine/state';

const STEPS = ['身分', '種族', '職業', '背景', '能力', '個性', '外觀', '確認'] as const;
const BUILDS = ['纖細', '勻稱', '結實', '壯碩', '豐腴', '嬌小'];
const PRONOUNS = ['她', '他', '祂', 'TA'] as const;

export function CreateScreen({ session, onCancel, onDone }: { session: GameSession; onCancel: () => void; onDone: () => void }) {
  const db = session.db;
  const [step, setStep] = useState(0);
  const [c, setC] = useState<CreationInput>({
    name: '', surname: '', nickname: '', age: 22, birthday: { month: 3, day: 1 }, gender: '', pronoun: 'TA',
    race: 'race.human', subrace: null, cls: 'class.warrior', background: 'bg.farmhand', traits: [],
    appearance: { height: 170, build: '勻稱', skin: '小麥', eyes: '棕', hair: '深棕', hairStyle: '短髮', features: {}, marks: '' },
    baseAbilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, perspective: 'second', adult: false,
  });
  const set = (p: Partial<CreationInput>) => setC((x) => ({ ...x, ...p }));
  const race = db.races.get(c.race)!;
  const errors = useMemo(() => validateCreation(db, c), [db, c]);
  const spent = pointsSpent(c.baseAbilities);

  const stepError = (): string | null => {
    if (step === 0 && !c.name.trim()) return '請輸入名字。';
    if (step === 0 && (c.age < race.adultAge || c.age > race.ageRange[1])) return `${race.name}的年齡需介於 ${race.adultAge}–${race.ageRange[1]} 歲。`;
    if (step === 1 && race.subraces.length > 0 && !c.subrace) return '請選擇亞種。';
    if (step === 4 && spent > POINT_BUDGET) return '能力點數超過預算。';
    if (step === 5 && c.traits.length < 1) return '至少選一項個性。';
    return null;
  };

  function begin() {
    if (errors.length) return;
    const state = newGame(db, c, (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
    session.start(state, true);
    onDone();
  }

  const opt = (active: boolean, onClick: () => void, title: string, sub?: string, key?: string) => (
    <button key={key ?? title} className="option" aria-pressed={active} onClick={onClick}>{title}{sub && <small>{sub}</small>}</button>
  );

  return (
    <div className="app">
      <header className="wizard-head">
        <div className="row"><b>建立角色・{STEPS[step]}</b><span className="muted">{step + 1} / {STEPS.length}</span></div>
        <div className="progress"><i style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
      </header>
      <div className="scroll panel">
        {step === 0 && <>
          <label className="field"><span>名字</span><input value={c.name} maxLength={16} onChange={(e) => set({ name: e.target.value })} placeholder="例如：艾琳" /></label>
          <label className="field"><span>姓氏（可留空）</span><input value={c.surname} maxLength={16} onChange={(e) => set({ surname: e.target.value })} /></label>
          <label className="field"><span>暱稱（可留空）</span><input value={c.nickname} maxLength={16} onChange={(e) => set({ nickname: e.target.value })} /></label>
          <div className="grid2">
            <label className="field"><span>年齡（{race.adultAge}–{race.ageRange[1]}）</span><input type="number" inputMode="numeric" value={c.age} onChange={(e) => set({ age: Number(e.target.value) })} /></label>
            <label className="field"><span>性別認同（自由填寫）</span><input value={c.gender} maxLength={12} onChange={(e) => set({ gender: e.target.value })} placeholder="例如：女性、非二元" /></label>
          </div>
          <div className="grid2">
            <label className="field"><span>生日・月</span><select value={c.birthday.month} onChange={(e) => set({ birthday: { ...c.birthday, month: Number(e.target.value) } })}>{db.calendar.months.map((m, i) => <option key={m.name} value={i + 1}>{m.name}</option>)}</select></label>
            <label className="field"><span>生日・日</span><select value={c.birthday.day} onChange={(e) => set({ birthday: { ...c.birthday, day: Number(e.target.value) } })}>{Array.from({ length: db.calendar.daysPerMonth }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
          </div>
          <div className="field"><span>敘事中用來稱呼你的代名詞</span><div className="chips">{PRONOUNS.map((p) => <button key={p} className={`chip ${c.pronoun === p ? 'primary' : ''}`} onClick={() => set({ pronoun: p })}>{p}</button>)}</div></div>
        </>}
        {step === 1 && <>
          {[...db.races.values()].filter((r) => r.playable).map((r) => opt(c.race === r.id, () => set({ race: r.id, subrace: null, age: Math.max(r.adultAge, Math.min(c.age, r.ageRange[1])), appearance: { ...c.appearance, features: {} } }), r.name, `${r.summary}\n壽命 ${r.lifespan}｜${Object.entries(r.abilityBonus).map(([k, v]) => `${ABILITY_LABEL[k as AbilityId]}${signed(v)}`).join('、')}`, r.id))}
          <div className="card"><p>{race.lore}</p>{race.perks.map((p) => <p key={p.id}><b>{p.name}</b>：<span className="muted">{p.description}</span></p>)}</div>
          {race.subraces.length > 0 && <><h3>亞種</h3>{race.subraces.map((s) => opt(c.subrace === s.id, () => set({ subrace: s.id }), s.name, s.description, s.id))}</>}
        </>}
        {step === 2 && [...db.classes.values()].filter((x) => x.playable).map((k) => opt(c.cls === k.id, () => set({ cls: k.id }), k.name, `${k.summary}\n${k.description}\n技能：${k.abilities.map((a) => a.name).join('、')}`, k.id))}
        {step === 3 && [...db.backgrounds.values()].filter((x) => x.playable).map((b) => opt(c.background === b.id, () => set({ background: b.id }), b.name, `${b.summary}\n${b.description}\n起始金錢 ${b.money} 銅`, b.id))}
        {step === 4 && <>
          <p className="muted">每項從 10 起算；降到 8 可退回點數，升到 14、15 每點花 2。剩餘 <b style={{ color: spent > POINT_BUDGET ? 'var(--bad)' : 'var(--ink)' }}>{POINT_BUDGET - spent}</b> 點。</p>
          {ABILITIES.map((a) => {
            const base = c.baseAbilities[a];
            const bonus = race.abilityBonus[a] ?? 0;
            const total = base + bonus;
            const can = (v: number) => v >= ABILITY_MIN && v <= ABILITY_MAX && pointsSpent({ ...c.baseAbilities, [a]: v }) <= POINT_BUDGET;
            return (
              <div key={a} className="card row">
                <div><b>{ABILITY_LABEL[a]}</b> <span className="muted">{a.toUpperCase()}</span><div className="meta">最終 {total}（修正 {signed(abilityMod(total))}）{bonus ? `，含種族 ${signed(bonus)}` : ''}</div></div>
                <div className="stepper">
                  <button aria-label={`降低${ABILITY_LABEL[a]}`} disabled={!can(base - 1)} onClick={() => set({ baseAbilities: { ...c.baseAbilities, [a]: base - 1 } })}>−</button>
                  <b>{base}</b>
                  <button aria-label={`提高${ABILITY_LABEL[a]}`} disabled={!can(base + 1)} onClick={() => set({ baseAbilities: { ...c.baseAbilities, [a]: base + 1 } })}>＋</button>
                </div>
              </div>
            );
          })}
          <p className="muted" style={{ fontSize: '.8em' }}>下一點花費：{ABILITIES.map((a) => `${ABILITY_LABEL[a]} ${pointCost(c.baseAbilities[a] + 1) - pointCost(c.baseAbilities[a])}`).join('、')}</p>
        </>}
        {step === 5 && <>
          <p className="muted">選 1–3 項。互相矛盾的個性不能同時選。個性會影響檢定、需求、對話與 NPC 的反應，並可能隨人生經歷慢慢改變。</p>
          {[...db.traits.values()].map((t) => {
            const on = c.traits.includes(t.id);
            const blocked = !on && (c.traits.length >= 3 || c.traits.some((x) => t.excludes.includes(x)));
            return <button key={t.id} className="option" aria-pressed={on} disabled={blocked} style={blocked ? { opacity: .45 } : undefined}
              onClick={() => set({ traits: on ? c.traits.filter((x) => x !== t.id) : [...c.traits, t.id] })}>{t.name}<small>{t.description} {t.tendency}</small></button>;
          })}
        </>}
        {step === 6 && <>
          <label className="field"><span>身高（{race.heightRange[0]}–{race.heightRange[1]} 公分）</span><input type="number" inputMode="numeric" value={c.appearance.height} onChange={(e) => set({ appearance: { ...c.appearance, height: Number(e.target.value) } })} /></label>
          <div className="field"><span>體型</span><div className="chips">{BUILDS.map((b) => <button key={b} className={`chip ${c.appearance.build === b ? 'primary' : ''}`} onClick={() => set({ appearance: { ...c.appearance, build: b } })}>{b}</button>)}</div></div>
          <div className="preview"><Portrait look={playerLook({ race: c.race, subrace: c.subrace, cls: c.cls, appearance: c.appearance } as unknown as PlayerState)} size={120} /></div>
          {([['skin', '膚色', SKIN], ['hair', '髮色', HAIR], ['eyes', '眼睛', EYES]] as const).map(([k, label, pal]) => (
            <div key={k} className="field"><span>{label}：{c.appearance[k]}</span><div className="swatches">{Object.entries(pal).map(([name, col]) => <button key={name} className="swatch" aria-label={name} aria-pressed={c.appearance[k] === name} style={{ background: col }} onClick={() => set({ appearance: { ...c.appearance, [k]: name } })} />)}</div></div>
          ))}
          <div className="field"><span>髮型</span><div className="chips">{Object.keys(STYLES).map((n) => <button key={n} className={`chip ${c.appearance.hairStyle === n ? 'primary' : ''}`} onClick={() => set({ appearance: { ...c.appearance, hairStyle: n } })}>{n}</button>)}</div></div>
          {race.features.map((f) => <div key={f.id} className="field"><span>{f.label}</span><div className="chips">{f.options.map((o) => <button key={o} className={`chip ${c.appearance.features[f.id] === o ? 'primary' : ''}`} onClick={() => set({ appearance: { ...c.appearance, features: { ...c.appearance.features, [f.id]: o } } })}>{o}</button>)}</div></div>)}
          <label className="field"><span>疤痕、刺青、其他特徵</span><textarea rows={2} maxLength={80} value={c.appearance.marks} onChange={(e) => set({ appearance: { ...c.appearance, marks: e.target.value } })} /></label>
        </>}
        {step === 7 && <>
          <div className="field"><span>敘事視角（可在設定中隨時更改）</span>
            {opt(c.perspective === 'second', () => set({ perspective: 'second' }), '第二人稱', '「你推開門。」')}
            {opt(c.perspective === 'first', () => set({ perspective: 'first' }), '第一人稱', '「我推開門。」')}
            {opt(c.perspective === 'third', () => set({ perspective: 'third' }), '第三人稱', `「${c.name || '艾琳'}推開門。${c.pronoun}……」`)}
          </div>
          <label className="option" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={c.adult} onChange={(e) => set({ adult: e.target.checked })} style={{ width: 22, height: 22, marginTop: 2 }} />
            <span>啟用成人內容分級<small>需年滿 18 歲。開啟後，標記為成人的事件才會出現；所有親密互動都有明確同意與拒絕選項。本版本內容不含露骨描寫。</small></span>
          </label>
          <div className="card">
            <b>{c.surname ? `${c.name}・${c.surname}` : c.name || '（未命名）'}</b>{c.nickname && <span className="muted">「{c.nickname}」</span>}
            <p className="meta">{c.age} 歲・{c.gender || '未填性別'}・{race.name}{c.subrace ? `（${race.subraces.find((s) => s.id === c.subrace)?.name}）` : ''}・{db.classes.get(c.cls)!.name}・{db.backgrounds.get(c.background)!.name}</p>
            <p className="meta">個性：{c.traits.map((t) => db.traits.get(t)!.name).join('、') || '—'}</p>
            <p className="meta">{db.backgrounds.get(c.background)!.intro}</p>
          </div>
          {errors.map((e) => <p key={e} className="err">{e}</p>)}
        </>}
        {stepError() && <p className="err">{stepError()}</p>}
      </div>
      <footer className="wizard-foot">
        <button className="btn" onClick={() => (step === 0 ? onCancel() : setStep(step - 1))}>{step === 0 ? '取消' : '上一步'}</button>
        {step < STEPS.length - 1
          ? <button className="btn primary" disabled={!!stepError()} onClick={() => setStep(step + 1)}>下一步</button>
          : <button className="btn primary" disabled={errors.length > 0} onClick={begin}>踏上旅程</button>}
      </footer>
    </div>
  );
}
