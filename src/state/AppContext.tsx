/**
 * 全局应用状态
 * - 琴档案、当前选中琴、比对照片均来自 IndexedDB
 * - 推演结果按参数指纹缓存:同参数同种子直接复用,保证既快又一致
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ComparisonPhoto, QinRecord, SimulationResult } from '../types';
import { db } from '../storage/db';
import { fingerprintOf, simulate } from '../simulation/crackGrowth';
import { buildSeedPhotos, buildSeedQins } from '../data/seedData';

interface AppState {
  qins: QinRecord[];
  loading: boolean;
  selectedId: string | null;
  selected: QinRecord | null;
  photos: ComparisonPhoto[];
  /** 缓存的推演结果(按指纹) */
  getSimulation: (qin: QinRecord) => SimulationResult;
  selectQin: (id: string | null) => void;
  saveQin: (qin: QinRecord) => Promise<void>;
  removeQin: (id: string) => Promise<void>;
  duplicateQin: (id: string) => Promise<void>;
  addPhoto: (photo: ComparisonPhoto) => Promise<void>;
  removePhoto: (id: string) => Promise<void>;
  /** 重新载入(种子数据重置等) */
  reload: () => Promise<void>;
  ensureSeed: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [qins, setQins] = useState<QinRecord[]>([]);
  const [photos, setPhotos] = useState<ComparisonPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, SimulationResult>>(new Map());

  const reload = useCallback(async () => {
    const list = await db.listQins();
    setQins(list);
    setPhotos(await db.listPhotos());
    setLoading(false);
    setSelectedId((cur) => cur ?? list[0]?.id ?? null);
  }, []);

  const ensureSeed = useCallback(async () => {
    const list = await db.listQins();
    if (list.length === 0) {
      const seeds = buildSeedQins();
      for (const q of seeds) await db.putQin(q);
      const seedPhotos = buildSeedPhotos(seeds);
      for (const p of seedPhotos) await db.putPhoto(p);
      await reload();
    }
  }, [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selected = useMemo(() => qins.find((q) => q.id === selectedId) ?? null, [qins, selectedId]);

  const getSimulation = useCallback((qin: QinRecord): SimulationResult => {
    const fp = fingerprintOf(qin.aging);
    const cache = cacheRef.current;
    const hit = cache.get(fp);
    if (hit) return hit;
    const result = simulate(qin.aging);
    cache.set(fp, result);
    return result;
  }, []);

  const saveQin = useCallback(
    async (qin: QinRecord) => {
      const updated: QinRecord = { ...qin, updatedAt: Date.now() };
      await db.putQin(updated);
      await reload();
      setSelectedId(updated.id);
    },
    [reload],
  );

  const removeQin = useCallback(
    async (id: string) => {
      await db.deleteQin(id);
      await reload();
    },
    [reload],
  );

  const duplicateQin = useCallback(
    async (id: string) => {
      await db.duplicateQin(id);
      await reload();
    },
    [reload],
  );

  const addPhoto = useCallback(
    async (photo: ComparisonPhoto) => {
      await db.putPhoto(photo);
      setPhotos(await db.listPhotos());
    },
    [],
  );

  const removePhoto = useCallback(async (id: string) => {
    await db.deletePhoto(id);
    setPhotos(await db.listPhotos());
  }, []);

  const value: AppState = {
    qins,
    loading,
    selectedId,
    selected,
    photos,
    getSimulation,
    selectQin: setSelectedId,
    saveQin,
    removeQin,
    duplicateQin,
    addPhoto,
    removePhoto,
    reload,
    ensureSeed,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用');
  return ctx;
}
