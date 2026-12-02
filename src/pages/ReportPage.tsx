/** 页面 6:报告导出 —— 断纹分布图、文字报告、JSON 数据,并展示一致性与性能指标 */

import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { exportDensityPng, exportJson, exportTextReport } from '../rendering/report';
import { rasterizeHeatmap } from '../rendering/crackTexture';
import { simulate } from '../simulation/crackGrowth';
import { CRACK_PATTERN_LABEL, type CrackPattern } from '../types';

export function ReportPage() {
  const { selected, getSimulation } = useApp();
  const [check, setCheck] = useState<{ ok: boolean; ms: number; text: string } | null>(null);

  const result = useMemo(() => (selected ? getSimulation(selected) : null), [selected, getSimulation]);

  const heatUrl = useMemo(() => {
    if (!result) return null;
    const heat = rasterizeHeatmap(result);
    const c = document.createElement('canvas');
    c.width = heat.width;
    c.height = heat.height;
    c.getContext('2d')!.putImageData(heat, 0, 0);
    return c.toDataURL('image/png');
  }, [result]);

  if (!selected) {
    return <div className="empty-hint">请先在「琴档案」选择一张琴</div>;
  }

  function runBenchmark() {
    if (!selected) return;
    const t0 = performance.now();
    const a = simulate(selected.aging);
    const b = simulate(selected.aging);
    const ms = performance.now() - t0;
    const identical =
      a.segments.length === b.segments.length &&
      a.segments.every((s, i) => s.points.length === b.segments[i].points.length &&
        s.points.every((p, j) => p[0] === b.segments[i].points[j][0] && p[1] === b.segments[i].points[j][1]));
    setCheck({
      ok: identical,
      ms,
      text: identical
        ? `两次推演 ${a.segments.length} 段裂纹逐点完全一致;两次合计耗时 ${ms.toFixed(0)} ms`
        : '结果不一致!',
    });
  }

  const last = result?.snapshots[result.snapshots.length - 1];

  return (
    <div>
      <h2 className="page-title">报告导出 · {selected.name}</h2>

      <div className="viewer-grid">
        <div className="card">
          <h3>断纹分布图(密度热力图)</h3>
          {heatUrl ? (
            <img src={heatUrl} alt="断纹分布" style={{ width: '100%', maxWidth: 420, borderRadius: 8, imageRendering: 'pixelated' }} />
          ) : (
            <div className="empty-hint">尚无推演结果</div>
          )}
          <p className="muted small" style={{ marginTop: 8 }}>
            暖色(红/黄)表示裂纹密度高,冷色(蓝)表示漆面完好。基于裂纹场多遍邻域扩散生成,可重复。
          </p>
          <div className="actions" style={{ marginTop: 12 }}>
            <button disabled={!result} onClick={() => result && exportDensityPng(result, selected)}>导出分布图 PNG</button>
            <button disabled={!result} onClick={() => result && exportTextReport(result, selected)}>导出文字报告</button>
            <button disabled={!result} onClick={() => result && exportJson(result, selected)}>导出 JSON 数据</button>
          </div>
        </div>

        <div>
          <div className="card">
            <h3>推演摘要</h3>
            {result && last ? (
              <>
                <div className="stat-grid">
                  <div className="stat"><div className="k">推演年数</div><div className="v">{result.years}</div></div>
                  <div className="stat"><div className="k">裂纹段总数</div><div className="v">{last.segmentCount}</div></div>
                  <div className="stat"><div className="k">单次耗时</div>
                    <div className="v" style={{ color: result.elapsedMs < 10000 ? 'var(--ok)' : 'var(--danger)' }}>
                      {result.elapsedMs.toFixed(0)} ms
                    </div>
                  </div>
                  <div className="stat"><div className="k">种子</div><div className="v">{result.seed}</div></div>
                </div>
                <table style={{ marginTop: 12 }}>
                  <thead><tr><th>断纹形态</th><th>段数</th><th>占比</th></tr></thead>
                  <tbody>
                    {(Object.keys(last.patternCounts) as CrackPattern[]).map((p) => {
                      const n = last.patternCounts[p];
                      const pct = last.segmentCount ? Math.round((n / last.segmentCount) * 100) : 0;
                      return (
                        <tr key={p}>
                          <td>{CRACK_PATTERN_LABEL[p]}</td>
                          <td>{n}</td>
                          <td>
                            {pct}%
                            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            ) : (
              <p className="muted small">请先到「老化推演」运行一次。</p>
            )}
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h3>确定性与性能自检</h3>
            <p className="muted small" style={{ lineHeight: 1.8 }}>
              系统的硬指标:同一组参数与种子,每次推演的断纹必须逐点一致;100 年推演须在 10 秒内完成。
              点击按钮会用当前琴参数独立连跑两次并比对。
            </p>
            <button className="primary" onClick={runBenchmark}>运行自检</button>
            {check && (
              <div style={{ marginTop: 12 }}>
                <p className={`small ${check.ok ? 'toast-good' : 'toast-bad'}`}>{check.text}</p>
                <p className="small muted">
                  性能目标 10000 ms / 100 年:
                  {selected.aging.years === 100 ? (
                    <span className={check.ms / 2 < 10000 ? 'toast-good' : 'toast-bad'}>
                      {' '}单次约 {(check.ms / 2).toFixed(0)} ms,{check.ms / 2 < 10000 ? '达标 ✓' : '未达标 ✗'}
                    </span>
                  ) : (
                    ` 当前为 ${selected.aging.years} 年推演,可在老化推演页设为 100 年后复测`
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
