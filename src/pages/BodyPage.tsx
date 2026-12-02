/** 页面 2:琴体建模 —— 仲尼式/伏羲式参数生成,面板弧度可调,实时 WebGL 预览 */

import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import { QinCanvas } from '../components/QinCanvas';
import { finishAtYear } from '../simulation/crackGrowth';
import type { BodyParams, QinRecord, QinStyle } from '../types';

const STYLE_LABEL: Record<QinStyle, string> = { zhongni: '仲尼式', fuxi: '伏羲式' };

export function BodyPage() {
  const { selected, saveQin } = useApp();
  const [draft, setDraft] = useState<BodyParams | null>(null);
  const [savedTip, setSavedTip] = useState(false);

  useEffect(() => {
    setDraft(selected ? structuredClone(selected.body) : null);
    setSavedTip(false);
  }, [selected]);

  if (!selected || !draft) {
    return <div className="empty-hint">请先在「琴档案」选择或录入一张琴</div>;
  }
  const qin = selected;
  const body: BodyParams = draft;
  const previewQin: QinRecord = { ...qin, body };

  const set = <K extends keyof BodyParams>(k: K, v: BodyParams[K]) => setDraft({ ...body, [k]: v });

  async function handleSave() {
    await saveQin({ ...qin, body });
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 2000);
  }

  const freshFinish = finishAtYear(0, qin.aging.years);

  return (
    <div>
      <h2 className="page-title">琴体建模 · {qin.name}</h2>
      <div className="viewer-grid">
        <div>
          <QinCanvas qin={previewQin} result={null} visibleYear={0} finish={freshFinish} height={520} />
          <p className="muted small" style={{ marginTop: 8 }}>提示:在琴面上按住拖动可旋转视角(水平 ±60°,俯仰 ±45°)。</p>
        </div>

        <div className="card">
          <h3>造型参数</h3>
          <div className="field">
            <label>琴式</label>
            <select value={draft.style} onChange={(e) => set('style', e.target.value as QinStyle)}>
              <option value="zhongni">仲尼式(颈、腰直折线内收)</option>
              <option value="fuxi">伏羲式(腰部圆弧波浪)</option>
            </select>
          </div>

          <Slider label={`全长:${draft.lengthCm} cm`} min={118} max={128} step={0.5}
            value={draft.lengthCm} onChange={(v) => set('lengthCm', v)} />
          <Slider label={`有效弦长比:${draft.stringRatio.toFixed(2)}`} min={0.6} max={0.8} step={0.01}
            value={draft.stringRatio} onChange={(v) => set('stringRatio', v)} />
          <Slider label={`面板弧度:${draft.archHeight.toFixed(2)}`} min={0} max={1} step={0.01}
            value={draft.archHeight} onChange={(v) => set('archHeight', v)} accent />
          <Slider label={`额宽系数:${draft.headWidthRatio.toFixed(2)}`} min={0.85} max={1.2} step={0.01}
            value={draft.headWidthRatio} onChange={(v) => set('headWidthRatio', v)} />
          <Slider label={`尾宽系数:${draft.tailWidthRatio.toFixed(2)}`} min={0.65} max={1} step={0.01}
            value={draft.tailWidthRatio} onChange={(v) => set('tailWidthRatio', v)} />

          <div className="actions" style={{ marginTop: 14 }}>
            <button className="primary" onClick={handleSave}>保存到档案</button>
            {savedTip && <span className="toast-good small">已保存 ✓</span>}
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '16px 0' }} />
          <h3>形制说明</h3>
          <p className="muted small" style={{ lineHeight: 1.8 }}>
            当前为 <b style={{ color: 'var(--accent)' }}>{STYLE_LABEL[draft.style]}</b>。
            仲尼式取"圆春规、方秋矩"之意,颈腰两处方折内收;伏羲式腰位作双圆弧波浪,身形更古拙。
            面板弧度直接影响共鸣与漆灰层受力分布,弧度越高,拱顶应力越集中。
          </p>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange, accent }: {
  label: string; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; accent?: boolean;
}) {
  return (
    <div className="field">
      <label style={{ color: accent ? 'var(--accent)' : undefined }}>{label}</label>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
