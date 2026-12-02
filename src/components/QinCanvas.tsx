/**
 * 琴体 WebGL 画布
 * 负责渲染器生命周期、视角拖拽、按年份刷新裂纹纹理。
 */

import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import type { BodyParams, FinishState, QinRecord, SimulationResult } from '../types';
import { QinRenderer } from '../rendering/webglRenderer';

export interface QinCanvasHandle {
  capture: () => string;
}

interface Props {
  qin: QinRecord;
  result: SimulationResult | null;
  visibleYear: number;
  finish: FinishState;
  height?: number;
}

const BASE_COLORS: Record<string, [number, number, number]> = {
  zhongni: [0.16, 0.07, 0.05],
  fuxi: [0.2, 0.09, 0.045],
};

export const QinCanvas = forwardRef<QinCanvasHandle, Props>(function QinCanvas(
  { qin, result, visibleYear, finish, height = 480 },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<QinRenderer | null>(null);
  const yawRef = useRef(0);
  const pitchRef = useRef(-12);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // 初始化 / 琴体参数变化
  useEffect(() => {
    if (!canvasRef.current) return;
    const body: BodyParams = qin.body;
    if (!rendererRef.current) {
      rendererRef.current = new QinRenderer(canvasRef.current, body);
    } else {
      rendererRef.current.updateBody(body);
    }
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qin.body]);

  // 裂纹 / 年份变化
  useEffect(() => {
    rendererRef.current?.updateCracks(result, visibleYear, qin.aging.textureSize);
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, visibleYear, qin.aging.textureSize]);

  // 漆面状态变化
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish]);

  function draw() {
    const r = rendererRef.current;
    if (!r) return;
    r.renderAndRemember({
      yawDeg: yawRef.current,
      pitchDeg: pitchRef.current,
      finish: finishRef.current,
      baseColor: BASE_COLORS[qin.body.style] ?? BASE_COLORS.zhongni,
    });
  }

  // 拖拽旋转
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      dragRef.current = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current = { x: e.clientX, y: e.clientY };
      yawRef.current = Math.max(-60, Math.min(60, yawRef.current + dx * 0.4));
      pitchRef.current = Math.max(-45, Math.min(15, pitchRef.current + dy * 0.3));
      draw();
    };
    const up = () => {
      dragRef.current = null;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    capture: () => rendererRef.current?.capture() ?? '',
  }));

  useEffect(() => {
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  return (
    <div className="canvas-wrap" style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  );
});
