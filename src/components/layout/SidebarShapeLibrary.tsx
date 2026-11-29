import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { SHAPE_LIBRARY } from '../../constants/presets';
import type { ShapeId } from '../../types/diagram';

interface SidebarShapeLibraryProps {
  activeTool: ShapeId;
  onAddShape: (shape: ShapeId) => void;
}

export function SidebarShapeLibrary({ activeTool, onAddShape }: SidebarShapeLibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focus search input on pressing '/'
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        (activeEl as HTMLElement)?.isContentEditable;

      if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filteredShapes = SHAPE_LIBRARY.filter((shape) =>
    shape.label.toLowerCase().includes(searchQuery.toLowerCase().trim())
  );

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50 select-none">
      <div className="border-b border-slate-200 p-3">
        <div className="relative">
          <Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-xs outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
            placeholder="Search shapes (Press '/')"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {searchQuery ? `Matching Shapes (${filteredShapes.length})` : 'Components & Shapes'}
          </h2>
        </div>

        {filteredShapes.length === 0 ? (
          <p className="mt-4 text-center text-xs text-slate-400">No shapes found matching "{searchQuery}"</p>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {filteredShapes.map((shape) => {
              const Icon = shape.icon;
              const isActive = activeTool === shape.id;
              return (
                <button
                  key={shape.id}
                  type="button"
                  title={`${shape.label} (Click or drag onto canvas)`}
                  draggable={shape.id !== 'select'}
                  onDragStart={(event) => event.dataTransfer.setData('shape', shape.id)}
                  onClick={() => onAddShape(shape.id)}
                  className={`shape-tile group relative ${isActive ? 'shape-tile-active' : ''}`}
                >
                  <Icon size={22} strokeWidth={1.8} />
                  <span className="sr-only">{shape.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {!searchQuery && (
          <>
            <h2 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quick Presets
            </h2>
            <div className="space-y-1.5">
              <button
                className="sample-row"
                type="button"
                onClick={() => onAddShape('rect')}
              >
                <span className="h-5 w-9 rounded-sm border-2 border-slate-500 bg-white" />
                <span className="text-xs">Process Block</span>
              </button>
              <button
                className="sample-row"
                type="button"
                onClick={() => onAddShape('diamond')}
              >
                <span className="h-5 w-5 rotate-45 border-2 border-slate-500 bg-white" />
                <span className="text-xs">Decision Branch</span>
              </button>
              <button
                className="sample-row"
                type="button"
                onClick={() => onAddShape('sticky')}
              >
                <span className="h-5 w-5 rounded-sm border border-amber-500 bg-amber-100" />
                <span className="text-xs">Sticky Note</span>
              </button>
              <button
                className="sample-row"
                type="button"
                onClick={() => onAddShape('arrow')}
              >
                <span className="h-px w-9 bg-slate-500 relative after:content-[''] after:absolute after:right-0 after:-top-1 after:border-solid after:border-y-4 after:border-y-transparent after:border-l-4 after:border-l-slate-500" />
                <span className="text-xs">Flow Connector</span>
              </button>
            </div>

            <div className="mt-6 rounded-lg border border-slate-200 bg-blue-50/50 p-3 text-[11px] text-slate-600">
              <p className="font-semibold text-blue-900 mb-1">Canvas Pro Tips</p>
              <ul className="list-disc list-inside space-y-1 text-slate-600">
                <li><kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">Alt</kbd> + Drag to pan</li>
                <li><kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">Ctrl+D</kbd> to duplicate</li>
                <li>Drag shapes directly to drop location</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

