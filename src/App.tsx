import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  BringToFront,
  ChevronDown,
  Circle,
  Copy,
  Diamond,
  Download,
  FileJson,
  FolderOpen,
  Grid3X3,
  ImageDown,
  Italic,
  Layers,
  MousePointer2,
  Plus,
  Redo2,
  Save,
  SendToBack,
  Square,
  StickyNote,
  Trash2,
  Type,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as fabric from 'fabric';

type GridMode = 'line' | 'dot' | 'none';
type Orientation = 'landscape' | 'portrait';
type ShapeId =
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

interface CanvasSettings {
  width: number;
  height: number;
  background: string;
  gridMode: GridMode;
  orientation: Orientation;
  paperPreset: string;
}

interface DiagramPage {
  id: string;
  name: string;
  fabricJson: Record<string, unknown>;
  canvasSettings: CanvasSettings;
}

interface DiagramProject {
  title: string;
  activePageId: string;
  pages: DiagramPage[];
  updatedAt: string;
}

interface SelectionState {
  kind: 'none' | 'shape' | 'text' | 'multi';
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fontStyle: string;
  underline: boolean;
  textAlign: string;
  shadow: boolean;
}

interface HistoryState {
  entries: Record<string, unknown>[];
  index: number;
}

const STORAGE_KEY = 'diagramcraft-project-v1';
const HISTORY_LIMIT = 80;

const PAPER_PRESETS = [
  { id: 'screen', label: '4:3 Screen', width: 1600, height: 1200 },
  { id: 'wide', label: '16:9 Wide', width: 1600, height: 900 },
  { id: 'letter', label: 'US Letter', width: 816, height: 1056 },
  { id: 'a4', label: 'A4', width: 794, height: 1123 },
  { id: 'a3', label: 'A3', width: 1123, height: 1588 }
];

const FONT_FAMILIES = ['Inter', 'Arial', 'Helvetica', 'Georgia', 'Courier New', 'Times New Roman'];

const EMPTY_FABRIC_JSON = { version: '6.0.0', objects: [] };

const SHAPE_LIBRARY: Array<{
  id: ShapeId;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'roundRect', label: 'Rounded rectangle', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'diamond', label: 'Decision', icon: Diamond },
  { id: 'triangle', label: 'Triangle', icon: Layers },
  { id: 'cylinder', label: 'Database', icon: Layers },
  { id: 'document', label: 'Document', icon: FileJson },
  { id: 'cloud', label: 'Cloud', icon: Layers },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'sticky', label: 'Sticky note', icon: StickyNote },
  { id: 'line', label: 'Line', icon: ArrowDownToLine },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpToLine }
];

const SVG_SHAPES: Partial<Record<ShapeId, string>> = {
  cylinder:
    '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="110" viewBox="0 0 140 110"><path d="M20 24c0-11 100-11 100 0v62c0 11-100 11-100 0z" fill="#f8fafc" stroke="#475569" stroke-width="3"/><ellipse cx="70" cy="24" rx="50" ry="14" fill="#ffffff" stroke="#475569" stroke-width="3"/></svg>',
  document:
    '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="100" viewBox="0 0 140 100"><path d="M18 12h104v58c-20-14-35 14-52 0s-32 14-52 0z" fill="#f8fafc" stroke="#475569" stroke-width="3"/></svg>',
  cloud:
    '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="90" viewBox="0 0 150 90"><path d="M46 74h64c18 0 30-10 30-25 0-14-11-25-27-25-6-14-20-22-36-18-12 3-21 12-24 24-18-2-34 8-34 23 0 13 11 21 27 21z" fill="#f8fafc" stroke="#475569" stroke-width="3" stroke-linejoin="round"/></svg>'
};

const initialSelection: SelectionState = {
  kind: 'none',
  fill: '#f8fafc',
  stroke: '#475569',
  strokeWidth: 2,
  opacity: 1,
  fontSize: 22,
  fontFamily: 'Inter',
  fontWeight: 'normal',
  fontStyle: 'normal',
  underline: false,
  textAlign: 'left',
  shadow: false
};

function createId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultCanvasSettings(): CanvasSettings {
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

function createDefaultProject(): DiagramProject {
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

function loadStoredProject(): DiagramProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProject();
    const parsed = JSON.parse(raw) as DiagramProject;
    if (!Array.isArray(parsed.pages) || parsed.pages.length === 0 || !parsed.activePageId) {
      return createDefaultProject();
    }
    return parsed;
  } catch {
    return createDefaultProject();
  }
}

function normalizeImportedProject(value: unknown): DiagramProject | null {
  const candidate = value as Partial<DiagramProject>;
  if (!candidate || !Array.isArray(candidate.pages) || candidate.pages.length === 0) {
    return null;
  }

  const pages = candidate.pages
    .map((page, index) => {
      const source = page as Partial<DiagramPage>;
      if (!source) return null;
      return {
        id: source.id || createId('page'),
        name: source.name || `Page ${index + 1}`,
        fabricJson: source.fabricJson || EMPTY_FABRIC_JSON,
        canvasSettings: {
          ...defaultCanvasSettings(),
          ...(source.canvasSettings || {})
        }
      };
    })
    .filter(Boolean) as DiagramPage[];

  if (pages.length === 0) return null;

  return {
    title: candidate.title || 'Imported Diagram',
    activePageId: pages.some((page) => page.id === candidate.activePageId)
      ? candidate.activePageId!
      : pages[0].id,
    pages,
    updatedAt: new Date().toISOString()
  };
}

function downloadBlob(filename: string, mime: string, content: BlobPart) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function downloadDataUrl(filename: string, dataUrl: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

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

function getObjectColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.startsWith('#') ? value : fallback;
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

function App() {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<fabric.Canvas | null>(null);
  const projectRef = useRef<DiagramProject>(createDefaultProject());
  const historyRef = useRef<Record<string, HistoryState>>({});
  const clipboardRef = useRef<fabric.FabricObject | null>(null);
  const isRestoringRef = useRef(false);
  const isPanningRef = useRef(false);
  const lastPanPointRef = useRef<{ x: number; y: number } | null>(null);

  const [project, setProject] = useState<DiagramProject>(() => loadStoredProject());
  const [selection, setSelection] = useState<SelectionState>(initialSelection);
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<ShapeId>('select');
  const [isUnsaved, setIsUnsaved] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [jsonPaste, setJsonPaste] = useState('');
  const [importError, setImportError] = useState('');

  const activePage = useMemo(
    () => project.pages.find((page) => page.id === project.activePageId) || project.pages[0],
    [project]
  );

  const updateProject = useCallback((updater: (current: DiagramProject) => DiagramProject) => {
    setProject((current) => {
      const next = updater(current);
      projectRef.current = next;
      return next;
    });
  }, []);

  const activeSettings = activePage.canvasSettings;

  const updateSelectionState = useCallback(() => {
    const canvas = canvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!activeObject) {
      setSelection(initialSelection);
      return;
    }

    const activeSelection = activeObject.type === 'activeselection';
    const text = isTextObject(activeObject);
    const shadow = Boolean(activeObject.shadow);

    setSelection({
      kind: activeSelection ? 'multi' : text ? 'text' : 'shape',
      fill: getObjectColor(activeObject.fill, text ? '#111827' : '#f8fafc'),
      stroke: getObjectColor(activeObject.stroke, '#475569'),
      strokeWidth: Number(activeObject.strokeWidth || 0),
      opacity: Number(activeObject.opacity ?? 1),
      fontSize: Number((activeObject as fabric.Textbox).fontSize || 22),
      fontFamily: String((activeObject as fabric.Textbox).fontFamily || 'Inter'),
      fontWeight: String((activeObject as fabric.Textbox).fontWeight || 'normal'),
      fontStyle: String((activeObject as fabric.Textbox).fontStyle || 'normal'),
      underline: Boolean((activeObject as fabric.Textbox).underline),
      textAlign: String((activeObject as fabric.Textbox).textAlign || 'left'),
      shadow
    });
  }, []);

  const getCanvasJson = useCallback(() => {
    const canvas = canvasRef.current;
    return canvas ? (canvas.toJSON() as Record<string, unknown>) : EMPTY_FABRIC_JSON;
  }, []);

  const persistCanvasToPage = useCallback(
    (markUnsaved = true) => {
      if (isRestoringRef.current) return;
      const canvasJson = getCanvasJson();
      const currentProject = projectRef.current;
      const activeId = currentProject.activePageId;

      const nextProject = {
        ...currentProject,
        updatedAt: new Date().toISOString(),
        pages: currentProject.pages.map((page) =>
          page.id === activeId ? { ...page, fabricJson: canvasJson } : page
        )
      };
      projectRef.current = nextProject;
      setProject(nextProject);

      const history = historyRef.current[activeId] || { entries: [], index: -1 };
      const trimmedEntries = history.entries.slice(0, history.index + 1);
      const previous = trimmedEntries[trimmedEntries.length - 1];
      if (JSON.stringify(previous) !== JSON.stringify(canvasJson)) {
        trimmedEntries.push(canvasJson);
        if (trimmedEntries.length > HISTORY_LIMIT) trimmedEntries.shift();
        historyRef.current[activeId] = {
          entries: trimmedEntries,
          index: trimmedEntries.length - 1
        };
      }

      if (markUnsaved) setIsUnsaved(true);
    },
    [getCanvasJson]
  );

  const restoreJsonToCanvas = useCallback(
    async (json: Record<string, unknown>, page: DiagramPage) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      isRestoringRef.current = true;
      canvas.clear();
      canvas.setDimensions({ width: page.canvasSettings.width, height: page.canvasSettings.height });
      canvas.setDimensions(
        {
          width: page.canvasSettings.width * zoom,
          height: page.canvasSettings.height * zoom
        },
        { cssOnly: true }
      );
      canvas.backgroundColor = page.canvasSettings.background;

      const result = canvas.loadFromJSON(json || EMPTY_FABRIC_JSON);
      if (result && typeof (result as Promise<fabric.Canvas>).then === 'function') {
        await result;
      }

      canvas.getObjects().forEach(applyControls);
      canvas.setZoom(zoom);
      canvas.discardActiveObject();
      canvas.renderAll();
      historyRef.current[page.id] ||= { entries: [json || EMPTY_FABRIC_JSON], index: 0 };
      isRestoringRef.current = false;
      updateSelectionState();
    },
    [updateSelectionState, zoom]
  );

  const loadPage = useCallback(
    async (page: DiagramPage) => {
      await restoreJsonToCanvas(page.fabricJson, page);
    },
    [restoreJsonToCanvas]
  );

  useEffect(() => {
    projectRef.current = project;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  }, [project]);

  useEffect(() => {
    const canvasElement = canvasElementRef.current;
    if (!canvasElement) return;

    const canvas = new fabric.Canvas(canvasElement, {
      width: activeSettings.width,
      height: activeSettings.height,
      backgroundColor: activeSettings.background,
      preserveObjectStacking: true,
      selection: true,
      fireRightClick: true,
      stopContextMenu: true
    });

    canvasRef.current = canvas;
    loadPage(activePage);

    const markChanged = () => {
      updateSelectionState();
      persistCanvasToPage(true);
    };

    canvas.on('selection:created', updateSelectionState);
    canvas.on('selection:updated', updateSelectionState);
    canvas.on('selection:cleared', updateSelectionState);
    canvas.on('object:modified', markChanged);
    canvas.on('object:removed', markChanged);
    canvas.on('text:changed', markChanged);
    canvas.on('mouse:down', (event) => {
      const pointerEvent = event.e as MouseEvent;
      if (pointerEvent.altKey || pointerEvent.button === 1) {
        isPanningRef.current = true;
        lastPanPointRef.current = { x: pointerEvent.clientX, y: pointerEvent.clientY };
        canvas.defaultCursor = 'grabbing';
      }
    });
    canvas.on('mouse:move', (event) => {
      if (!isPanningRef.current || !lastPanPointRef.current) return;
      const pointerEvent = event.e as MouseEvent;
      const delta = {
        x: pointerEvent.clientX - lastPanPointRef.current.x,
        y: pointerEvent.clientY - lastPanPointRef.current.y
      };
      canvas.relativePan(new fabric.Point(delta.x, delta.y));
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setZoom(zoom);
    canvas.setDimensions(
      { width: activeSettings.width * zoom, height: activeSettings.height * zoom },
      { cssOnly: true }
    );
    canvas.renderAll();
  }, [activeSettings.height, activeSettings.width, zoom]);

  useEffect(() => {
    const current = project.pages.find((page) => page.id === project.activePageId);
    if (current) loadPage(current);
  }, [loadPage, project.activePageId]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isUnsaved) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isUnsaved]);

  const addObjectToCanvas = useCallback(
    (object: fabric.FabricObject) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      applyControls(object);
      canvas.add(object);
      canvas.setActiveObject(object);
      canvas.renderAll();
      persistCanvasToPage(true);
      updateSelectionState();
    },
    [persistCanvasToPage, updateSelectionState]
  );

  const addSvgShape = useCallback(
    async (shape: ShapeId, x: number, y: number) => {
      const rawSvg = SVG_SHAPES[shape];
      const canvas = canvasRef.current;
      if (!rawSvg || !canvas) return;

      try {
        const loaded = await fabric.loadSVGFromString(rawSvg);
        const objects = loaded.objects.filter(Boolean) as fabric.FabricObject[];
        const group = fabric.util.groupSVGElements(objects, loaded.options);
        group.set({
          left: x,
          top: y,
          originX: 'center',
          originY: 'center'
        });
        addObjectToCanvas(group);
      } catch {
        setImportError(`Could not load ${shape} shape.`);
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
            new fabric.Textbox('Text', {
              ...base,
              width: 190,
              fill: '#111827',
              strokeWidth: 0,
              fontSize: 26,
              fontFamily: 'Inter',
              textAlign: 'center'
            })
          );
          break;
        case 'sticky':
          addObjectToCanvas(
            new fabric.Textbox('Note', {
              ...base,
              width: 170,
              height: 110,
              fill: '#111827',
              stroke: '#d97706',
              strokeWidth: 1,
              backgroundColor: '#fef3c7',
              fontSize: 21,
              fontFamily: 'Inter',
              padding: 14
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
            new fabric.Path('M 0 0 L 150 0 M 132 -11 L 150 0 L 132 11', {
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
      const children = (object as fabric.Group)._objects;
      if (Array.isArray(children)) {
        children.forEach((child) => child.set(values));
      }
      applyControls(object);
    },
    []
  );

  const updateActiveObject = useCallback(
    (values: Record<string, unknown>) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (!canvas || !activeObject) return;

      if (activeObject.type === 'activeselection') {
        const selectionGroup = activeObject as fabric.ActiveSelection;
        selectionGroup.getObjects().forEach((object) => applyToObjectAndChildren(object, values));
      } else {
        applyToObjectAndChildren(activeObject, values);
      }

      canvas.renderAll();
      persistCanvasToPage(true);
      updateSelectionState();
    },
    [applyToObjectAndChildren, persistCanvasToPage, updateSelectionState]
  );

  const updateActiveText = useCallback(
    (values: Record<string, unknown>) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (!canvas || !activeObject || !isTextObject(activeObject)) return;
      activeObject.set(values);
      canvas.renderAll();
      persistCanvasToPage(true);
      updateSelectionState();
    },
    [persistCanvasToPage, updateSelectionState]
  );

  const removeSelection = useCallback(() => {
    const canvas = canvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!canvas || !activeObject) return;

    if (activeObject.type === 'activeselection') {
      (activeObject as fabric.ActiveSelection).getObjects().forEach((object) => canvas.remove(object));
    } else {
      canvas.remove(activeObject);
    }
    canvas.discardActiveObject();
    canvas.renderAll();
    persistCanvasToPage(true);
    updateSelectionState();
  }, [persistCanvasToPage, updateSelectionState]);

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

  const copySelection = useCallback(async () => {
    const activeObject = canvasRef.current?.getActiveObject();
    if (!activeObject) return;
    clipboardRef.current = await activeObject.clone();
  }, []);

  const pasteSelection = useCallback(async () => {
    if (!clipboardRef.current) return;
    const clone = await clipboardRef.current.clone();
    clone.set({
      left: Number(clone.left || 0) + 30,
      top: Number(clone.top || 0) + 30
    });
    clipboardRef.current = clone;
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
      canvas.renderAll();
      persistCanvasToPage(true);
    },
    [persistCanvasToPage]
  );

  const undo = useCallback(async () => {
    const pageId = projectRef.current.activePageId;
    const history = historyRef.current[pageId];
    const page = projectRef.current.pages.find((item) => item.id === pageId);
    if (!history || !page || history.index <= 0) return;
    history.index -= 1;
    await restoreJsonToCanvas(history.entries[history.index], page);
    persistCanvasToPage(true);
  }, [persistCanvasToPage, restoreJsonToCanvas]);

  const redo = useCallback(async () => {
    const pageId = projectRef.current.activePageId;
    const history = historyRef.current[pageId];
    const page = projectRef.current.pages.find((item) => item.id === pageId);
    if (!history || !page || history.index >= history.entries.length - 1) return;
    history.index += 1;
    await restoreJsonToCanvas(history.entries[history.index], page);
    persistCanvasToPage(true);
  }, [persistCanvasToPage, restoreJsonToCanvas]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const canvas = canvasRef.current;
      const activeObject = canvas?.getActiveObject();
      if (isEditableDomTarget(event.target) || isTextEditing(activeObject)) return;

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
      } else if (key === 'c') {
        event.preventDefault();
        copySelection();
      } else if (key === 'v') {
        event.preventDefault();
        pasteSelection();
      } else if (key === 'd') {
        event.preventDefault();
        duplicateSelection();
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

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelection, duplicateSelection, pasteSelection, redo, removeSelection, undo, updateSelectionState]);

  const updateCanvasSettings = useCallback(
    (values: Partial<CanvasSettings>) => {
      updateProject((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        pages: current.pages.map((page) =>
          page.id === current.activePageId
            ? { ...page, canvasSettings: { ...page.canvasSettings, ...values } }
            : page
        )
      }));
      const canvas = canvasRef.current;
      if (canvas && values.background) {
        canvas.backgroundColor = values.background;
        canvas.renderAll();
      }
      setIsUnsaved(true);
    },
    [updateProject]
  );

  const applyPaperPreset = useCallback(
    (presetId: string) => {
      const preset = PAPER_PRESETS.find((item) => item.id === presetId) || PAPER_PRESETS[0];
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
    async (pageId: string) => {
      persistCanvasToPage(false);
      updateProject((current) => ({ ...current, activePageId: pageId }));
    },
    [persistCanvasToPage, updateProject]
  );

  const addPage = useCallback(() => {
    persistCanvasToPage(false);
    const pageId = createId('page');
    updateProject((current) => ({
      ...current,
      activePageId: pageId,
      updatedAt: new Date().toISOString(),
      pages: [
        ...current.pages,
        {
          id: pageId,
          name: `Page ${current.pages.length + 1}`,
          fabricJson: EMPTY_FABRIC_JSON,
          canvasSettings: { ...activeSettings }
        }
      ]
    }));
    historyRef.current[pageId] = { entries: [EMPTY_FABRIC_JSON], index: 0 };
    setIsUnsaved(true);
  }, [activeSettings, persistCanvasToPage, updateProject]);

  const renamePage = useCallback(() => {
    const nextName = window.prompt('Page name', activePage.name);
    if (!nextName?.trim()) return;
    updateProject((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      pages: current.pages.map((page) =>
        page.id === current.activePageId ? { ...page, name: nextName.trim() } : page
      )
    }));
    setIsUnsaved(true);
  }, [activePage.name, updateProject]);

  const duplicatePage = useCallback(() => {
    persistCanvasToPage(false);
    const pageId = createId('page');
    updateProject((current) => {
      const page = current.pages.find((item) => item.id === current.activePageId) || current.pages[0];
      return {
        ...current,
        activePageId: pageId,
        updatedAt: new Date().toISOString(),
        pages: [
          ...current.pages,
          {
            ...page,
            id: pageId,
            name: `${page.name} copy`,
            fabricJson: JSON.parse(JSON.stringify(page.fabricJson)),
            canvasSettings: { ...page.canvasSettings }
          }
        ]
      };
    });
    setIsUnsaved(true);
  }, [persistCanvasToPage, updateProject]);

  const deletePage = useCallback(() => {
    if (project.pages.length === 1) return;
    if (!window.confirm(`Delete "${activePage.name}"?`)) return;
    updateProject((current) => {
      const pages = current.pages.filter((page) => page.id !== current.activePageId);
      return {
        ...current,
        pages,
        activePageId: pages[0].id,
        updatedAt: new Date().toISOString()
      };
    });
    setIsUnsaved(true);
  }, [activePage.name, project.pages.length, updateProject]);

  const exportProjectJson = useCallback(() => {
    persistCanvasToPage(false);
    const current = {
      ...projectRef.current,
      pages: projectRef.current.pages.map((page) =>
        page.id === projectRef.current.activePageId ? { ...page, fabricJson: getCanvasJson() } : page
      )
    };
    downloadBlob(`${current.title.replace(/\s+/g, '-').toLowerCase()}.json`, 'application/json', JSON.stringify(current, null, 2));
    setIsUnsaved(false);
  }, [getCanvasJson, persistCanvasToPage]);

  const exportImage = useCallback((format: 'png' | 'jpeg') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL({
      format,
      quality: 0.92,
      multiplier: 2
    });
    downloadDataUrl(`${activePage.name.replace(/\s+/g, '-').toLowerCase()}.${format === 'jpeg' ? 'jpg' : 'png'}`, dataUrl);
  }, [activePage.name]);

  const exportSvg = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    downloadBlob(`${activePage.name.replace(/\s+/g, '-').toLowerCase()}.svg`, 'image/svg+xml', canvas.toSVG());
  }, [activePage.name]);

  const importProject = useCallback(
    (raw: string) => {
      try {
        const normalized = normalizeImportedProject(JSON.parse(raw));
        if (!normalized) {
          setImportError('That JSON does not look like a DiagramCraft project.');
          return;
        }
        const shouldReplace =
          project.pages.every((page) => ((page.fabricJson.objects as unknown[]) || []).length === 0) ||
          window.confirm('Importing will replace the current project. Continue?');
        if (!shouldReplace) return;

        projectRef.current = normalized;
        setProject(normalized);
        historyRef.current = {};
        normalized.pages.forEach((page) => {
          historyRef.current[page.id] = { entries: [page.fabricJson], index: 0 };
        });
        setIsUnsaved(true);
        setShowImportDialog(false);
        setJsonPaste('');
        setImportError('');
      } catch {
        setImportError('Could not parse the JSON. Check for missing brackets or pasted text.');
      }
    },
    [project.pages]
  );

  const handleFileImport = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      importProject(await file.text());
      event.target.value = '';
    },
    [importProject]
  );

  const handleCanvasDrop = useCallback(
    async (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const shape = event.dataTransfer.getData('shape') as ShapeId;
      if (!shape || shape === 'select') return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const pointer = canvas.getPointer(event.nativeEvent);
      await addShape(shape, pointer);
    },
    [addShape]
  );

  const inspectorTitle =
    selection.kind === 'none' ? 'Diagram' : selection.kind === 'text' ? 'Text' : selection.kind === 'multi' ? 'Selection' : 'Style';

  return (
    <div className="flex h-screen min-h-[720px] flex-col overflow-hidden bg-slate-100 text-slate-800">
      <header className="flex h-12 shrink-0 items-center border-b border-slate-200 bg-white px-3 shadow-toolbar">
        <div className="mr-5 flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded bg-blue-600 text-sm font-bold text-white">
            D
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-4">DiagramCraft</h1>
            <p className="text-[11px] text-slate-500">{project.title}</p>
          </div>
        </div>

        <ToolbarMenu label="File">
          <MenuButton icon={FolderOpen} label="Import JSON" onClick={() => setShowImportDialog(true)} />
          <MenuButton icon={Save} label="Export project JSON" onClick={exportProjectJson} />
          <MenuButton icon={ImageDown} label="Download PNG" onClick={() => exportImage('png')} />
          <MenuButton icon={ImageDown} label="Download JPEG" onClick={() => exportImage('jpeg')} />
          <MenuButton icon={Download} label="Download SVG" onClick={exportSvg} />
        </ToolbarMenu>

        <ToolbarMenu label="Edit">
          <MenuButton icon={Undo2} label="Undo" onClick={undo} />
          <MenuButton icon={Redo2} label="Redo" onClick={redo} />
          <MenuButton icon={Copy} label="Duplicate" onClick={duplicateSelection} />
          <MenuButton icon={Trash2} label="Delete" onClick={removeSelection} />
        </ToolbarMenu>

        <ToolbarMenu label="View">
          <MenuButton icon={ZoomOut} label="Zoom out" onClick={() => setZoom((current) => Math.max(0.5, current - 0.1))} />
          <MenuButton icon={ZoomIn} label="Zoom in" onClick={() => setZoom((current) => Math.min(2, current + 0.1))} />
          <MenuButton icon={Grid3X3} label="Toggle grid" onClick={() => updateCanvasSettings({ gridMode: activeSettings.gridMode === 'none' ? 'line' : 'none' })} />
        </ToolbarMenu>

        <div className="mx-3 h-6 w-px bg-slate-200" />
        <IconButton title="Undo" onClick={undo} icon={Undo2} />
        <IconButton title="Redo" onClick={redo} icon={Redo2} />
        <IconButton title="Delete" onClick={removeSelection} icon={Trash2} />
        <div className="mx-2 h-6 w-px bg-slate-200" />
        <IconButton title="Send to back" onClick={() => reorderSelection('back')} icon={SendToBack} />
        <IconButton title="Send backward" onClick={() => reorderSelection('backward')} icon={ArrowDownToLine} />
        <IconButton title="Bring forward" onClick={() => reorderSelection('forward')} icon={ArrowUpToLine} />
        <IconButton title="Bring to front" onClick={() => reorderSelection('front')} icon={BringToFront} />

        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center rounded border border-slate-200 bg-slate-50">
            <IconButton title="Zoom out" onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.1).toFixed(2))))} icon={ZoomOut} />
            <span className="w-16 text-center text-xs font-medium">{Math.round(zoom * 100)}%</span>
            <IconButton title="Zoom in" onClick={() => setZoom((current) => Math.min(2, Number((current + 0.1).toFixed(2))))} icon={ZoomIn} />
          </div>
          <span className={`rounded px-3 py-1 text-xs font-medium ${isUnsaved ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {isUnsaved ? 'Unsaved changes' : 'Saved locally'}
          </span>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50">
          <div className="border-b border-slate-200 p-3">
            <input
              className="h-9 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500"
              placeholder="Type / to search"
              readOnly
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <SectionTitle label="General" />
            <div className="grid grid-cols-4 gap-2">
              {SHAPE_LIBRARY.map((shape) => {
                const Icon = shape.icon;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    title={shape.label}
                    draggable={shape.id !== 'select'}
                    onDragStart={(event) => event.dataTransfer.setData('shape', shape.id)}
                    onClick={() => addShape(shape.id)}
                    className={`shape-tile ${activeTool === shape.id ? 'shape-tile-active' : ''}`}
                  >
                    <Icon size={23} strokeWidth={1.8} />
                    <span className="sr-only">{shape.label}</span>
                  </button>
                );
              })}
            </div>

            <SectionTitle label="Quick Samples" className="mt-5" />
            <div className="space-y-2">
              <button className="sample-row" type="button" onClick={() => addShape('rect')}>
                <span className="h-5 w-9 rounded-sm border-2 border-slate-500 bg-white" />
                Process
              </button>
              <button className="sample-row" type="button" onClick={() => addShape('diamond')}>
                <span className="h-6 w-6 rotate-45 border-2 border-slate-500 bg-white" />
                Decision
              </button>
              <button className="sample-row" type="button" onClick={() => addShape('arrow')}>
                <span className="h-px w-12 bg-slate-500" />
                Connector
              </button>
            </div>
          </div>
        </aside>

        <section
          className={`canvas-stage grid-mode-${activeSettings.gridMode} min-w-0 flex-1 overflow-auto p-12`}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleCanvasDrop}
        >
          <div className="mx-auto w-max rounded-sm bg-white shadow-2xl ring-1 ring-slate-300">
            <canvas ref={canvasElementRef} />
          </div>
        </section>

        <aside className="w-80 shrink-0 border-l border-slate-200 bg-slate-50">
          <div className="flex h-12 border-b border-slate-200">
            <div className="grid flex-1 place-items-center bg-white text-sm font-semibold">{inspectorTitle}</div>
            <div className="grid flex-1 place-items-center bg-slate-100 text-sm font-semibold text-slate-500">Style</div>
          </div>
          <div className="h-[calc(100vh-6rem)] overflow-y-auto p-4">
            {selection.kind === 'none' ? (
              <CanvasInspector
                settings={activeSettings}
                onChange={updateCanvasSettings}
                onPreset={applyPaperPreset}
                onOrientation={toggleOrientation}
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

      <footer className="flex h-11 shrink-0 items-center border-t border-slate-200 bg-slate-50">
        <button className="grid h-full w-12 place-items-center border-r border-slate-200 hover:bg-white" type="button" onClick={addPage} title="Add page">
          <Plus size={18} />
        </button>
        <div className="flex h-full min-w-0 flex-1 items-end gap-1 overflow-x-auto px-2">
          {project.pages.map((page) => (
            <button
              key={page.id}
              type="button"
              onClick={() => switchPage(page.id)}
              onDoubleClick={renamePage}
              className={`h-9 min-w-28 rounded-t border border-b-0 px-4 text-sm font-medium ${
                page.id === project.activePageId
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {page.name}
            </button>
          ))}
        </div>
        <div className="flex h-full items-center gap-2 border-l border-slate-200 px-3">
          <button className="footer-button" type="button" onClick={renamePage}>Rename</button>
          <button className="footer-button" type="button" onClick={duplicatePage}>Duplicate</button>
          <button className="footer-button" type="button" onClick={deletePage}>Delete</button>
        </div>
      </footer>

      {showImportDialog && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 p-6">
          <div className="w-full max-w-2xl rounded-lg bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Import DiagramCraft JSON</h2>
                <p className="text-sm text-slate-500">Upload a project file or paste JSON. Import replaces the current project.</p>
              </div>
              <button className="rounded px-2 py-1 text-sm hover:bg-slate-100" type="button" onClick={() => setShowImportDialog(false)}>
                Close
              </button>
            </div>
            <label className="mb-3 block">
              <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Upload file</span>
              <input type="file" accept="application/json,.json" onChange={handleFileImport} className="w-full rounded border border-slate-300 p-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Paste JSON</span>
              <textarea
                value={jsonPaste}
                onChange={(event) => setJsonPaste(event.target.value)}
                className="h-52 w-full resize-none rounded border border-slate-300 p-3 font-mono text-xs outline-none focus:border-blue-500"
                placeholder='{"title":"My Diagram","pages":[...]}'
              />
            </label>
            {importError && <p className="mt-2 text-sm text-rose-600">{importError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50" type="button" onClick={() => setShowImportDialog(false)}>
                Cancel
              </button>
              <button className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700" type="button" onClick={() => importProject(jsonPaste)}>
                Import JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarMenu({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group relative">
      <summary className="flex h-9 cursor-pointer list-none items-center gap-1 rounded px-3 text-sm font-medium hover:bg-slate-100">
        {label}
        <ChevronDown size={14} />
      </summary>
      <div className="absolute left-0 top-10 z-30 min-w-52 rounded-md border border-slate-200 bg-white p-1 shadow-xl group-open:block">
        {children}
      </div>
    </details>
  );
}

function MenuButton({
  icon: Icon,
  label,
  onClick
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-blue-50" type="button" onClick={onClick}>
      <Icon size={16} />
      {label}
    </button>
  );
}

function IconButton({
  title,
  icon: Icon,
  onClick
}: {
  title: string;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button className="grid h-8 w-8 place-items-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900" title={title} type="button" onClick={onClick}>
      <Icon size={17} />
    </button>
  );
}

function SectionTitle({ label, className = '' }: { label: string; className?: string }) {
  return <h2 className={`mb-3 text-sm font-semibold text-slate-700 ${className}`}>{label}</h2>;
}

function CanvasInspector({
  settings,
  onChange,
  onPreset,
  onOrientation
}: {
  settings: CanvasSettings;
  onChange: (values: Partial<CanvasSettings>) => void;
  onPreset: (presetId: string) => void;
  onOrientation: (orientation: Orientation) => void;
}) {
  return (
    <div className="space-y-5">
      <InspectorGroup title="View">
        <label className="control-row">
          <span>Grid</span>
          <select value={settings.gridMode} onChange={(event) => onChange({ gridMode: event.target.value as GridMode })}>
            <option value="line">Line</option>
            <option value="dot">Dot</option>
            <option value="none">None</option>
          </select>
        </label>
        <label className="control-row">
          <span>Background</span>
          <input type="color" value={settings.background} onChange={(event) => onChange({ background: event.target.value })} />
        </label>
      </InspectorGroup>

      <InspectorGroup title="Paper Size">
        <label className="control-row">
          <span>Preset</span>
          <select value={settings.paperPreset} onChange={(event) => onPreset(event.target.value)}>
            {PAPER_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={`toggle-button ${settings.orientation === 'portrait' ? 'toggle-active' : ''}`}
            onClick={() => onOrientation('portrait')}
          >
            Portrait
          </button>
          <button
            type="button"
            className={`toggle-button ${settings.orientation === 'landscape' ? 'toggle-active' : ''}`}
            onClick={() => onOrientation('landscape')}
          >
            Landscape
          </button>
        </div>
        <p className="rounded bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600">
          {settings.width} x {settings.height}px
        </p>
      </InspectorGroup>
    </div>
  );
}

function StyleInspector({
  selection,
  onShapeChange,
  onTextChange
}: {
  selection: SelectionState;
  onShapeChange: (values: Record<string, unknown>) => void;
  onTextChange: (values: Record<string, unknown>) => void;
}) {
  return (
    <div className="space-y-5">
      <InspectorGroup title="Shape">
        <label className="control-row">
          <span>Fill</span>
          <input type="color" value={selection.fill} onChange={(event) => onShapeChange({ fill: event.target.value })} />
        </label>
        <label className="control-row">
          <span>Stroke</span>
          <input type="color" value={selection.stroke} onChange={(event) => onShapeChange({ stroke: event.target.value })} />
        </label>
        <label className="control-row">
          <span>Width</span>
          <input
            type="number"
            min="0"
            max="16"
            value={selection.strokeWidth}
            onChange={(event) => onShapeChange({ strokeWidth: Number(event.target.value) })}
          />
        </label>
        <label className="control-row">
          <span>Opacity</span>
          <input
            type="range"
            min="0.1"
            max="1"
            step="0.05"
            value={selection.opacity}
            onChange={(event) => onShapeChange({ opacity: Number(event.target.value) })}
          />
        </label>
        <label className="control-row">
          <span>Shadow</span>
          <input
            type="checkbox"
            checked={selection.shadow}
            onChange={(event) =>
              onShapeChange({
                shadow: event.target.checked
                  ? new fabric.Shadow({ color: 'rgba(15, 23, 42, 0.22)', blur: 16, offsetX: 0, offsetY: 8 })
                  : null
              })
            }
          />
        </label>
        <label className="control-row">
          <span>Dash</span>
          <select
            onChange={(event) => {
              const value = event.target.value;
              onShapeChange({
                strokeDashArray: value === 'solid' ? undefined : value === 'dashed' ? [10, 6] : [2, 6]
              });
            }}
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
          </select>
        </label>
      </InspectorGroup>

      {selection.kind === 'text' && (
        <InspectorGroup title="Text">
          <label className="control-row">
            <span>Font</span>
            <select value={selection.fontFamily} onChange={(event) => onTextChange({ fontFamily: event.target.value })}>
              {FONT_FAMILIES.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </label>
          <label className="control-row">
            <span>Size</span>
            <input
              type="number"
              min="8"
              max="96"
              value={selection.fontSize}
              onChange={(event) => onTextChange({ fontSize: Number(event.target.value) })}
            />
          </label>
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              className={`icon-toggle ${selection.fontWeight === 'bold' ? 'toggle-active' : ''}`}
              onClick={() => onTextChange({ fontWeight: selection.fontWeight === 'bold' ? 'normal' : 'bold' })}
              title="Bold"
            >
              <Bold size={16} />
            </button>
            <button
              type="button"
              className={`icon-toggle ${selection.fontStyle === 'italic' ? 'toggle-active' : ''}`}
              onClick={() => onTextChange({ fontStyle: selection.fontStyle === 'italic' ? 'normal' : 'italic' })}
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
            <button type="button" className="icon-toggle" onClick={() => onTextChange({ textAlign: 'center' })} title="Center">
              <AlignCenter size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" className={`icon-toggle ${selection.textAlign === 'left' ? 'toggle-active' : ''}`} onClick={() => onTextChange({ textAlign: 'left' })}>
              <AlignLeft size={16} />
            </button>
            <button type="button" className={`icon-toggle ${selection.textAlign === 'center' ? 'toggle-active' : ''}`} onClick={() => onTextChange({ textAlign: 'center' })}>
              <AlignCenter size={16} />
            </button>
            <button type="button" className={`icon-toggle ${selection.textAlign === 'right' ? 'toggle-active' : ''}`} onClick={() => onTextChange({ textAlign: 'right' })}>
              <AlignRight size={16} />
            </button>
          </div>
        </InspectorGroup>
      )}
    </div>
  );
}

function InspectorGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-200 pb-5">
      <h3 className="mb-3 text-sm font-bold text-slate-700">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export default App;
