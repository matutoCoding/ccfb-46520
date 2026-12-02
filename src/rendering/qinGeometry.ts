/**
 * 琴体参数化建模
 *
 * 在归一化空间生成琴面网格:
 * - 琴长沿 +Y(头在 +Y,尾在 -Y),琴宽沿 X,弧高沿 Z。
 * - 仲尼式:琴颈、腰内收(额、颈、肩、腰、尾的经典比例)。
 * - 伏羲式:腰部做圆弧形波浪轮廓(区别于仲尼的直折线内收)。
 * - 面板弧度 archHeight 控制横截面拱形高度。
 *
 * 输出 interleaved 顶点(pos.xyz + uv.xy),供 WebGL2 直接上传。
 */

import type { BodyParams } from '../types';

export interface QinGeometry {
  vertices: Float32Array; // x,y,z,u,v 交错
  indices: Uint32Array;
  vertexCount: number;
  indexCount: number;
  /** 半长(归一化)=1,记录宽高比供相机使用 */
  aspect: number;
}

const SEG_U = 96; // 长向分段
const SEG_V = 24; // 宽向分段

/** 半宽轮廓函数:t 从尾(0)到头(1),返回该位置的半宽(归一化) */
function halfWidthProfile(style: BodyParams['style'], t: number, p: BodyParams): number {
  const head = p.headWidthRatio; // 头宽比例(相对基准)
  const tail = p.tailWidthRatio;
  const base = 0.32;
  // 基础:头略宽、尾略窄的柔和收分
  let w = base * (tail + (head - tail) * t);

  if (style === 'zhongni') {
    // 颈:靠近头部 t≈0.78~0.86 内收
    w *= 1 - 0.28 * bump(t, 0.82, 0.045);
    // 肩:颈后鼓起 t≈0.7
    w *= 1 + 0.12 * bump(t, 0.68, 0.05);
    // 腰:中下部 t≈0.32~0.42 内收
    w *= 1 - 0.3 * bump(t, 0.37, 0.05);
  } else {
    // 伏羲式:腰部双圆弧波浪
    w *= 1 - 0.26 * bump(t, 0.42, 0.04);
    w *= 1 - 0.22 * bump(t, 0.3, 0.04);
    w *= 1 + 0.1 * bump(t, 0.36, 0.03);
    // 颈部更圆润的浅收
    w *= 1 - 0.18 * bump(t, 0.8, 0.06);
  }
  return Math.max(0.08, w);
}

/** 平滑凸包(高斯形) */
function bump(t: number, center: number, sigma: number): number {
  const d = (t - center) / sigma;
  return Math.exp(-0.5 * d * d);
}

export function buildQinGeometry(params: BodyParams): QinGeometry {
  const vertCount = (SEG_U + 1) * (SEG_V + 1);
  const vertices = new Float32Array(vertCount * 5);
  const indices = new Uint32Array(SEG_U * SEG_V * 6);

  let vi = 0;
  for (let i = 0; i <= SEG_U; i++) {
    const t = i / SEG_U; // 0=尾,1=头
    const y = t * 2 - 1; // -1 ~ 1
    const halfW = halfWidthProfile(params.style, t, params);
    for (let j = 0; j <= SEG_V; j++) {
      const s = j / SEG_V; // 0=左边缘,1=右边缘
      const lateral = s * 2 - 1; // -1 ~ 1
      const x = lateral * halfW;
      // 横截面拱形:中央高、两侧低,弧度由 archHeight 控制
      const arch = params.archHeight * 0.22 * (1 - lateral * lateral);
      // 长向微妙的低头塌腰
      const longCurve = -0.03 * Math.sin(t * Math.PI);
      const z = arch + longCurve;
      // uv:u 沿宽,v 沿长(与裂纹纹理对齐,头在 v=1)
      const u = s;
      const v = t;
      vertices[vi++] = x;
      vertices[vi++] = y;
      vertices[vi++] = z;
      vertices[vi++] = u;
      vertices[vi++] = v;
    }
  }

  let ii = 0;
  const row = SEG_V + 1;
  for (let i = 0; i < SEG_U; i++) {
    for (let j = 0; j < SEG_V; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices[ii++] = a;
      indices[ii++] = c;
      indices[ii++] = b;
      indices[ii++] = b;
      indices[ii++] = c;
      indices[ii++] = d;
    }
  }

  return {
    vertices,
    indices,
    vertexCount: vertCount,
    indexCount: indices.length,
    aspect: 2 / (0.32 * Math.max(params.headWidthRatio, params.tailWidthRatio) * 2),
  };
}
