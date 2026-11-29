import React from 'react';
import { PAPER_PRESETS } from '../../constants/presets';
import type { CanvasSettings, GridMode, Orientation } from '../../types/diagram';

interface CanvasInspectorProps {
  settings: CanvasSettings;
  onChange: (values: Partial<CanvasSettings>) => void;
  onPreset: (presetId: string) => void;
  onOrientation: (orientation: Orientation) => void;
  onCenterDiagram?: () => void;
}

export function CanvasInspector({
  settings,
  onChange,
  onPreset,
  onOrientation,
  onCenterDiagram
}: CanvasInspectorProps) {
  return (
    <div className="space-y-5">
      <section className="border-b border-slate-200 pb-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">Canvas Grid & View</h3>
        <div className="space-y-3">
          <label className="control-row">
            <span>Grid Overlay</span>
            <select
              value={settings.gridMode}
              onChange={(e) => onChange({ gridMode: e.target.value as GridMode })}
            >
              <option value="line">Line Grid</option>
              <option value="dot">Dot Grid</option>
              <option value="none">No Grid (Blank)</option>
            </select>
          </label>
          <label className="control-row">
            <span>Canvas Color</span>
            <input
              type="color"
              value={settings.background}
              onChange={(e) => onChange({ background: e.target.value })}
            />
          </label>
        </div>
      </section>

      <section className="border-b border-slate-200 pb-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">Paper Dimensions</h3>
        <div className="space-y-3">
          <label className="control-row">
            <span>Preset Size</span>
            <select
              value={settings.paperPreset}
              onChange={(e) => onPreset(e.target.value)}
            >
              {PAPER_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.width}x{preset.height})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={`toggle-button ${settings.orientation === 'portrait' ? 'toggle-active' : ''}`}
              onClick={() => onOrientation('portrait')}
            >
              Portrait
            </button>
            <button
              type="button"
              className={`toggle-button ${settings.orientation === 'landscape' ? 'toggle-active' : ''}`}
              onClick={() => onOrientation('landscape')}
            >
              Landscape
            </button>
          </div>
          <div className="rounded bg-slate-100 px-3 py-2 text-center text-xs font-medium text-slate-600">
            Resolution: {settings.width} × {settings.height} px
          </div>
          {onCenterDiagram && (
            <button
              type="button"
              onClick={onCenterDiagram}
              className="w-full rounded border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 px-3 py-2 text-xs font-semibold text-blue-700 transition"
            >
              Align / Center Diagram on Paper
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

