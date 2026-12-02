/**
 * 报告与导出
 * - 断纹分布图:密度热力图 PNG
 * - 综合报告:文本(.md 风格纯文本,Blob 下载)
 * - 完整数据:JSON
 */

import { CRACK_PATTERN_LABEL, type QinRecord, type SimulationResult } from '../types';
import { rasterizeHeatmap } from './crackTexture';

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|·\s]+/g, '_');
}

/** 导出断纹分布热力图 PNG */
export function exportDensityPng(result: SimulationResult, qin: QinRecord) {
  const heat = rasterizeHeatmap(result);
  const canvas = document.createElement('canvas');
  canvas.width = heat.width;
  canvas.height = heat.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(heat, 0, 0);
  canvas.toBlob((blob) => {
    if (blob) download(blob, `${safeName(qin.name)}_断纹分布图.png`);
  }, 'image/png');
}

/** 导出当前画面截图(由页面传入 dataURL) */
export function exportScreenshot(dataUrl: string, qin: QinRecord, year: number) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${safeName(qin.name)}_第${year}年_截图.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** 生成文字报告并下载 */
export function exportTextReport(result: SimulationResult, qin: QinRecord) {
  const last = result.snapshots[result.snapshots.length - 1];
  const lines: string[] = [];
  lines.push(`# ${qin.name} —— 断纹与漆面老化推演报告`);
  lines.push('');
  lines.push('## 琴档案');
  lines.push(`- 琴式:${qin.style === 'zhongni' ? '仲尼式' : '伏羲式'}`);
  lines.push(`- 年代:公元 ${qin.yearMade} 年`);
  lines.push(`- 木料:${qin.wood}`);
  lines.push(`- 全长:${qin.body.lengthCm} cm;面板弧度:${qin.body.archHeight.toFixed(2)}`);
  lines.push('');
  lines.push('## 漆灰配方(自下而上)');
  qin.aging.layers.forEach((l, i) => {
    lines.push(`${i + 1}. 鹿角霜 ${l.gritMesh} 目,层厚 ${l.thicknessMm} mm`);
  });
  lines.push('');
  lines.push('## 推演参数');
  lines.push(`- 推演年数:${result.years} 年`);
  lines.push(`- 随机种子:${result.seed}(同参数同种子结果完全一致)`);
  lines.push(`- 主导断纹:${CRACK_PATTERN_LABEL[qin.aging.dominantPattern]}`);
  lines.push(`- 纹理网格:${result.textureSize}×${result.textureSize}`);
  const c = qin.aging.climate;
  lines.push(`- 环境:年均温 ${c.meanTempC}℃(较差 ${c.tempAmplitudeC}℃),年均湿度 ${c.meanHumidity}%(波动 ${c.humidityAmplitude}%)`);
  lines.push(`- 推演耗时:${result.elapsedMs.toFixed(0)} ms`);
  lines.push('');
  lines.push('## 推演结果');
  lines.push(`- 裂纹段总数:${last.segmentCount}`);
  lines.push(`- 裂纹总长度:${last.totalLength} px`);
  lines.push('- 各形态数量:');
  (Object.keys(last.patternCounts) as (keyof typeof last.patternCounts)[]).forEach((k) => {
    lines.push(`  - ${CRACK_PATTERN_LABEL[k]}:${last.patternCounts[k]} 段`);
  });
  lines.push('');
  lines.push('## 漆面状态(终态)');
  lines.push(`- 光泽:${(last.gloss * 100).toFixed(1)}%`);
  lines.push(`- 包浆:${(last.patina * 100).toFixed(1)}%`);
  lines.push(`- 磨损:${(last.wear * 100).toFixed(1)}%`);
  lines.push(`- 漆色老化:${(last.colorAging * 100).toFixed(1)}%`);
  lines.push('');
  lines.push('## 逐年摘要(每 10 年)');
  result.snapshots
    .filter((s) => s.year % 10 === 0 || s.year === result.years)
    .forEach((s) => {
      lines.push(
        `第 ${String(s.year).padStart(3, ' ')} 年 | 裂纹 ${String(s.segmentCount).padStart(3, ' ')} 段 | 光泽 ${(s.gloss * 100).toFixed(0)}% | 包浆 ${(s.patina * 100).toFixed(0)}% | 磨损 ${(s.wear * 100).toFixed(0)}%`,
      );
    });
  lines.push('');
  lines.push(`报告生成时间:${new Date().toLocaleString()}`);

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  download(blob, `${safeName(qin.name)}_推演报告.txt`);
}

/** 导出完整推演数据 JSON */
export function exportJson(result: SimulationResult, qin: QinRecord) {
  // densityField 是 TypedArray,转普通数组
  const payload = {
    qin,
    result: {
      ...result,
      densityField: Array.from(result.densityField),
    },
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  download(blob, `${safeName(qin.name)}_推演数据.json`);
}
