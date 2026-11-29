import { useState } from 'react';
import type { GameSession } from '../session';

const CAT = { main: '主線', side: '支線', personal: '個人', town: '城鎮', profession: '職業' } as const;
const SOL: Record<string, string> = { combat: '戰鬥', stealth: '潛行', knowledge: '知識', performance: '表演', fire: '火', social: '交涉', survival: '生存', gathering: '採集', perception: '觀察', money: '金錢', law: '法律', deception: '欺瞞', herbalism: '藥草', animals: '動物', insight: '洞察', athletics: '體能', exploration: '探索' };

export function QuestPanel({ session }: { session: GameSession }) {
  const { db, gs } = session.game!;
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const entries = Object.entries(gs.quests).map(([id, q]) => ({ id, q, def: db.quests.get(id)! })).sort((a, b) => b.q.updatedAt - a.q.updatedAt);
  const list = entries.filter((e) => (tab === 'active' ? e.q.status === 'active' : e.q.status !== 'active'));
  return (
    <div className="panel">
      <h2>任務</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'active'} onClick={() => setTab('active')}>進行中（{entries.filter((e) => e.q.status === 'active').length}）</button>
        <button role="tab" aria-selected={tab === 'done'} onClick={() => setTab('done')}>已結束</button>
      </div>
      {list.length === 0 && <p className="empty">{tab === 'active' ? '目前沒有進行中的任務。和鎮上的人聊聊，看看布告欄。' : '還沒有結束的任務。'}</p>}
      {list.map(({ id, q, def }) => {
        const stage = def.stages.find((s) => s.id === q.stage);
        return (
          <div key={id} className="card">
            <div className="row"><b>{def.title}</b><span className={`tag ${q.status === 'completed' ? 'good' : q.status === 'failed' ? 'bad' : ''}`}>{q.status === 'completed' ? '完成' : q.status === 'failed' ? '失敗' : CAT[def.category]}</span></div>
            <p className="meta">{def.summary}</p>
            {q.status === 'active' && stage && <p>▸ {stage.journal}</p>}
            <details><summary className="meta">紀錄（{q.log.length}）</summary>{q.log.map((l, i) => <p key={i} className="meta">・{l}</p>)}</details>
            {q.status === 'active' && <p className="meta">可能的解法：{def.solutions.map((s) => SOL[s] ?? s).join('、')}</p>}
          </div>
        );
      })}
    </div>
  );
}
