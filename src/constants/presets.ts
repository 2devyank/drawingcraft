import {
  ArrowDownToLine,
  ArrowUpToLine,
  Circle,
  Diamond,
  FileJson,
  Layers,
  MousePointer2,
  Square,
  StickyNote,
  Type
} from 'lucide-react';
import type { PaperPreset, ShapeDefinition, ShapeId } from '../types/diagram';

export const STORAGE_KEY = 'diagramcraft-project-v1';
export const HISTORY_LIMIT = 80;

export const PAPER_PRESETS: PaperPreset[] = [
  { id: 'screen', label: '4:3 Screen', width: 1600, height: 1200 },
  { id: 'wide', label: '16:9 Wide', width: 1600, height: 900 },
  { id: 'letter', label: 'US Letter', width: 816, height: 1056 },
  { id: 'a4', label: 'A4', width: 794, height: 1123 },
  { id: 'a3', label: 'A3', width: 1123, height: 1588 }
];

export const FONT_FAMILIES = [
  'Inter',
  'Arial',
  'Helvetica',
  'Georgia',
  'Courier New',
  'Times New Roman'
];

export const EMPTY_FABRIC_JSON = { version: '6.0.0', objects: [] };

export const SHAPE_LIBRARY: ShapeDefinition[] = [
  { id: 'select', label: 'Select', icon: MousePointer2, category: 'general' },
  { id: 'rect', label: 'Rectangle', icon: Square, category: 'general' },
  { id: 'roundRect', label: 'Rounded rectangle', icon: Square, category: 'general' },
  { id: 'ellipse', label: 'Ellipse', icon: Circle, category: 'general' },
  { id: 'diamond', label: 'Decision', icon: Diamond, category: 'general' },
  { id: 'triangle', label: 'Triangle', icon: Layers, category: 'general' },
  { id: 'cylinder', label: 'Database', icon: Layers, category: 'general' },
  { id: 'document', label: 'Document', icon: FileJson, category: 'general' },
  { id: 'cloud', label: 'Cloud', icon: Layers, category: 'general' },
  { id: 'text', label: 'Text', icon: Type, category: 'callouts' },
  { id: 'sticky', label: 'Sticky note', icon: StickyNote, category: 'callouts' },
  { id: 'line', label: 'Line', icon: ArrowDownToLine, category: 'connectors' },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpToLine, category: 'connectors' }
];

export const SVG_SHAPES: Partial<Record<ShapeId, string>> = {
  cylinder:
    '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="110" viewBox="0 0 140 110"><path d="M20 24c0-11 100-11 100 0v62c0 11-100 11-100 0z" fill="#f8fafc" stroke="#475569" stroke-width="3"/><ellipse cx="70" cy="24" rx="50" ry="14" fill="#ffffff" stroke="#475569" stroke-width="3"/></svg>',
  document:
    '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="100" viewBox="0 0 140 100"><path d="M18 12h104v58c-20-14-35 14-52 0s-32 14-52 0z" fill="#f8fafc" stroke="#475569" stroke-width="3"/></svg>',
  cloud:
    '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="90" viewBox="0 0 150 90"><path d="M46 74h64c18 0 30-10 30-25 0-14-11-25-27-25-6-14-20-22-36-18-12 3-21 12-24 24-18-2-34 8-34 23 0 13 11 21 27 21z" fill="#f8fafc" stroke="#475569" stroke-width="3" stroke-linejoin="round"/></svg>'
};

