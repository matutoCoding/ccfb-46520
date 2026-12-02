/**
 * 测试数据生成器
 *
 * 造 5 张琴(仲尼/伏羲 × 不同年代/木料/断纹),
 * 并为老琴程序化生成"照片":用 2D canvas 绘制琴体轮廓 + 老化底色 + 断纹,
 * 全程使用确定性 RNG,同一琴每次生成的照片一致。
 */

import type { ComparisonPhoto, QinRecord, QinStyle, CrackPattern } from '../types';
import { Rng } from '../simulation/rng';
import { defaultAging, defaultBody } from './defaults';

interface SeedSpec {
  name: string;
  style: QinStyle;
  yearMade: number;
  wood: string;
  pattern: CrackPattern;
  seed: number;
  years: number;
  notes: string;
  arch: number;
}

const SPECS: SeedSpec[] = [
  { name: '松石间意(仿唐)', style: 'zhongni', yearMade: 750, wood: '桐木', pattern: 'snake-belly', seed: 10101, years: 120, notes: '唐代风格仲尼式,小蛇腹断,黑漆温润。', arch: 0.6 },
  { name: '九霄环佩(仿唐)', style: 'fuxi', yearMade: 756, wood: '杉木', pattern: 'ice-crack', seed: 20202, years: 130, notes: '伏羲式,冰裂断兼梅花,栗壳色漆。', arch: 0.68 },
  { name: '海月清辉(仿宋)', style: 'zhongni', yearMade: 1120, wood: '桐木', pattern: 'flowing-water', seed: 30303, years: 90, notes: '宋代仲尼式,流水断,线条修长。', arch: 0.5 },
  { name: '万壑松(仿明)', style: 'fuxi', yearMade: 1402, wood: '梓木', pattern: 'plum-blossom', seed: 40404, years: 80, notes: '明代伏羲式,梅花断圆核清晰。', arch: 0.58 },
  { name: '新制仲尼·试音', style: 'zhongni', yearMade: 2019, wood: '老桐木', pattern: 'snake-belly', seed: 50505, years: 100, notes: '当代新琴,用于推演百年后开纹。', arch: 0.52 },
];

export function buildSeedQins(): QinRecord[] {
  const now = Date.now();
  return SPECS.map((s, i) => {
    const body = defaultBody(s.style);
    body.archHeight = s.arch;
    const aging = defaultAging(s.seed, s.pattern);
    aging.years = s.years;
    aging.textureSize = 256;
    if (s.pattern === 'ice-crack') aging.crackSensitivity = 1.2;
    if (s.pattern === 'plum-blossom') aging.crackSensitivity = 0.95;
    return {
      id: crypto.randomUUID(),
      name: s.name,
      style: s.style,
      yearMade: s.yearMade,
      wood: s.wood,
      notes: s.notes,
      body,
      aging,
      createdAt: now + i,
      updatedAt: now + i,
    };
  });
}

/** 程序化"老琴照片":确定性 canvas 绘图,返回 dataURL */
export function synthesizePhoto(qin: QinRecord, width = 640, height = 900): string {
  const rng = new Rng(qin.aging.seed ^ 0x9e37);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // 背景:做旧宣纸色
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#d8cfbc');
  bg.addColorStop(1, '#b8ad97');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  // 纸张噪点
  for (let i = 0; i < 4000; i++) {
    const x = rng.int(0, width - 1);
    const y = rng.int(0, height - 1);
    const v = rng.int(0, 40);
    ctx.fillStyle = `rgba(${90 + v},${80 + v},${60 + v},0.08)`;
    ctx.fillRect(x, y, 1, 1);
  }

  // 琴体轮廓(俯视,纵向)
  const cx = width / 2;
  const top = height * 0.08;
  const bottom = height * 0.92;
  const qlen = bottom - top;
  const maxHalfW = width * 0.2;

  ctx.beginPath();
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0=尾 1=头
    const y = bottom - t * qlen;
    const hw = photoHalfWidth(qin.style, t) * maxHalfW;
    if (i === 0) ctx.moveTo(cx - hw, y);
    else ctx.lineTo(cx - hw, y);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const y = bottom - t * qlen;
    const hw = photoHalfWidth(qin.style, t) * maxHalfW;
    ctx.lineTo(cx + hw, y);
  }
  ctx.closePath();

  // 漆色:随年代做旧
  const age = Math.min(1, qin.aging.years / 120);
  const r = Math.round(18 + age * 40);
  const g = Math.round(8 + age * 22);
  const b = Math.round(6 + age * 10);
  const lacGrad = ctx.createLinearGradient(cx - maxHalfW, 0, cx + maxHalfW, 0);
  lacGrad.addColorStop(0, `rgb(${r * 0.6},${g * 0.6},${b * 0.6})`);
  lacGrad.addColorStop(0.5, `rgb(${r},${g},${b})`);
  lacGrad.addColorStop(1, `rgb(${r * 0.6},${g * 0.6},${b * 0.6})`);
  ctx.fillStyle = lacGrad;
  ctx.fill();

  // 包浆高光
  ctx.save();
  ctx.clip();
  const sheen = ctx.createRadialGradient(cx, height * 0.4, 10, cx, height * 0.4, qlen * 0.5);
  sheen.addColorStop(0, `rgba(255,230,180,${0.12 + (1 - age) * 0.15})`);
  sheen.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  // 断纹(确定性,按主导形态)
  drawPhotoCracks(ctx, rng, qin, cx, top, qlen, maxHalfW, age);

  // 磨损:边缘掉漆
  ctx.strokeStyle = `rgba(120,95,60,${0.25 + age * 0.3})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // 照片暗角
  const vig = ctx.createRadialGradient(cx, height / 2, height * 0.3, cx, height / 2, height * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(20,15,5,0.35)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas.toDataURL('image/png');
}

function photoHalfWidth(style: QinStyle, t: number): number {
  let w = 0.78 + 0.22 * t;
  if (style === 'zhongni') {
    w *= 1 - 0.26 * bump(t, 0.82, 0.05);
    w *= 1 - 0.28 * bump(t, 0.37, 0.05);
    w *= 1 + 0.1 * bump(t, 0.68, 0.05);
  } else {
    w *= 1 - 0.24 * bump(t, 0.42, 0.04);
    w *= 1 - 0.2 * bump(t, 0.3, 0.04);
    w *= 1 - 0.16 * bump(t, 0.8, 0.06);
  }
  return Math.max(0.45, w);
}

function bump(t: number, c: number, s: number): number {
  const d = (t - c) / s;
  return Math.exp(-0.5 * d * d);
}

function drawPhotoCracks(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  qin: QinRecord,
  cx: number,
  top: number,
  qlen: number,
  maxHalfW: number,
  age: number,
) {
  const p = qin.aging.dominantPattern;
  ctx.strokeStyle = `rgba(5,3,2,${0.55 + age * 0.3})`;
  ctx.lineCap = 'round';

  if (p === 'snake-belly') {
    const n = 9;
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      const y = top + (1 - t) * qlen;
      const hw = photoHalfWidth(qin.style, t) * maxHalfW * 0.9;
      ctx.lineWidth = rng.range(1, 2.4);
      ctx.beginPath();
      ctx.moveTo(cx - hw, y);
      for (let x = -hw; x <= hw; x += 12) {
        ctx.lineTo(cx + x, y + Math.sin(x / 30 + rng.range(0, 3)) * 3);
      }
      ctx.stroke();
    }
  } else if (p === 'flowing-water') {
    for (let i = 0; i < 7; i++) {
      let x = cx + rng.range(-maxHalfW * 0.6, maxHalfW * 0.6);
      ctx.lineWidth = rng.range(1, 2);
      ctx.beginPath();
      ctx.moveTo(x, top + qlen * 0.92);
      for (let y = top + qlen * 0.92; y > top + qlen * 0.08; y -= 14) {
        x += rng.gaussian(0, 4);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (p === 'plum-blossom') {
    for (let n = 0; n < 6; n++) {
      const px = cx + rng.range(-maxHalfW * 0.5, maxHalfW * 0.5);
      const py = rng.range(top + qlen * 0.2, top + qlen * 0.8);
      const rad = rng.range(14, 26);
      ctx.lineWidth = rng.range(1, 1.8);
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.4) {
        const rr = rad * (1 + rng.range(-0.15, 0.15));
        const xx = px + Math.cos(a) * rr;
        const yy = py + Math.sin(a) * rr;
        if (a === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
  } else {
    // ice-crack:Y 形网络
    for (let n = 0; n < 10; n++) {
      const sx = cx + rng.range(-maxHalfW * 0.6, maxHalfW * 0.6);
      const sy = rng.range(top + qlen * 0.15, top + qlen * 0.85);
      const base = rng.range(0, Math.PI * 2);
      ctx.lineWidth = rng.range(0.8, 1.8);
      for (let b = 0; b < 3; b++) {
        const a = base + (b / 3) * Math.PI * 2;
        const len = rng.range(20, 45);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len);
        ctx.stroke();
      }
    }
  }
}

/** 为每张老琴造一张照片(新琴不造) */
export function buildSeedPhotos(qins: QinRecord[]): ComparisonPhoto[] {
  const now = Date.now();
  return qins
    .filter((q) => q.yearMade < 1900)
    .map((q, i) => ({
      id: crypto.randomUUID(),
      qinId: q.id,
      name: q.name + ' · 存档照片',
      dataUrl: synthesizePhoto(q),
      ageAtPhoto: q.aging.years,
      createdAt: now + i,
    }));
}
