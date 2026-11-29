import type { GameSession } from '../session';
import { usePrefs } from '../prefs';

export function SettingsPanel({ session }: { session: GameSession }) {
  const { prefs, setPrefs } = usePrefs();
  const gs = session.game!.gs;
  const opt = <K extends keyof typeof prefs>(k: K, v: (typeof prefs)[K], label: string) =>
    <button key={String(v)} className={`chip ${prefs[k] === v ? 'primary' : ''}`} onClick={() => setPrefs({ ...prefs, [k]: v })}>{label}</button>;
  return (
    <div className="panel">
      <h2>設定</h2>
      <div className="field"><span>主題</span><div className="chips">{opt('theme', 'system', '跟隨系統')}{opt('theme', 'light', '淺色')}{opt('theme', 'dark', '深色')}{opt('theme', 'contrast', '高對比')}</div></div>
      <div className="field"><span>字體大小</span><div className="chips">{opt('fontScale', 0.9, '小')}{opt('fontScale', 1, '標準')}{opt('fontScale', 1.15, '大')}{opt('fontScale', 1.3, '特大')}</div></div>
      <div className="field"><span>行距</span><div className="chips">{opt('lineHeight', 1.6, '緊湊')}{opt('lineHeight', 1.85, '標準')}{opt('lineHeight', 2.1, '寬鬆')}</div></div>
      <div className="field"><span>文字出現方式</span><div className="chips">{opt('reveal', 'fade', '淡入')}{opt('reveal', 'instant', '立即（減少動畫）')}</div></div>
      <div className="field"><span>自動存檔</span><div className="chips">{opt('autosave', true, '開啟')}{opt('autosave', false, '關閉')}</div></div>
      <div className="field"><span>敘事視角（之後的文字生效）</span><div className="chips">
        {(['second', 'first', 'third'] as const).map((v) => <button key={v} className={`chip ${gs.settings.perspective === v ? 'primary' : ''}`} onClick={() => { gs.settings.perspective = v; session.bump(); }}>{{ second: '第二人稱（你）', first: '第一人稱（我）', third: '第三人稱' }[v]}</button>)}
      </div></div>
      <div className="field"><span>成人內容分級</span><div className="chips">
        <button className={`chip ${gs.settings.adult ? 'primary' : ''}`} disabled={gs.player.age < 18} onClick={() => { gs.settings.adult = !gs.settings.adult; session.bump(); }}>{gs.settings.adult ? '已開啟' : '已關閉'}</button>
      </div><p className="muted" style={{ fontSize: '.8em' }}>僅影響標記為成人的事件。本版本不含露骨內容；所有親密互動皆有同意與拒絕選項，未成年角色永遠無法進入戀愛關係。</p></div>
    </div>
  );
}
