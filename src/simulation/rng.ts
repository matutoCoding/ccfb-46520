/**
 * 确定性随机数(PRNG)
 *
 * 原则:
 * 1. 全系统所有"随机"都只能来自本模块,禁止 Math.random() 进入推演链路。
 * 2. mulberry32:32 位状态,周期 2^32,速度快,跨平台位运算结果一致。
 * 3. 任意整数种子先经 splitmix64 风格哈希充分混合,避免相邻种子结果相似。
 */

/** 32 位整数哈希(FNV 变体 + 雪崩混合),把任意整数种子打散 */
export function hashSeed(seed: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32 PRNG 工厂 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = hashSeed(seed);
  }

  /** [0, 1) 双精度浮点 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max) 浮点 */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** [min, max] 闭区间整数 */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 按概率返回布尔 */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** 均值 mean、标准差 sd 的正态分布(Box–Muller,确定性) */
  gaussian(mean = 0, sd = 1): number {
    // next() 可能为 0,用极小值钳制保证 log 有限
    const u = Math.max(this.next(), 1e-12);
    const v = this.next();
    const mag = Math.sqrt(-2 * Math.log(u));
    return mean + mag * Math.cos(2 * Math.PI * v) * sd;
  }

  /** 从数组中确定性取一个元素 */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Fisher–Yates 洗牌(原地,确定性) */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** 派生一个独立子流(命名空间隔离,保证模块间不互相消耗序列) */
  branch(salt: number): Rng {
    // splitmix 风格混合 state 与 salt
    let z = (this.state + Math.imul(salt | 0, 0x9e3779b9)) | 0;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return new Rng((z ^ (z >>> 16)) >>> 0);
  }
}

/** 便捷工厂 */
export function makeRng(seed: number): Rng {
  return new Rng(seed);
}
