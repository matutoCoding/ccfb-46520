/** 页面 5:断纹比对 —— 上传老琴照片,与同年份推演画面并排比对 */

import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { QinCanvas, type QinCanvasHandle } from '../components/QinCanvas';
import { finishAtYear } from '../simulation/crackGrowth';
import type { ComparisonPhoto } from '../types';

export function ComparePage() {
  const { selected, photos, addPhoto, removePhoto, getSimulation } = useApp();
  const [year, setYear] = useState(0);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<QinCanvasHandle>(null);

  const qinPhotos = useMemo(
    () => photos.filter((p) => p.qinId === selected?.id),
    [photos, selected?.id],
  );

  const result = useMemo(() => (selected ? getSimulation(selected) : null), [selected, getSimulation]);
  const active = qinPhotos.find((p) => p.id === activePhotoId) ?? qinPhotos[0] ?? null;
  const finish = selected ? finishAtYear(year, selected.aging.years) : { gloss: 0.9, patina: 0, wear: 0, colorAging: 0 };

  if (!selected) {
    return <div className="empty-hint">请先在「琴档案」选择一张琴</div>;
  }

  function handleFiles(files: FileList | null) {
    if (!files || !selected) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const photo: ComparisonPhoto = {
          id: crypto.randomUUID(),
          qinId: selected.id,
          name: file.name.replace(/\.[^.]+$/, ''),
          dataUrl: String(reader.result),
          ageAtPhoto: null,
          createdAt: Date.now(),
        };
        void addPhoto(photo).then(() => setActivePhotoId(photo.id));
      };
      reader.readAsDataURL(file);
    });
  }

  return (
    <div>
      <h2 className="page-title">断纹比对 · {selected.name}</h2>

      <div className="timeline card" style={{ marginBottom: 16 }}>
        <span className="small muted">推演年份</span>
        <input type="range" min={0} max={selected.aging.years} value={year}
          onChange={(e) => setYear(Number(e.target.value))} />
        <span className="year">第 {year} 年</span>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
          onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
        <button className="primary" onClick={() => fileRef.current?.click()}>上传老琴照片</button>
      </div>

      <div className="compare-grid">
        <div className="card">
          <h3>推演结果(第 {year} 年)</h3>
          <QinCanvas ref={canvasRef} qin={selected} result={result} visibleYear={year} finish={finish} height={440} />
          <p className="muted small" style={{ marginTop: 8 }}>
            种子 {selected.aging.seed} · 主导{/*  */}
            {selected.aging.dominantPattern === 'snake-belly' ? '蛇腹断'
              : selected.aging.dominantPattern === 'flowing-water' ? '流水断'
              : selected.aging.dominantPattern === 'plum-blossom' ? '梅花断' : '冰裂断'}
          </p>
        </div>

        <div className="card">
          <h3>老琴照片{active ? ` · ${active.name}` : ''}</h3>
          {active ? (
            <>
              <div className="compare-cell">
                <img src={active.dataUrl} alt={active.name} style={{ maxHeight: 440, objectFit: 'contain' }} />
              </div>
              <div className="field" style={{ marginTop: 10 }}>
                <label>拍摄时琴龄(可选,用于对齐年份)</label>
                <input type="number" placeholder="未知留空" value={active.ageAtPhoto ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value);
                    void addPhoto({ ...active, ageAtPhoto: v }).then(() => {
                      if (v !== null) setYear(Math.min(v, selected.aging.years));
                    });
                  }} />
              </div>
              <button className="danger" onClick={() => { void removePhoto(active.id); }}>删除此照片</button>
            </>
          ) : (
            <div className="empty-hint" style={{ border: '1px dashed var(--border)', borderRadius: 8 }}>
              暂无照片<br /><br />
              <button className="primary" onClick={() => fileRef.current?.click()}>选择图片上传</button>
            </div>
          )}
        </div>
      </div>

      {qinPhotos.length > 1 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>该琴的全部照片({qinPhotos.length})</h3>
          <div className="pill-list">
            {qinPhotos.map((p) => (
              <button key={p.id} className={p.id === active?.id ? 'primary' : ''} onClick={() => setActivePhotoId(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
