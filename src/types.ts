/**
 * 古琴断纹推演系统 —— 核心领域类型
 * 所有推演均为纯函数:(参数, 种子) -> 完全一致的结果
 */

/** 琴式 */
export type QinStyle = 'zhongni' | 'fuxi';

/** 断纹形态 */
export type CrackPattern = 'snake-belly' | 'flowing-water' | 'plum-blossom' | 'ice-crack';

export const CRACK_PATTERN_LABEL: Record<CrackPattern, string> = {
  'snake-belly': '蛇腹断',
  'flowing-water': '流水断',
  'plum-blossom': '梅花断',
  'ice-crack': '冰裂断',
};

/** 漆灰层(鹿角霜) */
export interface LacquerLayer {
  id: string;
  /** 鹿角霜粒度,目数(数字越大颗粒越细),常见 40~200 */
  gritMesh: number;
  /** 层厚,毫米 */
  thicknessMm: number;
}

/** 琴体造型参数 */
export interface BodyParams {
  style: QinStyle;
  /** 全长,厘米(常见 120~125) */
  lengthCm: number;
  /** 有效弦长/隐间比例 0.6~0.8 */
  stringRatio: number;
  /** 面板弧度,0(平板)~1(高拱) */
  archHeight: number;
  /** 额宽比例 */
  headWidthRatio: number;
  /** 尾宽比例 */
  tailWidthRatio: number;
}

/** 温湿度循环环境参数(年化) */
export interface ClimateParams {
  /** 年均温度 ℃ */
  meanTempC: number;
  /** 温度年较差(冬夏波动幅度)℃ */
  tempAmplitudeC: number;
  /** 年均相对湿度 % */
  meanHumidity: number;
  /** 湿度年波动幅度 % */
  humidityAmplitude: number;
}

/** 老化推演参数 */
export interface AgingParams {
  /** 推演年数 */
  years: number;
  /** 随机种子(同参数同种子 => 同结果) */
  seed: number;
  /** 主导断纹形态 */
  dominantPattern: CrackPattern;
  /** 环境 */
  climate: ClimateParams;
  /** 漆灰层(自下而上) */
  layers: LacquerLayer[];
  /** 裂纹敏感度系数 0.5~2 */
  crackSensitivity: number;
  /** 模拟网格分辨率(纹理像素边长,2 的幂) */
  textureSize: number;
}

/** 琴档案 */
export interface QinRecord {
  id: string;
  name: string;
  /** 琴式 */
  style: QinStyle;
  /** 年代(公元纪年,如 750 表示唐代;新琴用建造年份如 2019) */
  yearMade: number;
  /** 木料 */
  wood: string;
  /** 备注 */
  notes: string;
  body: BodyParams;
  aging: AgingParams;
  createdAt: number;
  updatedAt: number;
}

/** 单条裂纹段(最终落在网格上的像素折线) */
export interface CrackSegment {
  /** 像素坐标点列 */
  points: [number, number][];
  /** 形成年份 */
  bornYear: number;
  /** 裂纹宽度(像素) */
  width: number;
  /** 深度 0~1(贯穿灰胎程度) */
  depth: number;
  pattern: CrackPattern;
}

/** 单年快照(轻量,用于时间轴) */
export interface YearSnapshot {
  year: number;
  /** 截至该年的裂纹总长度(像素) */
  totalLength: number;
  /** 截至该年的裂纹段数量 */
  segmentCount: number;
  /** 各形态裂纹数量 */
  patternCounts: Record<CrackPattern, number>;
  /** 漆面光泽 0~1 */
  gloss: number;
  /** 包浆厚度 0~1 */
  patina: number;
  /** 磨损程度 0~1 */
  wear: number;
  /** 漆色老化偏移 0~1 */
  colorAging: number;
}

/** 完整推演结果 */
export interface SimulationResult {
  /** 输入参数的指纹,用于一致性校验 */
  fingerprint: string;
  seed: number;
  years: number;
  textureSize: number;
  segments: CrackSegment[];
  snapshots: YearSnapshot[];
  /** 推演耗时(毫秒) */
  elapsedMs: number;
  /** 网格上的裂纹密度场(0=无裂纹),用于分布图导出 */
  densityField: Float32Array;
  /** 漆色最终状态 */
  finish: FinishState;
}

/** 漆面状态(可按年份插值) */
export interface FinishState {
  gloss: number;
  patina: number;
  wear: number;
  colorAging: number;
}

/** 比对照片 */
export interface ComparisonPhoto {
  id: string;
  qinId: string;
  name: string;
  /** dataURL */
  dataUrl: string;
  /** 拍摄时琴龄(未知为 null) */
  ageAtPhoto: number | null;
  createdAt: number;
}

/** IndexedDB 库名与对象仓 */
export const DB_NAME = 'guqin-crack-sim';
export const DB_VERSION = 1;
export const STORE_QIN = 'qins';
export const STORE_PHOTO = 'photos';
