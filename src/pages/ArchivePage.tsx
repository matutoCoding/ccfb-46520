/** 页面 1:琴档案 —— 录入/编辑琴式、年代、木料,支持复制与删除 */

import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { defaultBody, newQin } from '../data/defaults';
import type { QinRecord, QinStyle } from '../types';

const STYLE_LABEL: Record<QinStyle, string> = { zhongni: '仲尼式', fuxi: '伏羲式' };

export function ArchivePage({ onNavigate }: { onNavigate: (p: 'body') => void }) {
  const { qins, selected, selectQin, saveQin, removeQin, duplicateQin } = useApp();
  const [editing, setEditing] = useState<QinRecord | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  function startCreate() {
    const q = newQin({ name: '新琴 ' + (qins.length + 1) });
    setEditing(q);
  }

  function startEdit(q: QinRecord) {
    setEditing(structuredClone(q));
  }

  async function handleSave() {
    if (!editing) return;
    await saveQin(editing);
    setEditing(null);
  }

  if (editing) {
    return (
      <div>
        <h2 className="page-title">{qins.some((q) => q.id === editing.id) ? '编辑琴档案' : '新建琴档案'}</h2>
        <div className="card" style={{ maxWidth: 680 }}>
          <div className="field">
            <label>琴名</label>
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          </div>
          <div className="row">
            <div className="field">
              <label>琴式</label>
              <select
                value={editing.style}
                onChange={(e) => {
                  const style = e.target.value as QinStyle;
                  setEditing({ ...editing, style, body: { ...defaultBody(style), ...editing.body, style } });
                }}
              >
                <option value="zhongni">仲尼式</option>
                <option value="fuxi">伏羲式</option>
              </select>
            </div>
            <div className="field">
              <label>年代(公元纪年)</label>
              <input
                type="number"
                value={editing.yearMade}
                onChange={(e) => setEditing({ ...editing, yearMade: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label>木料</label>
              <input value={editing.wood} onChange={(e) => setEditing({ ...editing, wood: e.target.value })} />
            </div>
            <div className="field">
              <label>随机种子(断纹推演用)</label>
              <input
                type="number"
                value={editing.aging.seed}
                onChange={(e) => setEditing({ ...editing, aging: { ...editing.aging, seed: Number(e.target.value) } })}
              />
            </div>
          </div>
          <div className="field">
            <label>备注</label>
            <textarea rows={3} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
          </div>
          <div className="actions">
            <button className="primary" onClick={handleSave}>保存档案</button>
            <button onClick={() => setEditing(null)}>取消</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 className="page-title" style={{ margin: 0 }}>琴档案({qins.length} 张)</h2>
        <button className="primary" onClick={startCreate}>+ 录入新琴</button>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>琴名</th>
              <th>琴式</th>
              <th>年代</th>
              <th>木料</th>
              <th>推演年数</th>
              <th>种子</th>
              <th style={{ width: 260 }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {qins.map((q) => (
              <tr key={q.id} style={q.id === selected?.id ? { background: '#2a251d' } : undefined}>
                <td>{q.name}</td>
                <td><span className="tag">{STYLE_LABEL[q.style]}</span></td>
                <td>{q.yearMade < 1900 ? `公元 ${q.yearMade}` : q.yearMade}</td>
                <td>{q.wood}</td>
                <td>{q.aging.years} 年</td>
                <td>{q.aging.seed}</td>
                <td>
                  <div className="actions">
                    <button onClick={() => selectQin(q.id)}>选中</button>
                    <button onClick={() => startEdit(q)}>编辑</button>
                    <button onClick={() => void duplicateQin(q.id)}>复制</button>
                    {confirmId === q.id ? (
                      <>
                        <button className="danger" onClick={() => { void removeQin(q.id); setConfirmId(null); }}>确认删除</button>
                        <button onClick={() => setConfirmId(null)}>取消</button>
                      </>
                    ) : (
                      <button className="danger" onClick={() => setConfirmId(q.id)}>删除</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>{selected.name} · 档案详情</h3>
          <p className="muted small" style={{ lineHeight: 1.8 }}>{selected.notes || '暂无备注'}</p>
          <div className="actions">
            <button className="primary" onClick={() => onNavigate('body')}>前往琴体建模 →</button>
          </div>
        </div>
      )}
    </div>
  );
}
