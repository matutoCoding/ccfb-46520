/**
 * 推演核心单元测试(node --test)
 * 只依赖纯 TS 逻辑(rng / crackGrowth),不触碰 DOM。
 * 用 tsx 即时编译 TS;若环境无 tsx 则测试脚本会提示安装。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng, hashSeed } from '../src/simulation/rng.ts';
import { simulate, finishAtYear, fingerprintOf } from '../src/simulation/crackGrowth.ts';
import { defaultAging } from '../src/data/defaults.ts';
import type { CrackPattern } from '../src/types.ts';

test('RNG: 同种子序列完全一致,不同种子不同', () => {
  const a = new Rng(12345);
  const b = new Rng(12345);
  const c = new Rng(12346);
  const seqA = Array.from({ length: 1000 }, () => a.next());
  const seqB = Array.from({ length: 1000 }, () => b.next());
  const seqC = Array.from({ length: 1000 }, () => c.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('RNG: hashSeed 相邻种子充分打散', () => {
  const h1 = hashSeed(1);
  const h2 = hashSeed(2);
  assert.notEqual(h1, h2);
  assert.ok(h1 >>> 0 === h1); // 无符号 32 位
});

test('RNG: gaussian 确定性且分布合理', () => {
  const a = new Rng(77);
  const b = new Rng(77);
  const ga = Array.from({ length: 500 }, () => a.gaussian(10, 2));
  const gb = Array.from({ length: 500 }, () => b.gaussian(10, 2));
  assert.deepEqual(ga, gb);
  const mean = ga.reduce((s, x) => s + x, 0) / ga.length;
  assert.ok(Math.abs(mean - 10) < 0.4, `均值应接近 10,实际 ${mean}`);
});

test('RNG: branch 子流独立且确定', () => {
  const r1 = new Rng(99);
  const r2 = new Rng(99);
  const sub1 = r1.branch(7);
  const sub2 = r2.branch(7);
  const s1 = Array.from({ length: 100 }, () => sub1.next());
  const s2 = Array.from({ length: 100 }, () => sub2.next());
  assert.deepEqual(s1, s2);
});

function agingFor(pattern: CrackPattern, years = 100, seed = 20240001) {
  const a = defaultAging(seed, pattern);
  a.years = years;
  a.textureSize = 256;
  return a;
}

test('推演: 同参数同种子结果逐点完全一致(核心硬指标)', () => {
  const params = agingFor('snake-belly');
  const r1 = simulate(params);
  const r2 = simulate(params);
  assert.equal(r1.fingerprint, r2.fingerprint);
  assert.equal(r1.segments.length, r2.segments.length);
  assert.deepEqual(
    r1.segments.map((s) => s.points),
    r2.segments.map((s) => s.points),
  );
  assert.deepEqual(
    r1.snapshots.map((s) => [s.year, s.segmentCount, s.totalLength, s.gloss]),
    r2.snapshots.map((s) => [s.year, s.segmentCount, s.totalLength, s.gloss]),
  );
});

test('推演: 改变种子产生不同断纹', () => {
  const p1 = agingFor('ice-crack', 100, 111);
  const p2 = agingFor('ice-crack', 100, 222);
  const r1 = simulate(p1);
  const r2 = simulate(p2);
  assert.notDeepEqual(
    r1.segments.map((s) => s.points),
    r2.segments.map((s) => s.points),
  );
});

test('推演: 四种断纹形态均能产出对应类型裂纹段', () => {
  const patterns: CrackPattern[] = ['snake-belly', 'flowing-water', 'plum-blossom', 'ice-crack'];
  for (const p of patterns) {
    const r = simulate(agingFor(p, 120, 303 + patterns.indexOf(p)));
    const ofPattern = r.segments.filter((s) => s.pattern === p);
    assert.ok(ofPattern.length > 0, `${p} 应至少产出 1 段,实际 0`);
    // 主导形态应占多数
    const ratio = ofPattern.length / r.segments.length;
    assert.ok(ratio > 0.4, `${p} 主导占比应 >40%,实际 ${(ratio * 100).toFixed(0)}%`);
  }
});

test('推演: 裂纹只增不减,年份快照单调', () => {
  const r = simulate(agingFor('flowing-water', 100));
  for (let i = 1; i < r.snapshots.length; i++) {
    assert.ok(r.snapshots[i].segmentCount >= r.snapshots[i - 1].segmentCount);
    assert.ok(r.snapshots[i].totalLength >= r.snapshots[i - 1].totalLength);
  }
  // 所有裂纹出生年份在合法区间
  assert.ok(r.segments.every((s) => s.bornYear >= 1 && s.bornYear <= 100));
});

test('推演: 密度场尺寸正确且数值在 0~1', () => {
  const r = simulate(agingFor('plum-blossom', 60));
  assert.equal(r.densityField.length, 256 * 256);
  let max = 0;
  for (const v of r.densityField) {
    assert.ok(v >= 0 && v <= 1);
    max = Math.max(max, v);
  }
  assert.ok(max > 0, '有裂纹时密度场最大值应 >0');
});

test('漆面: 光泽下降、包浆上升、磨损加剧的老化曲线', () => {
  const f0 = finishAtYear(0, 100);
  const f50 = finishAtYear(50, 100);
  const f100 = finishAtYear(100, 100);
  assert.ok(f0.gloss > f50.gloss && f50.gloss > f100.gloss);
  assert.ok(f0.patina < f50.patina && f50.patina < f100.patina);
  assert.ok(f0.wear < f50.wear && f50.wear < f100.wear);
  assert.ok(f100.colorAging > f0.colorAging);
});

test('性能: 100 年 × 256 网格推演在 10 秒内完成', () => {
  const r = simulate(agingFor('snake-belly', 100));
  assert.ok(r.elapsedMs < 10000, `耗时 ${r.elapsedMs}ms 超过 10000ms 预算`);
  assert.ok(r.segments.length > 0, '100 年应产生裂纹');
});

test('指纹: 参数变化导致指纹变化', () => {
  const base = agingFor('snake-belly');
  const changed = { ...base, seed: base.seed + 1 };
  assert.notEqual(fingerprintOf(base), fingerprintOf(changed));
});
