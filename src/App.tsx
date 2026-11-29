import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as fabric from 'fabric';
import { PAPER_PRESETS, SVG_SHAPES, EMPTY_FABRIC_JSON, HISTORY_LIMIT } from './constants/presets';
import { CanvasStage, CanvasStageHandle } from './components/canvas/CanvasStage';
import { AiPromptBar } from './components/dialogs/AiPromptBar';
import { ImportModal } from './components/dialogs/ImportModal';
import { CanvasInspector } from './components/inspector/CanvasInspector';
import { StyleInspector } from './components/inspector/StyleInspector';
import { FooterPageBar } from './components/layout/FooterPageBar';
import { Header } from './components/layout/Header';
import { SidebarShapeLibrary } from './components/layout/SidebarShapeLibrary';
import { storageService, createDefaultProject } from './services/storageService';
import { sanitizeSvg } from './services/sanitizerService';
import type {
  CanvasSettings,
  DiagramPage,
  DiagramProject,
  HistoryState,
  Orientation,
  SelectionState,
  ShapeId
} from './types/diagram';
import { getObjectColor } from './utils/color';
import { downloadBlob, downloadDataUrl } from './utils/download';
import { createId } from './utils/id';

const initialSelection: SelectionState = {
  kind: 'none',
  hasText: false,
  fill: '#f8fafc',
  stroke: '#475569',
  strokeWidth: 2,
  strokeDash: 'solid',
  opacity: 1,
  fontSize: 22,
  fontFamily: 'Inter',
  fontWeight: 'normal',
  fontStyle: 'normal',
  underline: false,
  textAlign: 'left',
  shadow: false
};

function isTextObject(object: fabric.FabricObject | undefined): boolean {
  return Boolean(object && ['text', 'textbox', 'i-text'].includes(object.type));
}

function isTextEditing(object: fabric.FabricObject | undefined): boolean {
  return Boolean(object && isTextObject(object) && (object as fabric.Textbox).isEditing);
}

function isEditableDomTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

function applyControls(object: fabric.FabricObject) {
  object.set({
    cornerStyle: 'circle',
    cornerColor: '#2563eb',
    borderColor: '#2563eb',
    transparentCorners: false,
    padding: 4
  });
}

export function App() {
  const stageRef = useRef<CanvasStageHandle | null>(null);
  const canvasRef = useRef<fabric.Canvas | null>(null);
  const projectRef = useRef<DiagramProject>(createDefaultProject());
  const historyRef = useRef<Record<string, HistoryState>>({});
  const isRestoringRef = useRef(false);
  const isPanningRef = useRef(false);
  const isSpacePressedRef = useRef(false);
  const lastPanPointRef = useRef<{ x: number; y: number } | null>(null);

  const [project, setProject] = useState<DiagramProject>(() => createDefaultProject());
  const [selection, setSelection] = useState<SelectionState>(initialSelection);
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<ShapeId>('select');
  const [isUnsaved, setIsUnsaved] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [showAiPrompt, setShowAiPrompt] = useState(false);

  const activePage = useMemo(
    () => project.pages.find((page) => page.id === project.activePageId) || project.pages[0],
    [project]
  );

  const activeSettings = activePage.canvasSettings;

  // Load saved project from IndexedDB on initial mount
  useEffect(() => {
    let isMounted = true;
    storageService.loadProject().then((loaded) => {
      if (isMounted) {
        projectRef.current = loaded;
        setProject(loaded);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const updateSelectionState = useCallback(() => {
    const canvas = canvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!canvas || !activeObject) {
      setSelection(initialSelection);
      return;
    }

    const isMulti = activeObject.type === 'activeselection';
    let hasText = isTextObject(activeObject);
    let sampleTextObj: fabric.Textbox | null = isTextObject(activeObject) ? (activeObject as fabric.Textbox) : null;

    if (isMulti) {
      const children = (activeObject as fabric.ActiveSelection).getObjects();
      hasText = children.some(isTextObject);
      const firstText = children.find(isTextObject);
      if (firstText) sampleTextObj = firstText as fabric.Textbox;
    }

    const strokeDashArray = (activeObject as any).strokeDashArray;
    let strokeDash: 'solid' | 'dashed' | 'dotted' = 'solid';
    if (Array.isArray(strokeDashArray) && strokeDashArray.length > 0) {
      strokeDash = strokeDashArray[0] >= 6 ? 'dashed' : 'dotted';
    }

    setSelection({
      kind: isMulti ? 'multi' : hasText ? 'text' : 'shape',
      hasText,
      fill: getObjectColor(activeObject.fill, hasText ? '#111827' : '#f8fafc'),
      stroke: getObjectColor(activeObject.stroke, '#475569'),
      strokeWidth: Number(activeObject.strokeWidth || 0),
      strokeDash,
      opacity: Number(activeObject.opacity ?? 1),
      fontSize: Number(sampleTextObj?.fontSize || 22),
      fontFamily: String(sampleTextObj?.fontFamily || 'Inter'),
      fontWeight: String(sampleTextObj?.fontWeight || 'normal'),
      fontStyle: String(sampleTextObj?.fontStyle || 'normal'),
      underline: Boolean(sampleTextObj?.underline),
      textAlign: String(sampleTextObj?.textAlign || 'left'),
      shadow: Boolean(activeObject.shadow)
    });
  }, []);

  const getCanvasJson = useCallback(() => {
    const canvas = canvasRef.current;
    return canvas ? (canvas.toJSON() as Record<string, unknown>) : EMPTY_FABRIC_JSON;
  }, []);

  // Record user action into project state and history stack
  const recordCanvasState = useCallback(
    (pushToHistory = true) => {
      if (isRestoringRef.current) return;
      const canvasJson = getCanvasJson();
      const currentProject = projectRef.current;
      const activeId = currentProject.activePageId;

      const nextProject: DiagramProject = {
        ...currentProject,
        updatedAt: new Date().toISOString(),
        pages: currentProject.pages.map((page) =>
          page.id === activeId ? { ...page, fabricJson: canvasJson } : page
        )
      };

      projectRef.current = nextProject;
      setProject(nextProject);
      storageService.scheduleAutoSave(nextProject);
      setIsUnsaved(true);

      if (pushToHistory) {
        const history = historyRef.current[activeId] || { entries: [], index: -1 };
        const trimmedEntries = history.entries.slice(0, history.index + 1);
        trimmedEntries.push(canvasJson);
        if (trimmedEntries.length > HISTORY_LIMIT) trimmedEntries.shift();

        historyRef.current[activeId] = {
          entries: trimmedEntries,
          index: trimmedEntries.length - 1
        };
      }
    },
    [getCanvasJson]
  );

  const restoreJsonToCanvas = useCallback(
    async (json: Record<string, unknown>, page: DiagramPage) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      isRestoringRef.current = true;
      canvas.clear();

      // Keep canvas transparent so the styled paper container shows the grid
      canvas.backgroundColor = 'transparent';
      canvas.setDimensions({
        width: Math.round(page.canvasSettings.width * zoom),
        height: Math.round(page.canvasSettings.height * zoom)
      });

      const result = canvas.loadFromJSON(json || EMPTY_FABRIC_JSON);
      if (result && typeof (result as Promise<fabric.Canvas>).then === 'function') {
        await result;
      }

      canvas.getObjects().forEach(applyControls);
      canvas.setZoom(zoom);
      canvas.discardActiveObject();
      canvas.requestRenderAll();

      isRestoringRef.current = false;
      updateSelectionState();
    },
    [updateSelectionState, zoom]
  );

  // Initialize Canvas
  useEffect(() => {
    const canvasElement = document.getElementById('main-diagram-canvas') as HTMLCanvasElement;
    if (!canvasElement) return;

    const canvas = new fabric.Canvas(canvasElement, {
      width: activeSettings.width,
      height: activeSettings.height,
      backgroundColor: 'transparent',
      preserveObjectStacking: true,
      selection: true,
      fireRightClick: true,
      stopContextMenu: true
    });

    canvasRef.current = canvas;

    const current = projectRef.current.pages.find((p) => p.id === projectRef.current.activePageId) || projectRef.current.pages[0];
    restoreJsonToCanvas(current.fabricJson, current);

    // Initialize history for active page if not present
    if (!historyRef.current[current.id]) {
      historyRef.current[current.id] = { entries: [current.fabricJson], index: 0 };
    }

    const onStateModified = () => {
      updateSelectionState();
      recordCanvasState(true);
    };

    canvas.on('selection:created', updateSelectionState);
    canvas.on('selection:updated', updateSelectionState);
    canvas.on('selection:cleared', updateSelectionState);
    canvas.on('object:modified', onStateModified);
    canvas.on('object:removed', onStateModified);
    canvas.on('text:changed', onStateModified);

    // Smooth stage panning (Alt + Drag, Middle Mouse, or Space + Drag)
    canvas.on('mouse:down', (event) => {
      const pointerEvent = event.e as MouseEvent;
      if (pointerEvent.altKey || pointerEvent.button === 1 || isSpacePressedRef.current) {
        isPanningRef.current = true;
        lastPanPointRef.current = { x: pointerEvent.clientX, y: pointerEvent.clientY };
        canvas.defaultCursor = 'grabbing';
      }
    });

    canvas.on('mouse:move', (event) => {
      if (!isPanningRef.current || !lastPanPointRef.current) return;
      const pointerEvent = event.e as MouseEvent;
      const dx = pointerEvent.clientX - lastPanPointRef.current.x;
      const dy = pointerEvent.clientY - lastPanPointRef.current.y;

      // Pan the outer stage container so paper & canvas stay in sync without clipping
      stageRef.current?.panBy(dx, dy);
      lastPanPointRef.current = { x: pointerEvent.clientX, y: pointerEvent.clientY };
    });

    canvas.on('mouse:up', () => {
      isPanningRef.current = false;
      lastPanPointRef.current = null;
      canvas.defaultCursor = 'default';
    });

    return () => {
      canvas.dispose();
      canvasRef.current = null;
    };
  }, []);

  // Update canvas zoom and dimensions synchronously (preventing double-scaling coordinate shift)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.setDimensions({
      width: Math.round(activeSettings.width * zoom),
      height: Math.round(activeSettings.height * zoom)
    });
    canvas.setZoom(zoom);
    canvas.requestRenderAll();
  }, [activeSettings.height, activeSettings.width, zoom]);

  // Page Switch effect
  useEffect(() => {
    const current = project.pages.find((page) => page.id === project.activePageId);
    if (current && canvasRef.current) {
      restoreJsonToCanvas(current.fabricJson, current);
    }
  }, [project.activePageId]);

  const addObjectToCanvas = useCallback(
    (object: fabric.FabricObject) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      applyControls(object);
      canvas.add(object);
      canvas.setActiveObject(object);
      canvas.requestRenderAll();
      recordCanvasState(true);
      updateSelectionState();
    },
    [recordCanvasState, updateSelectionState]
  );

  const addSvgShape = useCallback(
    async (shape: ShapeId, x: number, y: number) => {
      const rawSvg = SVG_SHAPES[shape];
      const canvas = canvasRef.current;
      if (!rawSvg || !canvas) return;

      try {
        const cleanSvg = sanitizeSvg(rawSvg);
        const loaded = await fabric.loadSVGFromString(cleanSvg);
        const objects = loaded.objects.filter(Boolean) as fabric.FabricObject[];
        const group = fabric.util.groupSVGElements(objects, loaded.options);
        group.set({
          left: x,
          top: y,
          originX: 'center',
          originY: 'center'
        });
        addObjectToCanvas(group);
      } catch (err) {
        console.error(`Failed to load SVG shape ${shape}:`, err);
      }
    },
    [addObjectToCanvas]
  );

  const addShape = useCallback(
    async (shape: ShapeId, coords?: { x: number; y: number }) => {
      if (shape === 'select') {
        setActiveTool('select');
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;

      const center = coords || {
        x: activeSettings.width / 2,
        y: activeSettings.height / 2
      };

      const base = {
        left: center.x,
        top: center.y,
        originX: 'center' as const,
        originY: 'center' as const,
        fill: '#f8fafc',
        stroke: '#475569',
        strokeWidth: 2
      };

      if (SVG_SHAPES[shape]) {
        await addSvgShape(shape, center.x, center.y);
        return;
      }

      switch (shape) {
        case 'rect':
          addObjectToCanvas(new fabric.Rect({ ...base, width: 150, height: 84 }));
          break;
        case 'roundRect':
          addObjectToCanvas(new fabric.Rect({ ...base, width: 150, height: 84, rx: 12, ry: 12 }));
          break;
        case 'ellipse':
          addObjectToCanvas(new fabric.Ellipse({ ...base, rx: 78, ry: 44 }));
          break;
        case 'diamond':
          addObjectToCanvas(
            new fabric.Polygon(
              [
                { x: 75, y: 0 },
                { x: 150, y: 45 },
                { x: 75, y: 90 },
                { x: 0, y: 45 }
              ],
              { ...base, left: center.x - 75, top: center.y - 45, originX: 'left', originY: 'top' }
            )
          );
          break;
        case 'triangle':
          addObjectToCanvas(new fabric.Triangle({ ...base, width: 120, height: 110 }));
          break;
        case 'text':
          addObjectToCanvas(
            new fabric.Textbox('Type something...', {
              ...base,
              width: 190,
              fill: '#111827',
              strokeWidth: 0,
              fontSize: 24,
              fontFamily: 'Inter',
              textAlign: 'center'
            })
          );
          break;
        case 'sticky':
          addObjectToCanvas(
            new fabric.Textbox('Note...', {
              ...base,
              width: 170,
              fill: '#111827',
              stroke: '#d97706',
              strokeWidth: 1,
              backgroundColor: '#fef3c7',
              fontSize: 20,
              fontFamily: 'Inter',
              padding: 12
            })
          );
          break;
        case 'line':
          addObjectToCanvas(
            new fabric.Line([center.x - 80, center.y, center.x + 80, center.y], {
              stroke: '#475569',
              strokeWidth: 3,
              fill: '',
              originX: 'center',
              originY: 'center'
            })
          );
          break;
        case 'arrow':
          addObjectToCanvas(
            new fabric.Path('M 0 0 L 150 0 M 132 -10 L 150 0 L 132 10', {
              left: center.x - 75,
              top: center.y,
              stroke: '#475569',
              strokeWidth: 3,
              fill: '',
              strokeLineCap: 'round',
              strokeLineJoin: 'round'
            })
          );
          break;
        default:
          break;
      }
    },
    [activeSettings.height, activeSettings.width, addObjectToCanvas, addSvgShape]
  );

  const applyToObjectAndChildren = useCallback(
    (object: fabric.FabricObject, values: Record<string, unknown>) => {
      object.set(values);
      if ((object as fabric.Group).getObjects) {
        const children = (object as fabric.Group).getObjects();
        children.forEach((child, index) => {
          // If shape is a cylinder, preserve slightly distinct lid opacity
          if (values.fill && index === 1 && child.type === 'ellipse') {
            child.set({ fill: values.fill, opacity: 0.88 });
          } else {
            child.set(values);
          }
          child.dirty = true;
        });
      }
      object.dirty = true;
      applyControls(object);
      object.setCoords();
    },
    []
  );

  const updateActiveObject = useCallback(
    (values: Record<string, unknown>) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (!canvas || !activeObject) return;

      if (activeObject.type === 'activeselection') {
        const sel = activeObject as fabric.ActiveSelection;
        sel.getObjects().forEach((obj) => {
          applyToObjectAndChildren(obj, values);
        });
        sel.dirty = true;
        sel.setCoords();
      } else {
        applyToObjectAndChildren(activeObject, values);
      }

      canvas.requestRenderAll();
      recordCanvasState(true);
      updateSelectionState();
    },
    [applyToObjectAndChildren, recordCanvasState, updateSelectionState]
  );

  const updateActiveText = useCallback(
    (values: Record<string, unknown>) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (!canvas || !activeObject) return;

      if (activeObject.type === 'activeselection') {
        const sel = activeObject as fabric.ActiveSelection;
        sel.getObjects().forEach((obj) => {
          if (isTextObject(obj)) {
            obj.set(values);
            obj.dirty = true;
            obj.setCoords();
          }
        });
        sel.dirty = true;
        sel.setCoords();
      } else if (isTextObject(activeObject)) {
        activeObject.set(values);
        activeObject.dirty = true;
        activeObject.setCoords();
      }

      canvas.requestRenderAll();
      recordCanvasState(true);
      updateSelectionState();
    },
    [recordCanvasState, updateSelectionState]
  );

  const removeSelection = useCallback(() => {
    const canvas = canvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!canvas || !activeObject) return;

    if (activeObject.type === 'activeselection') {
      (activeObject as fabric.ActiveSelection).getObjects().forEach((obj) => canvas.remove(obj));
    } else {
      canvas.remove(activeObject);
    }

    canvas.discardActiveObject();
    canvas.requestRenderAll();
    recordCanvasState(true);
    updateSelectionState();
  }, [recordCanvasState, updateSelectionState]);

  const duplicateSelection = useCallback(async () => {
    const canvas = canvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!canvas || !activeObject) return;

    const clone = await activeObject.clone();
    clone.set({
      left: Number(clone.left || 0) + 24,
      top: Number(clone.top || 0) + 24
    });
    addObjectToCanvas(clone);
  }, [addObjectToCanvas]);

  const reorderSelection = useCallback(
    (mode: 'front' | 'forward' | 'backward' | 'back') => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (!canvas || !activeObject) return;

      if (mode === 'front') canvas.bringObjectToFront(activeObject);
      if (mode === 'forward') canvas.bringObjectForward(activeObject);
      if (mode === 'backward') canvas.sendObjectBackwards(activeObject);
      if (mode === 'back') canvas.sendObjectToBack(activeObject);

      canvas.requestRenderAll();
      recordCanvasState(true);
    },
    [recordCanvasState]
  );

  // Robust undo/redo fixing history truncation
  const undo = useCallback(async () => {
    const pageId = projectRef.current.activePageId;
    const history = historyRef.current[pageId];
    const page = projectRef.current.pages.find((p) => p.id === pageId);
    if (!history || !page || history.index <= 0) return;

    history.index -= 1;
    const targetState = history.entries[history.index];
    await restoreJsonToCanvas(targetState, page);

    // Update project state without pushing to history!
    const nextProject = {
      ...projectRef.current,
      pages: projectRef.current.pages.map((p) => (p.id === pageId ? { ...p, fabricJson: targetState } : p))
    };
    projectRef.current = nextProject;
    setProject(nextProject);
    storageService.scheduleAutoSave(nextProject);
  }, [restoreJsonToCanvas]);

  const redo = useCallback(async () => {
    const pageId = projectRef.current.activePageId;
    const history = historyRef.current[pageId];
    const page = projectRef.current.pages.find((p) => p.id === pageId);
    if (!history || !page || history.index >= history.entries.length - 1) return;

    history.index += 1;
    const targetState = history.entries[history.index];
    await restoreJsonToCanvas(targetState, page);

    // Update project state without pushing to history!
    const nextProject = {
      ...projectRef.current,
      pages: projectRef.current.pages.map((p) => (p.id === pageId ? { ...p, fabricJson: targetState } : p))
    };
    projectRef.current = nextProject;
    setProject(nextProject);
    storageService.scheduleAutoSave(nextProject);
  }, [restoreJsonToCanvas]);

  const activeHistory = historyRef.current[project.activePageId];
  const canUndo = Boolean(activeHistory && activeHistory.index > 0);
  const canRedo = Boolean(activeHistory && activeHistory.index < activeHistory.entries.length - 1);

  // Keyboard Shortcuts (including Arrow key nudging)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (isEditableDomTarget(event.target) || isTextEditing(activeObject)) return;

      if (event.code === 'Space' && !isEditableDomTarget(event.target)) {
        isSpacePressedRef.current = true;
      }

      // Nudge selected objects with arrow keys
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        if (!canvas || !activeObject) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        if (event.key === 'ArrowUp') activeObject.top = (activeObject.top || 0) - step;
        if (event.key === 'ArrowDown') activeObject.top = (activeObject.top || 0) + step;
        if (event.key === 'ArrowLeft') activeObject.left = (activeObject.left || 0) - step;
        if (event.key === 'ArrowRight') activeObject.left = (activeObject.left || 0) + step;
        activeObject.setCoords();
        canvas.requestRenderAll();
        recordCanvasState(true);
        return;
      }

      const meta = event.metaKey || event.ctrlKey;

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        removeSelection();
      }

      if (!meta) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && event.shiftKey) {
        event.preventDefault();
        redo();
      } else if (key === 'z') {
        event.preventDefault();
        undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      } else if (key === 'd') {
        event.preventDefault();
        duplicateSelection();
      } else if (key === 's') {
        event.preventDefault();
        storageService.saveProjectImmediate(projectRef.current).then(() => {
          setIsUnsaved(false);
        });
      } else if (key === 'k') {
        event.preventDefault();
        setShowAiPrompt((prev) => !prev);
      } else if (key === 'a') {
        if (!canvas) return;
        event.preventDefault();
        canvas.discardActiveObject();
        const activeSelection = new fabric.ActiveSelection(canvas.getObjects(), { canvas });
        canvas.setActiveObject(activeSelection);
        canvas.requestRenderAll();
        updateSelectionState();
      } else if (key === '=' || key === '+') {
        event.preventDefault();
        setZoom((current) => Math.min(2, Number((current + 0.1).toFixed(2))));
      } else if (key === '-') {
        event.preventDefault();
        setZoom((current) => Math.max(0.5, Number((current - 0.1).toFixed(2))));
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        isSpacePressedRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [duplicateSelection, redo, recordCanvasState, removeSelection, undo, updateSelectionState]);

  const updateCanvasSettings = useCallback(
    (values: Partial<CanvasSettings>) => {
      const nextProject: DiagramProject = {
        ...projectRef.current,
        updatedAt: new Date().toISOString(),
        pages: projectRef.current.pages.map((p) =>
          p.id === projectRef.current.activePageId
            ? { ...p, canvasSettings: { ...p.canvasSettings, ...values } }
            : p
        )
      };
      projectRef.current = nextProject;
      setProject(nextProject);
      storageService.scheduleAutoSave(nextProject);
      setIsUnsaved(true);
    },
    []
  );

  const applyPaperPreset = useCallback(
    (presetId: string) => {
      const preset = PAPER_PRESETS.find((p) => p.id === presetId) || PAPER_PRESETS[0];
      const landscape = activeSettings.orientation === 'landscape';
      updateCanvasSettings({
        paperPreset: preset.id,
        width: landscape ? Math.max(preset.width, preset.height) : Math.min(preset.width, preset.height),
        height: landscape ? Math.min(preset.width, preset.height) : Math.max(preset.width, preset.height)
      });
    },
    [activeSettings.orientation, updateCanvasSettings]
  );

  const toggleOrientation = useCallback(
    (orientation: Orientation) => {
      const landscape = orientation === 'landscape';
      const width = landscape
        ? Math.max(activeSettings.width, activeSettings.height)
        : Math.min(activeSettings.width, activeSettings.height);
      const height = landscape
        ? Math.min(activeSettings.width, activeSettings.height)
        : Math.max(activeSettings.width, activeSettings.height);
      updateCanvasSettings({ orientation, width, height });
    },
    [activeSettings.height, activeSettings.width, updateCanvasSettings]
  );

  const switchPage = useCallback(
    (pageId: string) => {
      recordCanvasState(false);
      canvasRef.current?.discardActiveObject();
      canvasRef.current?.requestRenderAll();
      const nextProject = { ...projectRef.current, activePageId: pageId };
      projectRef.current = nextProject;
      setProject(nextProject);
    },
    [recordCanvasState]
  );

  const addPage = useCallback(() => {
    recordCanvasState(false);
    canvasRef.current?.discardActiveObject();
    canvasRef.current?.requestRenderAll();
    const pageId = createId('page');
    const newPage: DiagramPage = {
      id: pageId,
      name: `Page ${projectRef.current.pages.length + 1}`,
      fabricJson: EMPTY_FABRIC_JSON,
      canvasSettings: { ...activeSettings }
    };

    const nextProject: DiagramProject = {
      ...projectRef.current,
      activePageId: pageId,
      pages: [...projectRef.current.pages, newPage],
      updatedAt: new Date().toISOString()
    };

    projectRef.current = nextProject;
    setProject(nextProject);
    historyRef.current[pageId] = { entries: [EMPTY_FABRIC_JSON], index: 0 };
    storageService.scheduleAutoSave(nextProject);
  }, [activeSettings, recordCanvasState]);

  const renamePage = useCallback((pageId: string, newName: string) => {
    const nextProject: DiagramProject = {
      ...projectRef.current,
      pages: projectRef.current.pages.map((p) => (p.id === pageId ? { ...p, name: newName } : p))
    };
    projectRef.current = nextProject;
    setProject(nextProject);
    storageService.scheduleAutoSave(nextProject);
  }, []);

  const duplicatePage = useCallback(() => {
    recordCanvasState(false);
    const pageId = createId('page');
    const current = projectRef.current.pages.find((p) => p.id === projectRef.current.activePageId) || projectRef.current.pages[0];

    const duplicated: DiagramPage = {
      ...current,
      id: pageId,
      name: `${current.name} (Copy)`,
      fabricJson: JSON.parse(JSON.stringify(current.fabricJson))
    };

    const nextProject: DiagramProject = {
      ...projectRef.current,
      activePageId: pageId,
      pages: [...projectRef.current.pages, duplicated],
      updatedAt: new Date().toISOString()
    };

    projectRef.current = nextProject;
    setProject(nextProject);
    historyRef.current[pageId] = { entries: [duplicated.fabricJson], index: 0 };
    storageService.scheduleAutoSave(nextProject);
  }, [recordCanvasState]);

  const deletePage = useCallback(() => {
    if (project.pages.length <= 1) return;
    const deletedId = project.activePageId;
    const remaining = project.pages.filter((p) => p.id !== deletedId);
    const nextProject: DiagramProject = {
      ...projectRef.current,
      activePageId: remaining[0].id,
      pages: remaining,
      updatedAt: new Date().toISOString()
    };

    delete historyRef.current[deletedId];
    projectRef.current = nextProject;
    setProject(nextProject);
    storageService.scheduleAutoSave(nextProject);
  }, [project.activePageId, project.pages]);

  const exportProjectJson = useCallback(() => {
    recordCanvasState(false);
    downloadBlob(
      `${project.title.replace(/\s+/g, '-').toLowerCase()}.json`,
      'application/json',
      JSON.stringify(projectRef.current, null, 2)
    );
    setIsUnsaved(false);
  }, [project.title, recordCanvasState]);

  // High-fidelity image export (independent of user zoom or panning, including paper grid)
  const exportImage = useCallback(
    (format: 'png' | 'jpeg') => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const prevZoom = canvas.getZoom();
      const prevVpt = canvas.viewportTransform ? [...canvas.viewportTransform] : [1, 0, 0, 1, 0, 0];
      const prevBg = canvas.backgroundColor;
      const multiplier = 2;

      // Ensure underlying bitmap buffer resolution matches exact paper resolution
      canvas.setDimensions({
        width: activeSettings.width,
        height: activeSettings.height
      });
      canvas.setZoom(1);
      canvas.viewportTransform = [1, 0, 0, 1, 0, 0];
      canvas.backgroundColor = 'transparent';
      canvas.renderAll();

      const fgCanvas = canvas.toCanvasElement(multiplier);
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = activeSettings.width * multiplier;
      exportCanvas.height = activeSettings.height * multiplier;

      const ctx = exportCanvas.getContext('2d');
      let dataUrl: string;

      if (ctx) {
        // 1. Paint solid paper background
        ctx.fillStyle = activeSettings.background;
        ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

        // 2. Paint active grid overlay matching styles.css
        ctx.save();
        ctx.scale(multiplier, multiplier);

        if (activeSettings.gridMode === 'line') {
          ctx.fillStyle = 'rgba(71, 85, 105, 0.12)';
          for (let x = 0; x < activeSettings.width; x += 16) {
            ctx.fillRect(x, 0, 1, activeSettings.height);
          }
          for (let y = 0; y < activeSettings.height; y += 16) {
            ctx.fillRect(0, y, activeSettings.width, 1);
          }

          ctx.fillStyle = 'rgba(71, 85, 105, 0.22)';
          for (let x = 0; x < activeSettings.width; x += 80) {
            ctx.fillRect(x, 0, 1, activeSettings.height);
          }
          for (let y = 0; y < activeSettings.height; y += 80) {
            ctx.fillRect(0, y, activeSettings.width, 1);
          }
        } else if (activeSettings.gridMode === 'dot') {
          ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
          for (let x = 10; x < activeSettings.width; x += 20) {
            for (let y = 10; y < activeSettings.height; y += 20) {
              ctx.beginPath();
              ctx.arc(x, y, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        ctx.restore();

        // 3. Composite transparent Fabric diagram layer on top
        ctx.drawImage(fgCanvas, 0, 0);
        dataUrl = exportCanvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.95);
      } else {
        canvas.backgroundColor = activeSettings.background;
        canvas.renderAll();
        dataUrl = canvas.toDataURL({
          format,
          quality: 0.95,
          multiplier
        });
      }

      // Restore active viewport state
      canvas.setDimensions({
        width: Math.round(activeSettings.width * prevZoom),
        height: Math.round(activeSettings.height * prevZoom)
      });
      canvas.setZoom(prevZoom);
      canvas.viewportTransform = prevVpt as [number, number, number, number, number, number];
      canvas.backgroundColor = prevBg;
      canvas.renderAll();

      downloadDataUrl(
        `${activePage.name.replace(/\s+/g, '-').toLowerCase()}.${format === 'jpeg' ? 'jpg' : 'png'}`,
        dataUrl
      );
    },
    [activePage.name, activeSettings.background, activeSettings.gridMode, activeSettings.height, activeSettings.width]
  );

  const exportSvg = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prevZoom = canvas.getZoom();
    const prevVpt = canvas.viewportTransform ? [...canvas.viewportTransform] : [1, 0, 0, 1, 0, 0];

    canvas.setDimensions({
      width: activeSettings.width,
      height: activeSettings.height
    });
    canvas.setZoom(1);
    canvas.viewportTransform = [1, 0, 0, 1, 0, 0];
    canvas.renderAll();

    let svgData = canvas.toSVG({
      width: `${activeSettings.width}px`,
      height: `${activeSettings.height}px`,
      viewBox: { x: 0, y: 0, width: activeSettings.width, height: activeSettings.height }
    });

    // Inject paper background & active grid pattern behind Fabric SVG shapes
    const bgHex = activeSettings.background.replace(/"/g, '');
    let gridOverlayMarkup = `<rect width="100%" height="100%" fill="${bgHex}" />`;
    if (activeSettings.gridMode === 'line') {
      gridOverlayMarkup = `
<defs>
  <pattern id="dc-grid-minor" width="16" height="16" patternUnits="userSpaceOnUse">
    <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(71, 85, 105, 0.12)" stroke-width="1" />
  </pattern>
  <pattern id="dc-grid-major" width="80" height="80" patternUnits="userSpaceOnUse">
    <rect width="80" height="80" fill="url(#dc-grid-minor)" />
    <path d="M 80 0 L 0 0 0 80" fill="none" stroke="rgba(71, 85, 105, 0.22)" stroke-width="1" />
  </pattern>
</defs>
<rect width="100%" height="100%" fill="${bgHex}" />
<rect width="100%" height="100%" fill="url(#dc-grid-major)" />`;
    } else if (activeSettings.gridMode === 'dot') {
      gridOverlayMarkup = `
<defs>
  <pattern id="dc-grid-dot" width="20" height="20" patternUnits="userSpaceOnUse">
    <circle cx="10" cy="10" r="1.5" fill="rgba(71, 85, 105, 0.45)" />
  </pattern>
</defs>
<rect width="100%" height="100%" fill="${bgHex}" />
<rect width="100%" height="100%" fill="url(#dc-grid-dot)" />`;
    }

    svgData = svgData.replace(/(<svg\b[^>]*>)/i, `$1${gridOverlayMarkup}`);

    canvas.setDimensions({
      width: Math.round(activeSettings.width * prevZoom),
      height: Math.round(activeSettings.height * prevZoom)
    });
    canvas.setZoom(prevZoom);
    canvas.viewportTransform = prevVpt as [number, number, number, number, number, number];
    canvas.renderAll();

    downloadBlob(`${activePage.name.replace(/\s+/g, '-').toLowerCase()}.svg`, 'image/svg+xml', svgData);
  }, [activePage.name, activeSettings.background, activeSettings.gridMode, activeSettings.height, activeSettings.width]);

  const handleImportSuccess = useCallback(
    (imported: DiagramProject) => {
      projectRef.current = imported;
      setProject(imported);
      historyRef.current = {};
      imported.pages.forEach((p) => {
        historyRef.current[p.id] = { entries: [p.fabricJson], index: 0 };
      });
      storageService.saveProjectImmediate(imported);
      setIsUnsaved(false);
    },
    []
  );

  const handleInsertAiObjects = useCallback(
    (objects: fabric.FabricObject[]) => {
      const canvas = canvasRef.current;
      if (!canvas || objects.length === 0) return;

      canvas.discardActiveObject();
      objects.forEach((obj) => {
        applyControls(obj);
        canvas.add(obj);
      });

      const activeSel = new fabric.ActiveSelection(objects, { canvas });
      canvas.setActiveObject(activeSel);
      canvas.requestRenderAll();
      recordCanvasState(true);
      updateSelectionState();
    },
    [recordCanvasState, updateSelectionState]
  );

  const centerDiagramOnPaper = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const objects = canvas.getObjects();
    if (objects.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    objects.forEach((obj) => {
      const bound = obj.getBoundingRect();
      if (bound.left < minX) minX = bound.left;
      if (bound.top < minY) minY = bound.top;
      if (bound.left + bound.width > maxX) maxX = bound.left + bound.width;
      if (bound.top + bound.height > maxY) maxY = bound.top + bound.height;
    });

    const clusterW = maxX - minX;
    const clusterH = maxY - minY;
    const currentCenterX = minX + clusterW / 2;
    const currentCenterY = minY + clusterH / 2;

    const deltaX = activeSettings.width / 2 - currentCenterX;
    const deltaY = activeSettings.height / 2 - currentCenterY;

    objects.forEach((obj) => {
      obj.left = (obj.left || 0) + deltaX;
      obj.top = (obj.top || 0) + deltaY;
      obj.setCoords();
    });

    canvas.requestRenderAll();
    recordCanvasState(true);
  }, [activeSettings.height, activeSettings.width, recordCanvasState]);

  const getCanvasPointer = useCallback((e: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    if (typeof (canvas as any).getScenePoint === 'function') {
      return (canvas as any).getScenePoint(e);
    }
    if (typeof (canvas as any).getPointer === 'function') {
      return (canvas as any).getPointer(e);
    }
    return null;
  }, []);

  return (
    <div className="flex h-[100dvh] max-h-screen flex-col overflow-hidden bg-slate-100 text-slate-800">
      <Header
        projectTitle={project.title}
        isUnsaved={isUnsaved}
        zoom={zoom}
        canUndo={canUndo}
        canRedo={canRedo}
        gridMode={activeSettings.gridMode}
        onUndo={undo}
        onRedo={redo}
        onDuplicate={duplicateSelection}
        onDelete={removeSelection}
        onZoomChange={setZoom}
        onToggleGrid={() =>
          updateCanvasSettings({
            gridMode: activeSettings.gridMode === 'line' ? 'dot' : activeSettings.gridMode === 'dot' ? 'none' : 'line'
          })
        }
        onReorder={reorderSelection}
        onOpenImport={() => setShowImportDialog(true)}
        onExportJson={exportProjectJson}
        onExportImage={exportImage}
        onExportSvg={exportSvg}
        onOpenAiPrompt={() => setShowAiPrompt(true)}
      />

      <main className="flex min-h-0 flex-1">
        <SidebarShapeLibrary activeTool={activeTool} onAddShape={addShape} />

        <CanvasStage
          ref={stageRef}
          settings={activeSettings}
          zoom={zoom}
          onDropShape={addShape}
          getCanvasPointer={getCanvasPointer}
          onZoomChange={setZoom}
        />

        <aside className="w-80 shrink-0 border-l border-slate-200 bg-slate-50 select-none">
          <div className="flex h-11 border-b border-slate-200 bg-white">
            <div className="grid flex-1 place-items-center text-xs font-bold uppercase tracking-wider text-slate-700">
              {selection.kind === 'none' ? 'Canvas Settings' : selection.kind === 'multi' ? 'Group Selection' : 'Style Inspector'}
            </div>
          </div>
          <div className="h-[calc(100dvh-6.75rem)] overflow-y-auto p-4">
            {selection.kind === 'none' ? (
              <CanvasInspector
                settings={activeSettings}
                onChange={updateCanvasSettings}
                onPreset={applyPaperPreset}
                onOrientation={toggleOrientation}
                onCenterDiagram={centerDiagramOnPaper}
              />
            ) : (
              <StyleInspector
                selection={selection}
                onShapeChange={updateActiveObject}
                onTextChange={updateActiveText}
              />
            )}
          </div>
        </aside>
      </main>

      <FooterPageBar
        pages={project.pages}
        activePageId={project.activePageId}
        onSwitchPage={switchPage}
        onAddPage={addPage}
        onRenamePage={renamePage}
        onDuplicatePage={duplicatePage}
        onDeletePage={deletePage}
      />

      <ImportModal
        isOpen={showImportDialog}
        onClose={() => setShowImportDialog(false)}
        onImportSuccess={handleImportSuccess}
      />

      <AiPromptBar
        isOpen={showAiPrompt}
        onClose={() => setShowAiPrompt(false)}
        onInsertObjects={handleInsertAiObjects}
        canvasCenter={{ x: activeSettings.width / 2, y: activeSettings.height / 2 }}
      />
    </div>
  );
}

export default App;
