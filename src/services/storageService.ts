import { STORAGE_KEY, PAPER_PRESETS, EMPTY_FABRIC_JSON } from '../constants/presets';
import type { CanvasSettings, DiagramProject } from '../types/diagram';
import { createId } from '../utils/id';

const DB_NAME = 'diagramcraft_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const ACTIVE_PROJECT_KEY = 'active_project';

export function defaultCanvasSettings(): CanvasSettings {
  const preset = PAPER_PRESETS[0];
  return {
    width: preset.width,
    height: preset.height,
    background: '#ffffff',
    gridMode: 'line',
    orientation: 'landscape',
    paperPreset: preset.id
  };
}

export function createDefaultProject(): DiagramProject {
  const pageId = createId('page');
  return {
    title: 'Untitled Diagram',
    activePageId: pageId,
    updatedAt: new Date().toISOString(),
    pages: [
      {
        id: pageId,
        name: 'Page 1',
        fabricJson: EMPTY_FABRIC_JSON,
        canvasSettings: defaultCanvasSettings()
      }
    ]
  };
}

class StorageService {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private saveDebounceTimer: number | null = null;

  private openDB(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    if (typeof window === 'undefined' || !window.indexedDB) {
      return Promise.resolve(null);
    }

    this.dbPromise = new Promise((resolve) => {
      try {
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
          console.warn('IndexedDB failed to open, falling back to localStorage');
          resolve(null);
        };
      } catch (err) {
        console.warn('IndexedDB exception, falling back to localStorage', err);
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  public async loadProject(): Promise<DiagramProject> {
    try {
      const db = await this.openDB();
      if (db) {
        const project = await new Promise<DiagramProject | null>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(ACTIVE_PROJECT_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });

        if (project && Array.isArray(project.pages) && project.pages.length > 0) {
          return project;
        }
      }

      // Check localStorage fallback
      const local = localStorage.getItem(STORAGE_KEY);
      if (local) {
        const parsed = JSON.parse(local) as DiagramProject;
        if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
          // migrate to indexedDB if available
          this.saveProjectImmediate(parsed).catch(() => {});
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Error loading stored project:', err);
    }

    return createDefaultProject();
  }

  public async saveProjectImmediate(project: DiagramProject): Promise<void> {
    // Save to localStorage as quick sync fallback
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // Storage quota exceeded or disabled, ignore
    }

    // Save to IndexedDB
    const db = await this.openDB();
    if (!db) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(project, ACTIVE_PROJECT_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  public scheduleAutoSave(project: DiagramProject, debounceMs = 600): void {
    if (this.saveDebounceTimer !== null) {
      window.clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = window.setTimeout(() => {
      this.saveProjectImmediate(project).catch((err) => {
        console.error('Failed to auto-save project:', err);
      });
      this.saveDebounceTimer = null;
    }, debounceMs);
  }
}

export const storageService = new StorageService();

