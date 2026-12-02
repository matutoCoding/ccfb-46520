/** 默认参数与新档案工厂 */

import type { AgingParams, BodyParams, QinRecord, QinStyle, CrackPattern } from '../types';

export function defaultBody(style: QinStyle = 'zhongni'): BodyParams {
  return {
    style,
    lengthCm: 122,
    stringRatio: 0.7,
    archHeight: 0.55,
    headWidthRatio: 1.05,
    tailWidthRatio: 0.82,
  };
}

export function defaultAging(seed = 20240001, pattern: CrackPattern = 'snake-belly'): AgingParams {
  return {
    years: 100,
    seed,
    dominantPattern: pattern,
    climate: {
      meanTempC: 16,
      tempAmplitudeC: 24,
      meanHumidity: 58,
      humidityAmplitude: 28,
    },
    layers: [
      { id: crypto.randomUUID(), gritMesh: 60, thicknessMm: 2.0 },
      { id: crypto.randomUUID(), gritMesh: 120, thicknessMm: 1.0 },
    ],
    crackSensitivity: 1.0,
    textureSize: 256,
  };
}

export function newQin(partial?: Partial<QinRecord>): QinRecord {
  const now = Date.now();
  const style = partial?.style ?? 'zhongni';
  return {
    id: crypto.randomUUID(),
    name: partial?.name ?? '未命名琴',
    style,
    yearMade: partial?.yearMade ?? new Date().getFullYear(),
    wood: partial?.wood ?? '桐木',
    notes: partial?.notes ?? '',
    body: partial?.body ?? defaultBody(style),
    aging: partial?.aging ?? defaultAging(),
    createdAt: now,
    updatedAt: now,
  };
}
