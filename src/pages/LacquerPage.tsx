/** 页面 3:漆灰配方 —— 鹿角霜粒度与层厚,多层增删,实时影响断裂阈值 */

import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { LacquerLayer } from '../types';

export function LacquerPage() {
  const { selected, saveQin } = useApp();
  const [layers, setLayers] = useState<LacquerLayer[]>([]);
  const [savedTip, setSavedTip] = useState(false);

  useEffect(() => {
    setLayers(selected ? structuredClone(selected.aging.layers) : []);
  }, [selected]);

  if (!selected) {
    return <div className="empty-hint">请先在「琴档案」选择一张琴</div>;
  }
  const qin = selected;

  function update(id: string, patch: Partial<LacquerLayer>) {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }
  function remove(id: string) {
    setLayers((ls) => ls.filter((l) => l.id !== id));
  }
  function add() {
    setLayers((ls) => [...ls, { id: crypto.randomUUID(), gritMesh: 100, thicknessMm: 1.2 }]);
  }

  const totalThick = layers.reduce((s, l) => s + l.thicknessMm, 0);
  const avgGrit = layers.length ? Math.round(layers.reduce((s, l) => s + l.gritMesh, 0) / layers.length) : 0;
  // 与 crackGrowth.fractureThreshold 同口径的直观指示(不重复实现公式,只给定性)
  const gritHint = avgGrit >= 140 ? '细粒:漆面致密,起裂晚、裂纹细'
    : avgGrit >= 90 ? '中粒:开纹节奏均衡'
    : '粗粒:颗粒界面多,易早开粗纹';
  const thickHint = totalThick >= 4 ? '厚胎:内应力大,断纹发育充分'
    : totalThick >= 2.5 ? '中等胎厚'
    : '薄胎:裂纹少而浅';

  async function handleSave() {
    await saveQin({ ...qin, aging: { ...qin.aging, layers } });
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 2000);
  }

  return (
    <div>
      <h2 className="page-title">漆灰配方 · {qin.name}</h2>
      <div className="viewer-grid">
        <div className="card">
          <h3>漆灰层(自下而上)</h3>
          {layers.length === 0 && <p className="muted small">尚未录入漆灰层,推演将使用默认 80 目 / 1.5mm。</p>}
          {layers.map((l, i) => (
            <div className="layer-row" key={l.id}>
              <div>
                <label>第 {i + 1} 层 · 鹿角霜粒度(目)</label>
                <input type="number" min={40} max={200} value={l.gritMesh}
                  onChange={(e) => update(l.id, { gritMesh: clamp(Number(e.target.value), 40, 200) })} />
              </div>
              <div>
                <label>层厚(mm)</label>
                <input type="number" min={0.2} max={4} step={0.1} value={l.thicknessMm}
                  onChange={(e) => update(l.id, { thicknessMm: clamp(Number(e.target.value), 0.2, 4) })} />
              </div>
              <button className="danger icon-btn" onClick={() => remove(l.id)}>删</button>
            </div>
          ))}
          <div className="actions" style={{ marginTop: 10 }}>
            <button onClick={add}>+ 添加漆灰层</button>
            <button className="primary" onClick={handleSave}>保存配方</button>
            {savedTip && <span className="toast-good small">已保存 ✓</span>}
          </div>
        </div>

        <div className="card">
          <h3>配方解读</h3>
          <div className="stat-grid">
            <div className="stat">
              <div className="k">层数</div>
              <div className="v">{layers.length}</div>
            </div>
            <div className="stat">
              <div className="k">总厚度</div>
              <div className="v">{totalThick.toFixed(1)} mm</div>
            </div>
            <div className="stat">
              <div className="k">平均粒度</div>
              <div className="v">{avgGrit || '—'} 目</div>
            </div>
            <div className="stat">
              <div className="k">开纹倾向</div>
              <div className="v" style={{ fontSize: 14 }}>{layers.length ? (avgGrit < 90 ? '偏早' : avgGrit > 140 ? '偏晚' : '适中') : '默认'}</div>
            </div>
          </div>
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '14px 0' }} />
          <p className="muted small" style={{ lineHeight: 1.9 }}>
            {gritHint}。<br />{thickHint}。<br />
            鹿角霜(鹿角熬胶后碾成的灰胎)粒度越粗、灰胎越厚,温湿度循环下颗粒界面与层内积聚的内应力越大,
            断裂临界应力越低,断纹越早、越宽。配方参数会直接进入推演的断裂阈值计算。
          </p>
        </div>
      </div>
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}
