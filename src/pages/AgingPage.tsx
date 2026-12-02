/**
 * 页面 4:老化推演
 * - 温湿度循环参数、主导断纹、种子、年数、敏感度
 * - 运行推演(确定性,显示耗时)
 * - 时间轴拖到任意年份,漆面光泽/包浆/磨损随年份变化
 * - 截图
 * - 一致性自检:同参数连跑两次,逐段比对
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { QinCanvas, type QinCanvasHandle } from '../components/QinCanvas';
import { finishAtYear, simulate } from '../simulation/crackGrowth';
import { exportScreenshot } from '../rendering/report';
import { CRACK_PATTERN_LABEL, type CrackPattern, type SimulationResult } from '../types';

const PATTERNS: CrackPattern[] = ['snake-belly', 'flowing-water', 'plum-blossom', 'ice-crack'];

export function AgingPage() {
  const { selected, saveQin, getSimulation } = useApp();
  const [year, setYear] = useState(50);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [running, setRunning] = useState(false);
  const [checkMsg, setCheckMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [perfMs, setPerfMs] = useState<number | null>(null);
  const canvasRef = useRef<QinCanvasHandle>(null);

  // 切换琴时,若已推演过(缓存)则直接呈现
  useEffect(() => {
    if (!selected) {
      setResult(null);
      return;
    }
    setYear(Math.min(year, selected.aging.years));
    // 仅当缓存里已有该参数结果时立即显示,不自动跑长任务
    // getSimulation 会触发计算,这里改为延迟到用户点击;先用 null
    setResult(null);
    setCheckMsg(null);
    setPerfMs(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const finish = useMemo(
    () => (selected ? finishAtYear(year, selected.aging.years) : { gloss: 0.9, patina: 0, wear: 0, colorAging: 0 }),
    [selected, year],
  );

  if (!selected) {
    return <div className="empty-hint">请先在「琴档案」选择一张琴</div>;
  }
  const qin = selected;

  const aging = qin.aging;
  const setAging = (patch: Partial<typeof aging>) => saveQin({ ...qin, aging: { ...aging, ...patch } });
  const setClimate = (patch: Partial<typeof aging.climate>) =>
    saveQin({ ...qin, aging: { ...aging, climate: { ...aging.climate, ...patch } } });

  async function run() {
    setRunning(true);
    setCheckMsg(null);
    // 让 UI 先进入 loading 态
    await new Promise((r) => setTimeout(r, 30));
    const r1 = getSimulation(qin);
    setResult(r1);
    setPerfMs(r1.elapsedMs);
    setYear((y) => Math.min(y, r1.years));
    setRunning(false);
  }

  /** 一致性自检:同一参数独立跑两次,比较裂纹段是否完全相同 */
  function selfCheck() {
    const a = simulate(qin.aging);
    const b = simulate(qin.aging);
    const sameSegs =
      a.segments.length === b.segments.length &&
      a.segments.every((s, i) => {
        const t = b.segments[i];
        return (
          s.bornYear === t.bornYear &&
          s.pattern === t.pattern &&
          s.width === t.width &&
          s.depth === t.depth &&
          s.points.length === t.points.length &&
          s.points.every((p, j) => p[0] === t.points[j][0] && p[1] === t.points[j][1])
        );
      });
    const sameSnap = a.snapshots.every((s, i) => s.segmentCount === b.snapshots[i].segmentCount && s.totalLength === b.snapshots[i].totalLength);
    const ok = sameSegs && sameSnap && a.fingerprint === b.fingerprint;
    setCheckMsg({
      ok,
      text: ok
        ? `一致性通过:两次推演 ${a.segments.length} 段裂纹逐点相同,指纹一致`
        : '一致性失败:两次结果存在差异,请检查随机源!',
    });
  }

  const snap = result?.snapshots[Math.min(year, result.years) - 1];

  return (
    <div>
      <h2 className="page-title">老化推演 · {qin.name}</h2>
      <div className="viewer-grid">
        <div>
          <QinCanvas ref={canvasRef} qin={qin} result={result} visibleYear={year} finish={finish} height={460} />

          <div className="timeline">
            <span className="small muted">第 0 年</span>
            <input type="range" min={0} max={aging.years} value={year} onChange={(e) => setYear(Number(e.target.value))} />
            <span className="small muted">第 {aging.years} 年</span>
            <span className="year">第 {year} 年</span>
          </div>

          <div className="stat-grid" style={{ marginTop: 8 }}>
            <Metric label="漆面光泽" value={finish.gloss} suffix="%" />
            <Metric label="包浆" value={finish.patina} suffix="%" />
            <Metric label="磨损" value={finish.wear} suffix="%" />
            <Metric label="漆色老化" value={finish.colorAging} suffix="%" />
          </div>

          <div className="actions" style={{ marginTop: 14 }}>
            <button className="primary" disabled={running} onClick={run}>{running ? '推演中…' : `运行 ${aging.years} 年推演`}</button>
            <button disabled={!result} onClick={selfCheck}>一致性自检</button>
            <button disabled={!result} onClick={() => {
              const url = canvasRef.current?.capture();
              if (url) exportScreenshot(url, qin, year);
            }}>截图保存</button>
          </div>
          {perfMs !== null && (
            <p className="small" style={{ marginTop: 8 }}>
              上次推演耗时 <b style={{ color: perfMs < 10000 ? 'var(--ok)' : 'var(--danger)' }}>{perfMs.toFixed(0)} ms</b>
              {perfMs < 10000 ? '(达标:100 年 < 10 秒)' : '(超出 10 秒目标,可调低网格分辨率)'}
            </p>
          )}
          {checkMsg && (
            <p className={`small ${checkMsg.ok ? 'toast-good' : 'toast-bad'}`} style={{ marginTop: 6 }}>{checkMsg.text}</p>
          )}
        </div>

        <div className="card">
          <h3>推演参数</h3>
          <div className="field">
            <label>主导断纹形态</label>
            <select value={aging.dominantPattern} onChange={(e) => void setAging({ dominantPattern: e.target.value as CrackPattern })}>
              {PATTERNS.map((p) => <option key={p} value={p}>{CRACK_PATTERN_LABEL[p]}</option>)}
            </select>
          </div>
          <div className="row">
            <div className="field">
              <label>推演年数</label>
              <input type="number" min={1} max={500} value={aging.years}
                onChange={(e) => void setAging({ years: clamp(Number(e.target.value), 1, 500) })} />
            </div>
            <div className="field">
              <label>随机种子</label>
              <input type="number" value={aging.seed}
                onChange={(e) => void setAging({ seed: Number(e.target.value) })} />
            </div>
          </div>
          <div className="field">
            <label>网格分辨率{aging.textureSize >= 512 ? '(高分辨率较慢)' : ''}</label>
            <select value={aging.textureSize} onChange={(e) => void setAging({ textureSize: Number(e.target.value) })}>
              {[128, 256, 512].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
            </select>
          </div>
          <SliderField label={`裂纹敏感度:${aging.crackSensitivity.toFixed(2)}`} min={0.5} max={2} step={0.05}
            value={aging.crackSensitivity} onChange={(v) => void setAging({ crackSensitivity: v })} />

          <h3 style={{ marginTop: 18 }}>温湿度年循环</h3>
          <SliderField label={`年均温度:${aging.climate.meanTempC}℃`} min={-5} max={25} step={1}
            value={aging.climate.meanTempC} onChange={(v) => void setClimate({ meanTempC: v })} />
          <SliderField label={`温度年较差:${aging.climate.tempAmplitudeC}℃`} min={5} max={40} step={1}
            value={aging.climate.tempAmplitudeC} onChange={(v) => void setClimate({ tempAmplitudeC: v })} />
          <SliderField label={`年均相对湿度:${aging.climate.meanHumidity}%`} min={25} max={85} step={1}
            value={aging.climate.meanHumidity} onChange={(v) => void setClimate({ meanHumidity: v })} />
          <SliderField label={`湿度年波动:${aging.climate.humidityAmplitude}%`} min={5} max={50} step={1}
            value={aging.climate.humidityAmplitude} onChange={(v) => void setClimate({ humidityAmplitude: v })} />

          {snap && (
            <>
              <h3 style={{ marginTop: 18 }}>第 {year} 年统计</h3>
              <div className="stat-grid">
                <div className="stat"><div className="k">裂纹段</div><div className="v">{snap.segmentCount}</div></div>
                <div className="stat"><div className="k">总长度(px)</div><div className="v">{Math.round(snap.totalLength)}</div></div>
              </div>
              <div style={{ marginTop: 10 }}>
                {(Object.keys(snap.patternCounts) as CrackPattern[]).map((p) => (
                  <div key={p} className="small" style={{ marginBottom: 6 }}>
                    {CRACK_PATTERN_LABEL[p]}: {snap.patternCounts[p]} 段
                    <div className="bar"><i style={{ width: `${Math.min(100, (snap.patternCounts[p] / Math.max(1, snap.segmentCount)) * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, suffix }: { label: string; value: number; suffix: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="stat">
      <div className="k">{label}</div>
      <div className="v">{pct}{suffix}</div>
      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function SliderField({ label, min, max, step, value, onChange }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}
