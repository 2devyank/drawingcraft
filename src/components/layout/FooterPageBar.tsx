import React, { useState } from 'react';
import { Plus, Copy, Trash2, Edit3, Check } from 'lucide-react';
import type { DiagramPage } from '../../types/diagram';

interface FooterPageBarProps {
  pages: DiagramPage[];
  activePageId: string;
  onSwitchPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, newName: string) => void;
  onDuplicatePage: () => void;
  onDeletePage: () => void;
}

export function FooterPageBar({
  pages,
  activePageId,
  onSwitchPage,
  onAddPage,
  onRenamePage,
  onDuplicatePage,
  onDeletePage
}: FooterPageBarProps) {
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [tempName, setTempName] = useState('');

  const handleStartRename = (page: DiagramPage) => {
    setEditingPageId(page.id);
    setTempName(page.name);
  };

  const handleSaveRename = (pageId: string) => {
    if (tempName.trim()) {
      onRenamePage(pageId, tempName.trim());
    }
    setEditingPageId(null);
  };

  return (
    <footer className="flex h-11 shrink-0 items-center border-t border-slate-200 bg-slate-50 select-none">
      <button
        className="grid h-full w-11 place-items-center border-r border-slate-200 text-slate-600 hover:bg-white hover:text-blue-600 transition"
        type="button"
        onClick={onAddPage}
        title="Add New Page"
      >
        <Plus size={18} />
      </button>

      <div className="flex h-full min-w-0 flex-1 items-end gap-1 overflow-x-auto px-2">
        {pages.map((page) => {
          const isActive = page.id === activePageId;
          const isEditing = editingPageId === page.id;

          return (
            <div
              key={page.id}
              className={`group flex h-9 min-w-28 max-w-48 items-center rounded-t border border-b-0 px-3 text-xs font-medium transition ${
                isActive
                  ? 'border-blue-300 bg-blue-50 text-blue-700 shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {isEditing ? (
                <div className="flex items-center gap-1 w-full">
                  <input
                    type="text"
                    value={tempName}
                    autoFocus
                    onChange={(e) => setTempName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(page.id);
                      if (e.key === 'Escape') setEditingPageId(null);
                    }}
                    onBlur={() => handleSaveRename(page.id)}
                    className="h-6 w-full rounded border border-blue-400 bg-white px-1.5 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveRename(page.id)}
                    className="text-blue-600 hover:text-blue-800"
                  >
                    <Check size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSwitchPage(page.id)}
                  onDoubleClick={() => handleStartRename(page)}
                  className="truncate flex-1 text-left"
                  title="Double click to rename"
                >
                  {page.name}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex h-full items-center gap-1.5 border-l border-slate-200 px-3">
        {activePageId && (
          <button
            className="footer-button flex items-center gap-1"
            type="button"
            onClick={() => {
              const active = pages.find((p) => p.id === activePageId);
              if (active) handleStartRename(active);
            }}
            title="Rename current page"
          >
            <Edit3 size={13} />
            <span>Rename</span>
          </button>
        )}
        <button
          className="footer-button flex items-center gap-1"
          type="button"
          onClick={onDuplicatePage}
          title="Duplicate current page"
        >
          <Copy size={13} />
          <span>Duplicate</span>
        </button>
        <button
          className="footer-button flex items-center gap-1 text-rose-600 hover:text-rose-700 disabled:opacity-40"
          type="button"
          disabled={pages.length <= 1}
          onClick={onDeletePage}
          title={pages.length <= 1 ? 'Cannot delete only page' : 'Delete current page'}
        >
          <Trash2 size={13} />
          <span>Delete</span>
        </button>
      </div>
    </footer>
  );
}

