import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface ToolbarMenuProps {
  label: string;
  children: React.ReactNode;
}

export function ToolbarMenu({ label, children }: ToolbarMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleMenuClick = (e: React.MouseEvent) => {
    // If a button inside the menu was clicked, close the dropdown
    if ((e.target as HTMLElement).closest('button')) {
      setIsOpen(false);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className={`flex h-9 items-center gap-1 rounded px-3 text-sm font-medium transition ${
          isOpen ? 'bg-slate-100 text-blue-600' : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        {label}
        <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="menu"
          onClick={handleMenuClick}
          className="absolute left-0 top-10 z-50 min-w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl animate-in fade-in-50 zoom-in-95 duration-100"
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function MenuButton({
  icon: Icon,
  label,
  onClick,
  shortcut
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  shortcut?: string;
}) {
  return (
    <button
      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition"
      type="button"
      role="menuitem"
      onClick={onClick}
    >
      <div className="flex items-center gap-2.5">
        <Icon size={16} className="text-slate-500" />
        <span>{label}</span>
      </div>
      {shortcut && <span className="text-[11px] font-mono text-slate-400">{shortcut}</span>}
    </button>
  );
}

export function IconButton({
  title,
  icon: Icon,
  onClick,
  disabled = false
}: {
  title: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="grid h-8 w-8 place-items-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:pointer-events-none transition"
      title={title}
      aria-label={title}
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={17} />
    </button>
  );
}

