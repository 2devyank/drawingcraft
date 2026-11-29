import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Underline
} from 'lucide-react';
import { FONT_FAMILIES } from '../../constants/presets';
import type { SelectionState } from '../../types/diagram';

interface StyleInspectorProps {
  selection: SelectionState;
  onShapeChange: (values: Record<string, unknown>) => void;
  onTextChange: (values: Record<string, unknown>) => void;
}

export function StyleInspector({
  selection,
  onShapeChange,
  onTextChange
}: StyleInspectorProps) {
  const showTextControls = selection.kind === 'text' || selection.hasText;

  return (
    <div className="space-y-5">
      <section className="border-b border-slate-200 pb-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">Shape Styling</h3>
        <div className="space-y-3">
          <label className="control-row">
            <span>Fill Color</span>
            <input
              type="color"
              value={selection.fill}
              onChange={(e) => onShapeChange({ fill: e.target.value })}
            />
          </label>
          <label className="control-row">
            <span>Border Stroke</span>
            <input
              type="color"
              value={selection.stroke}
              onChange={(e) => onShapeChange({ stroke: e.target.value })}
            />
          </label>
          <label className="control-row">
            <span>Border Width</span>
            <input
              type="number"
              min="0"
              max="24"
              value={selection.strokeWidth}
              onChange={(e) => onShapeChange({ strokeWidth: Math.max(0, Number(e.target.value)) })}
            />
          </label>
          <label className="control-row">
            <span>Line Style</span>
            <select
              value={selection.strokeDash}
              onChange={(e) => {
                const val = e.target.value;
                onShapeChange({
                  strokeDashArray: val === 'solid' ? null : val === 'dashed' ? [10, 6] : [2, 6]
                });
              }}
            >
              <option value="solid">Solid Line</option>
              <option value="dashed">Dashed (Long)</option>
              <option value="dotted">Dotted (Short)</option>
            </select>
          </label>
          <label className="control-row">
            <span>Opacity ({Math.round(selection.opacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.05"
              value={selection.opacity}
              onChange={(e) => onShapeChange({ opacity: Number(e.target.value) })}
            />
          </label>
          <label className="control-row">
            <span>Drop Shadow</span>
            <input
              type="checkbox"
              checked={selection.shadow}
              onChange={(e) => onShapeChange({ shadow: e.target.checked })}
            />
          </label>
        </div>
      </section>

      {showTextControls && (
        <section className="border-b border-slate-200 pb-5">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">Text & Typography</h3>
          <div className="space-y-3">
            <label className="control-row">
              <span>Font Family</span>
              <select
                value={selection.fontFamily}
                onChange={(e) => onTextChange({ fontFamily: e.target.value })}
              >
                {FONT_FAMILIES.map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-row">
              <span>Font Size (px)</span>
              <input
                type="number"
                min="9"
                max="128"
                value={selection.fontSize}
                onChange={(e) => onTextChange({ fontSize: Math.max(9, Number(e.target.value)) })}
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                className={`icon-toggle ${selection.fontWeight === 'bold' ? 'toggle-active' : ''}`}
                onClick={() =>
                  onTextChange({
                    fontWeight: selection.fontWeight === 'bold' ? 'normal' : 'bold'
                  })
                }
                title="Bold"
              >
                <Bold size={16} />
              </button>
              <button
                type="button"
                className={`icon-toggle ${selection.fontStyle === 'italic' ? 'toggle-active' : ''}`}
                onClick={() =>
                  onTextChange({
                    fontStyle: selection.fontStyle === 'italic' ? 'normal' : 'italic'
                  })
                }
                title="Italic"
              >
                <Italic size={16} />
              </button>
              <button
                type="button"
                className={`icon-toggle ${selection.underline ? 'toggle-active' : ''}`}
                onClick={() => onTextChange({ underline: !selection.underline })}
                title="Underline"
              >
                <Underline size={16} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                className={`icon-toggle ${selection.textAlign === 'left' ? 'toggle-active' : ''}`}
                onClick={() => onTextChange({ textAlign: 'left' })}
                title="Align Left"
              >
                <AlignLeft size={16} />
              </button>
              <button
                type="button"
                className={`icon-toggle ${selection.textAlign === 'center' ? 'toggle-active' : ''}`}
                onClick={() => onTextChange({ textAlign: 'center' })}
                title="Align Center"
              >
                <AlignCenter size={16} />
              </button>
              <button
                type="button"
                className={`icon-toggle ${selection.textAlign === 'right' ? 'toggle-active' : ''}`}
                onClick={() => onTextChange({ textAlign: 'right' })}
                title="Align Right"
              >
                <AlignRight size={16} />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

