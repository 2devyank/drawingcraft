import React from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BringToFront,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Grid3X3,
  ImageDown,
  Redo2,
  Save,
  SendToBack,
  Sparkles,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { ToolbarMenu, MenuButton, IconButton } from './ToolbarMenu';

interface HeaderProps {
  projectTitle: string;
  isUnsaved: boolean;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  gridMode: 'line' | 'dot' | 'none';
  onUndo: () => void;
  onRedo: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onZoomChange: (newZoom: number) => void;
  onToggleGrid: () => void;
  onReorder: (mode: 'front' | 'forward' | 'backward' | 'back') => void;
  onOpenImport: () => void;
  onExportJson: () => void;
  onExportImage: (format: 'png' | 'jpeg') => void;
  onExportSvg: () => void;
  onOpenAiPrompt: () => void;
}

export function Header({
  projectTitle,
  isUnsaved,
  zoom,
  canUndo,
  canRedo,
  gridMode,
  onUndo,
  onRedo,
  onDuplicate,
  onDelete,
  onZoomChange,
  onToggleGrid,
  onReorder,
  onOpenImport,
  onExportJson,
  onExportImage,
  onExportSvg,
  onOpenAiPrompt
}: HeaderProps) {
  return (
    <header className="flex h-12 shrink-0 items-center border-b border-slate-200 bg-white px-3 shadow-toolbar z-20">
      <div className="mr-5 flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded bg-blue-600 text-sm font-bold text-white shadow-sm">
          D
        </div>
        <div>
          <h1 className="text-sm font-semibold leading-4 text-slate-800">DiagramCraft</h1>
          <p className="text-[11px] text-slate-500 truncate max-w-44">{projectTitle}</p>
        </div>
      </div>

      <ToolbarMenu label="File">
        <MenuButton icon={FolderOpen} label="Import JSON" onClick={onOpenImport} shortcut="Ctrl+O" />
        <MenuButton icon={Save} label="Export Project JSON" onClick={onExportJson} shortcut="Ctrl+S" />
        <div className="my-1 border-t border-slate-100" />
        <MenuButton icon={ImageDown} label="Download PNG" onClick={() => onExportImage('png')} />
        <MenuButton icon={ImageDown} label="Download JPEG" onClick={() => onExportImage('jpeg')} />
        <MenuButton icon={Download} label="Download SVG" onClick={onExportSvg} />
      </ToolbarMenu>

      <ToolbarMenu label="Edit">
        <MenuButton icon={Undo2} label="Undo" onClick={onUndo} shortcut="Ctrl+Z" />
        <MenuButton icon={Redo2} label="Redo" onClick={onRedo} shortcut="Ctrl+Y" />
        <div className="my-1 border-t border-slate-100" />
        <MenuButton icon={Copy} label="Duplicate" onClick={onDuplicate} shortcut="Ctrl+D" />
        <MenuButton icon={Trash2} label="Delete Selection" onClick={onDelete} shortcut="Del" />
      </ToolbarMenu>

      <ToolbarMenu label="View">
        <MenuButton
          icon={ZoomOut}
          label="Zoom Out"
          onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.1).toFixed(2))))}
          shortcut="Ctrl+-"
        />
        <MenuButton
          icon={ZoomIn}
          label="Zoom In"
          onClick={() => onZoomChange(Math.min(2, Number((zoom + 0.1).toFixed(2))))}
          shortcut="Ctrl++"
        />
        <MenuButton
          icon={Grid3X3}
          label={`Grid: ${gridMode === 'none' ? 'Hidden' : gridMode === 'line' ? 'Lines' : 'Dots'}`}
          onClick={onToggleGrid}
        />
      </ToolbarMenu>

      <div className="mx-2 h-6 w-px bg-slate-200" />

      <button
        type="button"
        onClick={onOpenAiPrompt}
        className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-blue-700 hover:to-purple-700 active:scale-95 transition"
        title="Generate Diagram with AI (Ctrl+K)"
      >
        <Sparkles size={14} className="animate-pulse" />
        <span>AI Generate</span>
        <kbd className="hidden sm:inline-block ml-1 px-1 py-0.5 bg-white/20 rounded text-[9px] font-mono leading-none">⌘K</kbd>
      </button>

      <div className="mx-2 h-6 w-px bg-slate-200" />
      <IconButton title="Undo (Ctrl+Z)" onClick={onUndo} icon={Undo2} disabled={!canUndo} />
      <IconButton title="Redo (Ctrl+Y)" onClick={onRedo} icon={Redo2} disabled={!canRedo} />
      <IconButton title="Delete (Del)" onClick={onDelete} icon={Trash2} />

      <div className="mx-2 h-6 w-px bg-slate-200" />
      <IconButton title="Send to Back" onClick={() => onReorder('back')} icon={SendToBack} />
      <IconButton title="Send Backward" onClick={() => onReorder('backward')} icon={ArrowDownToLine} />
      <IconButton title="Bring Forward" onClick={() => onReorder('forward')} icon={ArrowUpToLine} />
      <IconButton title="Bring to Front" onClick={() => onReorder('front')} icon={BringToFront} />

      <div className="ml-auto flex items-center gap-2">
        <div className="flex items-center rounded border border-slate-200 bg-slate-50">
          <IconButton
            title="Zoom Out"
            onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.1).toFixed(2))))}
            icon={ZoomOut}
          />
          <button
            type="button"
            title="Reset Zoom to 100%"
            onClick={() => onZoomChange(1)}
            className="w-14 text-center text-xs font-medium text-slate-700 hover:text-blue-600 transition"
          >
            {Math.round(zoom * 100)}%
          </button>
          <IconButton
            title="Zoom In"
            onClick={() => onZoomChange(Math.min(2, Number((zoom + 0.1).toFixed(2))))}
            icon={ZoomIn}
          />
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            isUnsaved ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {isUnsaved ? 'Unsaved edits' : 'Saved (IndexedDB)'}
        </span>
      </div>
    </header>
  );
}

