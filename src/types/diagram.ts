import type { LucideIcon } from 'lucide-react';
import type * as fabric from 'fabric';

export type GridMode = 'line' | 'dot' | 'none';
export type Orientation = 'landscape' | 'portrait';

export type ShapeId =
  | 'select'
  | 'rect'
  | 'roundRect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'cylinder'
  | 'document'
  | 'cloud'
  | 'text'
  | 'sticky'
  | 'line'
  | 'arrow';

export interface CanvasSettings {
  width: number;
  height: number;
  background: string;
  gridMode: GridMode;
  orientation: Orientation;
  paperPreset: string;
}

export interface DiagramPage {
  id: string;
  name: string;
  fabricJson: Record<string, unknown>;
  canvasSettings: CanvasSettings;
}

export interface DiagramProject {
  title: string;
  activePageId: string;
  pages: DiagramPage[];
  updatedAt: string;
}

export interface SelectionState {
  kind: 'none' | 'shape' | 'text' | 'multi';
  hasText: boolean;
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDash: 'solid' | 'dashed' | 'dotted';
  opacity: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fontStyle: string;
  underline: boolean;
  textAlign: string;
  shadow: boolean;
}

export interface HistoryState {
  entries: Record<string, unknown>[];
  index: number;
}

export interface ShapeDefinition {
  id: ShapeId;
  label: string;
  icon: LucideIcon;
  category: 'general' | 'connectors' | 'callouts';
}

export interface PaperPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

