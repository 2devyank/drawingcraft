import type { DiagramProject, DiagramPage, CanvasSettings, GridMode, Orientation } from '../types/diagram';
import { defaultCanvasSettings } from './storageService';
import { createId } from '../utils/id';
import { EMPTY_FABRIC_JSON } from '../constants/presets';

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  project: DiagramProject | null;
}

// Defend against prototype pollution attacks
function isSafeKey(key: string): boolean {
  return key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

function sanitizeObject<T>(input: unknown): T | null {
  if (typeof input !== 'object' || input === null) return null;
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!isSafeKey(key)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeObject(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized as T;
}

export function validateAndNormalizeProject(rawInput: unknown): ValidationResult {
  const errors: string[] = [];

  if (!rawInput || typeof rawInput !== 'object') {
    return { isValid: false, errors: ['Project data must be a valid JSON object.'], project: null };
  }

  const cleanInput = sanitizeObject<Record<string, unknown>>(rawInput);
  if (!cleanInput) {
    return { isValid: false, errors: ['Corrupt or empty project object.'], project: null };
  }

  const title = typeof cleanInput.title === 'string' && cleanInput.title.trim()
    ? cleanInput.title.trim().slice(0, 100)
    : 'Imported Diagram';

  if (!Array.isArray(cleanInput.pages) || cleanInput.pages.length === 0) {
    errors.push('Diagram must contain at least one page in the "pages" array.');
    return { isValid: false, errors, project: null };
  }

  const validPages: DiagramPage[] = [];

  cleanInput.pages.forEach((rawPage, index) => {
    if (!rawPage || typeof rawPage !== 'object') {
      errors.push(`Page index ${index} is not an object.`);
      return;
    }

    const p = rawPage as Record<string, unknown>;
    const pageId = typeof p.id === 'string' && p.id ? p.id : createId('page');
    const pageName = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Page ${index + 1}`;

    const rawSettings = (p.canvasSettings && typeof p.canvasSettings === 'object'
      ? p.canvasSettings
      : {}) as Record<string, unknown>;

    const defSettings = defaultCanvasSettings();
    const width = typeof rawSettings.width === 'number' && rawSettings.width >= 100 && rawSettings.width <= 10000
      ? rawSettings.width
      : defSettings.width;

    const height = typeof rawSettings.height === 'number' && rawSettings.height >= 100 && rawSettings.height <= 10000
      ? rawSettings.height
      : defSettings.height;

    const background = typeof rawSettings.background === 'string' && rawSettings.background
      ? rawSettings.background
      : defSettings.background;

    const gridMode: GridMode = ['line', 'dot', 'none'].includes(rawSettings.gridMode as string)
      ? (rawSettings.gridMode as GridMode)
      : 'line';

    const orientation: Orientation = ['landscape', 'portrait'].includes(rawSettings.orientation as string)
      ? (rawSettings.orientation as Orientation)
      : 'landscape';

    const paperPreset = typeof rawSettings.paperPreset === 'string'
      ? rawSettings.paperPreset
      : 'screen';

    const canvasSettings: CanvasSettings = {
      width,
      height,
      background,
      gridMode,
      orientation,
      paperPreset
    };

    const fabricJson = p.fabricJson && typeof p.fabricJson === 'object'
      ? (p.fabricJson as Record<string, unknown>)
      : EMPTY_FABRIC_JSON;

    validPages.push({
      id: pageId,
      name: pageName,
      canvasSettings,
      fabricJson
    });
  });

  if (validPages.length === 0) {
    errors.push('No valid pages found in project.');
    return { isValid: false, errors, project: null };
  }

  const activePageId = typeof cleanInput.activePageId === 'string' && validPages.some((p) => p.id === cleanInput.activePageId)
    ? cleanInput.activePageId
    : validPages[0].id;

  const project: DiagramProject = {
    title,
    activePageId,
    pages: validPages,
    updatedAt: new Date().toISOString()
  };

  return {
    isValid: errors.length === 0,
    errors,
    project
  };
}

