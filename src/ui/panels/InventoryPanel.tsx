import { Fragment, useState } from 'react';
import type { GameSession } from '../session';
import { moneyText } from '../../engine/rules/inventory';
import type { ItemDef } from '../../engine/content/schema';

const CAT: Record<ItemDef['category'], string> = {
  food: '食物', drink: '飲料', ingredient: '食材', material: '素材', herb: '藥草', tool: '工具', weapon: '武器', armor: '防具', potion: '藥品',
  quest: '重要物品', valuable: '貴重品', gift: '禮物', fish: '魚', book: '書', clothing: '服裝',
};
const SLOT: Record<string, string> = { weapon: '武器', offhand: '副手', body: '身體', accessory: '飾品' };

export function InventoryPanel({ session }: { session: GameSession }) {
  const game = session.game!;
  const { db, gs } = game;
  const [sel, setSel] = useState<string | null>(null);
  const items = Object.entries(gs.player.inventory).map(([id, n]) => ({ def: db.items.get(id)!, n })).sort((a, b) => a.def.category.localeCompare(b.def.category));
  const groups = [...new Set(items.map((i) => i.def.category))];
  const eq = gs.player.equipment;
  const busy = !!gs.combat || gs.scene?.kind === 'event';
  return (
    <div className="panel">
      <div className="row"><h2>背包</h2><b>{moneyText(gs.player.money)}</b></div>
      <div className="card kv">{Object.entries(eq).map(([slot, id]) => <Fragment key={slot}><dt>{SLOT[slot]}</dt><dd>{id ? db.items.get(id)!.name : <span className="muted">—</span>}</dd></Fragment>)}</div>
      {items.length === 0 && <p className="empty">背包是空的。</p>}
      {groups.map((g) => (
        <section key={g}>
          <h3>{CAT[g]}</h3>
          {items.filter((i) => i.def.category === g).map(({ def, n }) => {
            const equipped = Object.values(eq).includes(def.id);
            return (
              <div key={def.id} className="card">
                <button className="row" style={{ width: '100%', background: 'none', border: 0, padding: 0, textAlign: 'left', minHeight: 40, cursor: 'pointer' }} onClick={() => setSel(sel === def.id ? null : def.id)} aria-expanded={sel === def.id}>
                  <span>{def.name}{equipped && <span className="tag good" style={{ marginLeft: 6 }}>裝備中</span>}</span><span className="muted">×{n}</span>
                </button>
                {sel === def.id && <>
                  <p>{def.description}</p>
                  <p className="meta">{def.value > 0 ? `基準價值 ${moneyText(def.value)}` : '無法買賣'}{def.equip?.damage ? `・傷害 ${def.equip.damage}` : ''}{def.equip?.ac ? `・AC +${def.equip.ac}` : ''}</p>
                  <div className="chips">
                    {def.use && <button className="chip" disabled={busy} onClick={() => session.act({ t: 'use', item: def.id })}>{def.use.verb.replace('了', '') || '使用'}</button>}
                    {def.equip && !equipped && <button className="chip" disabled={busy} onClick={() => session.act({ t: 'equip', item: def.id })}>裝備</button>}
                    {def.equip && equipped && <button className="chip" disabled={busy} onClick={() => session.act({ t: 'unequip', slot: def.equip!.slot })}>卸下</button>}
                    {gs.scene?.kind === 'dialogue' && def.category !== 'quest' && <button className="chip" onClick={() => session.act({ t: 'gift', item: def.id })}>送給對方</button>}
                    {def.category !== 'quest' && <button className="chip" disabled={busy} onClick={() => { if (confirm(`確定要丟掉一個「${def.name}」？`)) session.act({ t: 'drop', item: def.id }); }}>丟棄</button>}
                  </div>
                </>}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
