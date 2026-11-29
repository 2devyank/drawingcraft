import React, { DragEvent, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { CanvasSettings, ShapeId } from '../../types/diagram';

export interface CanvasStageHandle {
  panBy: (dx: number, dy: number) => void;
  centerView: () => void;
}

interface CanvasStageProps {
  settings: CanvasSettings;
  zoom: number;
  onDropShape: (shape: ShapeId, coords: { x: number; y: number }) => void;
  getCanvasPointer: (e: MouseEvent) => { x: number; y: number } | null;
  onZoomChange: (updater: (prev: number) => number) => void;
}

export const CanvasStage = forwardRef<CanvasStageHandle, CanvasStageProps>(
  ({ settings, zoom, onDropShape, getCanvasPointer, onZoomChange }, ref) => {
    const stageContainerRef = useRef<HTMLDivElement>(null);
    const canvasElementRef = useRef<HTMLCanvasElement | null>(null);

    useImperativeHandle(ref, () => ({
      panBy: (dx: number, dy: number) => {
        if (stageContainerRef.current) {
          stageContainerRef.current.scrollLeft -= dx;
          stageContainerRef.current.scrollTop -= dy;
        }
      },
      centerView: () => {
        if (stageContainerRef.current) {
          const container = stageContainerRef.current;
          const targetW = settings.width * zoom;
          const targetH = settings.height * zoom;
          container.scrollLeft = Math.max(0, (targetW + 96 - container.clientWidth) / 2);
          container.scrollTop = Math.max(0, (targetH + 96 - container.clientHeight) / 2);
        }
      }
    }));

    // Prevent full browser page zoom when pinch-to-zooming or Ctrl+Wheel on canvas
    useEffect(() => {
      const container = stageContainerRef.current;
      if (!container) return;

      const handleWheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const zoomFactor = e.deltaY < 0 ? 1.05 : 0.95;
          onZoomChange((prevZoom) => {
            return Math.min(3, Math.max(0.2, Number((prevZoom * zoomFactor).toFixed(2))));
          });
        }
      };

      container.addEventListener('wheel', handleWheel, { passive: false });
      return () => container.removeEventListener('wheel', handleWheel);
    }, [onZoomChange]);

    const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    const handleDrop = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const shape = e.dataTransfer.getData('shape') as ShapeId;
      if (!shape || shape === 'select') return;

      const pointer = getCanvasPointer(e.nativeEvent);
      if (pointer) {
        onDropShape(shape, pointer);
      }
    };

    return (
      <section
        ref={stageContainerRef}
        className="canvas-stage min-w-0 flex-1 overflow-auto p-12 bg-slate-200"
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <div
          className={`mx-auto w-max rounded-sm shadow-2xl ring-1 ring-slate-300 grid-mode-${settings.gridMode}`}
          style={{
            backgroundColor: settings.background,
            width: Math.round(settings.width * zoom),
            height: Math.round(settings.height * zoom)
          }}
        >
          <canvas id="main-diagram-canvas" ref={canvasElementRef} />
        </div>
      </section>
    );
  }
);

CanvasStage.displayName = 'CanvasStage';
