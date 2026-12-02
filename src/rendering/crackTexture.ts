/**
 * 断纹纹理光栅化
 *
 * 把 SimulationResult 的裂纹段绘制到 RGBA 纹理:
 * - R 通道:裂纹遮罩(0=完好漆面,255=裂纹中心)
 * - G 通道:裂纹深度
 * - B 通道:裂纹形成早晚(用于色差,老裂纹更深)
 * - A 通道:保留
 *
 * 全程确定性:仅使用裂纹段自身数据,不引入任何随机源。
 */

import type { CrackSegment, SimulationResult } from '../types';

export interface CrackTextures {
  /** 裂纹数据纹理 RGBA8,N×N */
  crack: ImageData;
  /** 密度热力图 RGBA8(用于分布图导出) */
  heatmap: ImageData;
  size: number;
}

const TURBO_SIZE = 256;

/** Turbo 近似色带(蓝→青→绿→黄→红),用于密度热力图 */
function turboRamp(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t)) * (TURBO_SIZE - 1);
  const i = Math.floor(x);
  const f = x - i;
  const stops: [number, number, number][] = [
    [48, 18, 59],
    [33, 94, 168],
    [28, 150, 190],
    [46, 196, 162],
    [120, 210, 90],
    [200, 200, 50],
    [240, 150, 40],
    [230, 80, 30],
    [180, 30, 40],
    [120, 10, 30],
  ];
  const scaled = (i / (TURBO_SIZE - 1)) * (stops.length - 1);
  const a = Math.floor(scaled);
  const b = Math.min(stops.length - 1, a + 1);
  const ff = scaled - a + f / (TURBO_SIZE / (stops.length - 1));
  const c0 = stops[a];
  const c1 = stops[b];
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * ff),
    Math.round(c0[1] + (c1[1] - c0[1]) * ff),
    Math.round(c0[2] + (c1[2] - c0[2]) * ff),
  ];
}

/**
 * 生成截至指定年份的裂纹纹理。
 * @param visibleYear 时间轴年份(只画 bornYear <= visibleYear 的裂纹)
 */
export function rasterizeCracks(result: SimulationResult, visibleYear: number): ImageData {
  const N = result.textureSize;
  const img = new ImageData(N, N);
  const data = img.data;
  const segs = result.segments;
  const totalYears = Math.max(1, result.years);

  for (let si = 0; si < segs.length; si++) {
    const seg: CrackSegment = segs[si];
    if (seg.bornYear > visibleYear) continue;
    const age = 1 - seg.bornYear / totalYears; // 越早形成越"老"
    const g = Math.round(seg.depth * 255);
    const b = Math.round(age * 255);
    const half = Math.max(0, seg.width / 2 - 0.5);
    for (const [px, py] of seg.points) {
      for (let oy = -Math.ceil(half); oy <= Math.ceil(half); oy++) {
        for (let ox = -Math.ceil(half); ox <= Math.ceil(half); ox++) {
          const x = px + ox;
          const y = py + oy;
          if (x < 0 || y < 0 || x >= N || y >= N) continue;
          const dist = Math.hypot(ox, oy);
          const strength = Math.max(0, 1 - dist / Math.max(0.5, seg.width / 2 + 0.5));
          const k = (y * N + x) * 4;
          const v = Math.round(strength * 255);
          // 取更强的裂纹覆盖
          if (v > data[k]) {
            data[k] = v;
            data[k + 1] = g;
            data[k + 2] = b;
            data[k + 3] = 255;
          }
        }
      }
    }
  }
  return img;
}

/** 把密度场渲染成热力图 ImageData(分布图导出用) */
export function rasterizeHeatmap(result: SimulationResult): ImageData {
  const N = result.textureSize;
  const img = new ImageData(N, N);
  const field = result.densityField;
  let max = 1e-6;
  for (let k = 0; k < field.length; k++) max = Math.max(max, field[k]);
  for (let k = 0; k < field.length; k++) {
    const t = field[k] / max;
    const [r, g, b] = turboRamp(Math.pow(t, 0.8));
    const o = k * 4;
    img.data[o] = r;
    img.data[o + 1] = g;
    img.data[o + 2] = b;
    img.data[o + 3] = 255;
  }
  return img;
}

/** ImageData → 已上传的 WebGL2 纹理 */
export function uploadTexture(gl: WebGL2RenderingContext, image: ImageData): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('创建 WebGL 纹理失败');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
