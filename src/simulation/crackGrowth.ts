/**
 * 断纹生长与漆面老化推演(核心)
 *
 * 模型概述(参数化、确定性):
 * - 琴面离散为 N×N 网格(N = textureSize,2 的幂)。
 * - 每一年温湿度周期循环使漆灰层产生胀缩应力,应力随年份累积。
 * - 应力超过由漆灰配方(鹿角霜粒度、层厚)决定的临界值时,在网格上起裂。
 * - 四种断纹由各自的传播规则成形:
 *     蛇腹断:横向近平行、等距的长条裂纹(沿琴宽方向成段)
 *     流水断:纵向蜿蜒、顺木纹方向的曲线裂纹
 *     梅花断:以圆形萌核为中心的环状+放射短纹
 *     冰裂断:三叉交汇的多边形网络
 * - 漆面光泽下降、包浆增厚、磨损加剧均按年份确定性曲线演化。
 *
 * 性能:网格仅保存 byte/int 数组;100 年 × 256 网格在普通笔记本 < 10s。
 */

import type {
  AgingParams,
  CrackPattern,
  CrackSegment,
  FinishState,
  SimulationResult,
  YearSnapshot,
} from '../types';
import { Rng } from './rng';

/** 网格单元上的裂纹标记(位掩码) */
const NONE = 0;
const CRACK = 1;

interface SimContext {
  N: number;
  rng: Rng;
  /** 应力场 */
  stress: Float32Array;
  /** 裂纹标记场 */
  cracked: Uint8Array;
  /** 已存在裂纹的"释放"缓冲,避免紧邻重复起裂 */
  relief: Float32Array;
  segments: CrackSegment[];
  patternCounts: Record<CrackPattern, number>;
  /** 主导形态已占用的萌点/行,避免被 cracked 场提前误判而停长 */
  occupied: Set<number>;
}

const PATTERNS: CrackPattern[] = ['snake-belly', 'flowing-water', 'plum-blossom', 'ice-crack'];

function emptyPatternCounts(): Record<CrackPattern, number> {
  return { 'snake-belly': 0, 'flowing-water': 0, 'plum-blossom': 0, 'ice-crack': 0 };
}

/** 配方 → 临界断裂应力(粒度越粗、层越厚越易裂) */
function fractureThreshold(params: AgingParams): number {
  const layers = params.layers.length ? params.layers : [{ gritMesh: 80, thicknessMm: 1.5, id: 'default' }];
  const avgGrit = layers.reduce((s, l) => s + l.gritMesh, 0) / layers.length;
  const totalThick = layers.reduce((s, l) => s + l.thicknessMm, 0);
  // 粒度目数小(颗粒粗)-> 阈值低;层厚厚 -> 阈值低
  const gritFactor = 0.55 + (avgGrit / 200) * 0.9; // 粗粒 ~0.63,细粒 ~1.45
  const thickFactor = 1.35 - Math.min(totalThick, 6) * 0.12; // 越厚越易裂
  return Math.max(0.35, gritFactor * thickFactor) / params.crackSensitivity;
}

/** 环境年循环 → 该年施加的应力幅 */
function annualStressAmplitude(params: AgingParams): number {
  const c = params.climate;
  const tempStress = (c.tempAmplitudeC / 30) * 0.09;
  const humStress = (c.humidityAmplitude / 40) * 0.11;
  const meanHumPenalty = (Math.abs(c.meanHumidity - 55) / 55) * 0.03;
  return 0.05 + tempStress + humStress + meanHumPenalty;
}

const idx = (N: number, x: number, y: number) => y * N + x;
const inBounds = (N: number, x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

/** 在网格上沿直线/折线"凿"出裂纹,返回经过的像素点 */
function carvePath(
  ctx: SimContext,
  path: [number, number][],
  bornYear: number,
  width: number,
  depth: number,
  pattern: CrackPattern,
): number {
  const { N, cracked, relief } = ctx;
  const filled: [number, number][] = [];
  let lengthPx = 0;
  const r = Math.max(0, Math.round(width / 2));

  for (let i = 0; i < path.length - 1; i++) {
    const [x0, y0] = path[i];
    const [x1, y1] = path[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    let prev: [number, number] | null = null;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          const px = cx + ox;
          const py = cy + oy;
          if (!inBounds(N, px, py)) continue;
          const k = idx(N, px, py);
          if (cracked[k] === NONE) {
            cracked[k] = CRACK;
            filled.push([px, py]);
          }
          relief[k] = 1.0; // 应力释放
        }
      }
      if (prev) lengthPx += Math.hypot(cx - prev[0], cy - prev[1]);
      prev = [cx, cy];
    }
  }

  if (filled.length > 0) {
    ctx.segments.push({ points: filled, bornYear, width, depth, pattern });
    ctx.patternCounts[pattern]++;
  }
  return lengthPx;
}

/** 蛇腹断:横向近平行长条,略带波浪,等距排布 */
function growSnakeBelly(ctx: SimContext, N: number, rng: Rng, year: number, threshold: number): number {
  let grown = 0;
  const spacing = Math.round(N / 9); // 约 8~9 条主纹
  for (let y = spacing; y < N; y += spacing) {
    const rowK = idx(N, N >> 1, y);
    // 用主导形态自己的占位集合判断,而非全局 cracked
    if (ctx.occupied.has(rowK)) continue;
    if (ctx.stress[rowK] < threshold * rng.range(0.85, 1.1)) continue;
    const wobble = rng.range(2, 5);
    const phase = rng.range(0, Math.PI * 2);
    const path: [number, number][] = [];
    const margin = Math.round(N * 0.06);
    for (let x = margin; x < N - margin; x += 4) {
      const yy = y + Math.sin(x / (N / 6) + phase) * wobble + rng.range(-0.6, 0.6);
      path.push([x, Math.round(yy)]);
    }
    grown += carvePath(ctx, path, year, rng.range(1.2, 2.2), rng.range(0.55, 0.9), 'snake-belly');
    ctx.occupied.add(rowK);
  }

  // 中后期在主纹行间持续补平行细纹(老琴蛇腹断常呈"大间小"疏密排布)
  if (year >= 20) {
    const extraRows = Math.min(3, 1 + Math.floor((year - 20) / 30));
    for (let e = 0; e < extraRows; e++) {
      const y2 = Math.round(rng.range(N * 0.12, N * 0.88));
      const k2 = idx(N, N >> 1, y2);
      if (ctx.occupied.has(k2)) continue;
      if (ctx.stress[k2] < threshold * 1.05) continue;
      const margin = Math.round(N * 0.08);
      const sub: [number, number][] = [];
      const phase2 = rng.range(0, Math.PI * 2);
      for (let x = margin; x < N - margin; x += 4) {
        sub.push([x, Math.round(y2 + Math.sin(x / (N / 5) + phase2) * 2.5)]);
      }
      grown += carvePath(ctx, sub, year, rng.range(0.7, 1.2), rng.range(0.35, 0.6), 'snake-belly');
      ctx.occupied.add(k2);
    }
  }
  return grown;
}

/** 流水断:纵向蜿蜒曲线,顺琴长方向,分叉少 */
function growFlowingWater(ctx: SimContext, N: number, rng: Rng, year: number, threshold: number): number {
  let grown = 0;
  // 随年份增加可发育的水纹条数,保持主导地位
  const count = Math.min(12, 4 + Math.floor(year / 12) + Math.floor(rng.next() * 2));
  for (let i = 0; i < count; i++) {
    const startX = Math.round(((i + 0.5) / count) * N * 0.8 + N * 0.1 + rng.range(-6, 6));
    const startK = idx(N, startX, N - 2);
    if (ctx.occupied.has(startK)) continue;
    if (ctx.stress[startK] < threshold * rng.range(0.8, 1.05)) continue;
    const path: [number, number][] = [];
    let x = startX;
    const margin = Math.round(N * 0.08);
    for (let y = N - margin; y > margin; y -= 4) {
      x += rng.gaussian(0, 2.2);
      x = Math.max(4, Math.min(N - 5, x));
      path.push([Math.round(x), y]);
    }
    grown += carvePath(ctx, path, year, rng.range(1, 1.8), rng.range(0.45, 0.8), 'flowing-water');
    ctx.occupied.add(startK);
  }
  return grown;
}

/** 梅花断:环形萌核 + 内部放射短纹 */
function growPlumBlossom(ctx: SimContext, N: number, rng: Rng, year: number, threshold: number): number {
  let grown = 0;
  // 萌核数量随年份累积
  const targetNuclei = Math.min(14, 2 + Math.floor(year / 10));
  let attemptsThisYear = 0;
  while (ctx.patternCounts['plum-blossom'] < targetNuclei * 4 && attemptsThisYear < 3) {
    attemptsThisYear++;
    const cx = Math.round(rng.range(N * 0.15, N * 0.85));
    const cy = Math.round(rng.range(N * 0.15, N * 0.85));
    const k = idx(N, cx, cy);
    if (ctx.occupied.has(k)) continue;
    if (ctx.relief[k] > 0.5 || ctx.stress[k] < threshold * rng.range(0.9, 1.15)) continue;
    const radius = rng.range(N * 0.05, N * 0.1);
    // 圆环(多边形逼近)
    const ring: [number, number][] = [];
    const sides = 14;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const rr = radius * (1 + rng.range(-0.12, 0.12));
      ring.push([Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr)]);
    }
    grown += carvePath(ctx, ring, year, rng.range(1, 1.6), rng.range(0.5, 0.75), 'plum-blossom');
    // 放射短纹 3~5 条
    const rays = rng.int(3, 5);
    for (let rI = 0; rI < rays; rI++) {
      const a = rng.range(0, Math.PI * 2);
      const len = radius * rng.range(0.4, 0.8);
      const ray: [number, number][] = [
        [cx, cy],
        [Math.round(cx + Math.cos(a) * len), Math.round(cy + Math.sin(a) * len)],
      ];
      grown += carvePath(ctx, ray, year, rng.range(0.8, 1.3), rng.range(0.4, 0.65), 'plum-blossom');
    }
    ctx.occupied.add(k);
    break;
  }
  return grown;
}

/** 冰裂断:从随机萌点做三叉(Y 形)扩展,互相衔接成多边形网络 */
function growIceCrack(ctx: SimContext, N: number, rng: Rng, year: number, threshold: number): number {
  let grown = 0;
  // 萌点随年份增加,保证网络持续铺开
  const targetSeeds = Math.min(16, 3 + Math.floor(year / 8));
  let made = 0;
  let attempts = 0;
  while (made < Math.max(1, targetSeeds - Math.floor(ctx.patternCounts['ice-crack'] / 4)) && attempts < 4) {
    attempts++;
    const sx = Math.round(rng.range(N * 0.12, N * 0.88));
    const sy = Math.round(rng.range(N * 0.12, N * 0.88));
    const k = idx(N, sx, sy);
    if (ctx.occupied.has(k)) continue;
    if (ctx.relief[k] > 0.6 || ctx.stress[k] < threshold * rng.range(0.85, 1.1)) continue;
    const baseAngle = rng.range(0, Math.PI * 2);
    const branchLen = rng.range(N * 0.08, N * 0.16);
    for (let b = 0; b < 3; b++) {
      const a = baseAngle + (b / 3) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const mid: [number, number] = [
        Math.round(sx + Math.cos(a) * branchLen * 0.5 + rng.range(-2, 2)),
        Math.round(sy + Math.sin(a) * branchLen * 0.5 + rng.range(-2, 2)),
      ];
      const end: [number, number] = [
        Math.round(sx + Math.cos(a) * branchLen),
        Math.round(sy + Math.sin(a) * branchLen),
      ];
      grown += carvePath(ctx, [[sx, sy], mid, end], year, rng.range(0.9, 1.5), rng.range(0.5, 0.8), 'ice-crack');
      // 二级分叉
      if (rng.chance(0.6)) {
        const a2 = a + rng.pick([1, -1]) * rng.range(0.5, 0.9);
        const len2 = branchLen * rng.range(0.4, 0.7);
        grown += carvePath(
          ctx,
          [
            end,
            [
              Math.round(end[0] + Math.cos(a2) * len2),
              Math.round(end[1] + Math.sin(a2) * len2),
            ],
          ],
          year,
          rng.range(0.7, 1.2),
          rng.range(0.4, 0.65),
          'ice-crack',
        );
      }
    }
    ctx.occupied.add(k);
    made++;
  }
  return grown;
}

/** 漆面老化曲线(确定性,按年份) */
export function finishAtYear(year: number, totalYears: number): FinishState {
  const t = totalYears <= 0 ? 0 : Math.min(1, year / totalYears);
  // 光泽:新漆高光泽,随年下降并在老期趋稳(指数衰减)
  const gloss = 0.92 * Math.exp(-2.1 * t) + 0.08;
  // 包浆:逐年累积,渐近 1
  const patina = 1 - Math.exp(-1.6 * t);
  // 磨损:缓增,晚年加快
  const wear = Math.min(1, 0.05 + 0.7 * t * t + 0.1 * t);
  // 漆色老化(褪光偏暖)
  const colorAging = Math.min(1, 0.85 * (1 - Math.exp(-1.2 * t)));
  return { gloss, patina, wear, colorAging };
}

/** 计算参数指纹(参与一致性自检与结果缓存) */
export function fingerprintOf(params: AgingParams): string {
  const core = {
    seed: params.seed,
    years: params.years,
    textureSize: params.textureSize,
    dominantPattern: params.dominantPattern,
    crackSensitivity: params.crackSensitivity,
    climate: params.climate,
    layers: params.layers.map((l) => `${l.gritMesh}/${l.thicknessMm}`).join('|'),
  };
  return JSON.stringify(core);
}

const GROWERS: Record<CrackPattern, (c: SimContext, n: number, r: Rng, y: number, th: number) => number> = {
  'snake-belly': growSnakeBelly,
  'flowing-water': growFlowingWater,
  'plum-blossom': growPlumBlossom,
  'ice-crack': growIceCrack,
};

/**
 * 执行完整推演。
 * 同一 (params) 每次调用得到逐字节一致的 segments/snapshots。
 */
export function simulate(params: AgingParams): SimulationResult {
  const t0 = now();
  const N = params.textureSize;
  const rng = new Rng(params.seed);
  const total = N * N;

  const ctx: SimContext = {
    N,
    rng,
    stress: new Float32Array(total),
    cracked: new Uint8Array(total),
    relief: new Float32Array(total),
    segments: [],
    patternCounts: emptyPatternCounts(),
    occupied: new Set<number>(),
  };

  const threshold = fractureThreshold(params);
  const amplitude = annualStressAmplitude(params);
  const snapshots: YearSnapshot[] = [];
  let totalLength = 0;

  // 每年:应力累积 → 释放衰减 → 起裂传播
  for (let year = 1; year <= params.years; year++) {
    const yearRng = rng.branch(0x51a7 + year);
    for (let k = 0; k < total; k++) {
      // 应力释放场逐年回落,但已有裂纹处保持低值
      ctx.relief[k] *= 0.82;
      const cyclic = amplitude * (0.75 + 0.5 * yearRng.next());
      ctx.stress[k] = ctx.stress[k] + cyclic * (1 - ctx.relief[k] * 0.9);
      // 应力松弛(极慢)
      ctx.stress[k] *= 0.985;
    }

    // 主导形态每年优先发育;伴生断纹(混合断)仅在 25 年后低频、高阈值出现,
    // 且总量被钳制,保证主导形态始终占多数。
    const grown = GROWERS[params.dominantPattern](ctx, N, yearRng.branch(1), year, threshold);
    totalLength += grown;
    if (year >= 25) {
      for (const p of PATTERNS) {
        if (p === params.dominantPattern) continue;
        const companionCount = ctx.patternCounts[p];
        const dominantCount = ctx.patternCounts[params.dominantPattern];
        // 单一伴生形态不超过主导形态的 12%,保证主导占比
        if (companionCount >= dominantCount * 0.12) continue;
        if (yearRng.chance(0.04)) {
          totalLength += GROWERS[p](ctx, N, yearRng.branch(p.length + 2), year, threshold * 1.35);
        }
      }
    }

    const f = finishAtYear(year, params.years);
    snapshots.push({
      year,
      totalLength: Math.round(totalLength * 10) / 10,
      segmentCount: ctx.segments.length,
      patternCounts: { ...ctx.patternCounts },
      ...f,
    });
  }

  // 密度场:对裂纹标记做距离扩散,生成连续分布图
  const densityField = buildDensityField(ctx.cracked, N);

  return {
    fingerprint: fingerprintOf(params),
    seed: params.seed,
    years: params.years,
    textureSize: N,
    segments: ctx.segments,
    snapshots,
    elapsedMs: now() - t0,
    densityField,
    finish: finishAtYear(params.years, params.years),
  };
}

/** 裂纹密度场:多遍邻域扩散,得到平滑 0~1 分布 */
function buildDensityField(cracked: Uint8Array, N: number): Float32Array {
  let field = new Float32Array(N * N);
  for (let k = 0; k < field.length; k++) field[k] = cracked[k] === CRACK ? 1 : 0;
  const passes = 6;
  for (let p = 0; p < passes; p++) {
    const next = new Float32Array(field.length);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const k = y * N + x;
        let sum = field[k] * 2;
        let cnt = 2;
        if (x > 0) { sum += field[k - 1]; cnt++; }
        if (x < N - 1) { sum += field[k + 1]; cnt++; }
        if (y > 0) { sum += field[k - N]; cnt++; }
        if (y < N - 1) { sum += field[k + N]; cnt++; }
        next[k] = sum / cnt;
      }
    }
    field = next;
  }
  return field;
}

/** 取截至指定年份已形成的裂纹段(时间轴用) */
export function segmentsUpTo(result: SimulationResult, year: number): CrackSegment[] {
  return result.segments.filter((s) => s.bornYear <= year);
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
