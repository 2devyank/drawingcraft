# DiagramCraft (`drawcraft`) — Complete Architecture & Feature Guide

An A-to-Z technical and feature overview of **DiagramCraft**, covering its libraries, folder structure, features, state flows, and the end-to-end Gemini AI diagram generation and rendering pipeline.

---

## 1. Key Libraries & Native Browser APIs

| Category | Library / API | Version / Role |
| :--- | :--- | :--- |
| **UI Framework** | `react`, `react-dom` | `^18.3.1` — Component tree, hooks, refs, and modal/inspector UI |
| **Canvas Engine** | `fabric` | `^6.6.7` — Interactive 2D vector canvas (`fabric.Canvas`, shapes, groups, `ActiveSelection`, SVG import/export, PNG/JPEG rasterization) |
| **Icons** | `lucide-react` | `^0.468.0` — Toolbar, shape tiles, typography toggles, and modal icons |
| **Styling** | `tailwindcss`, `postcss`, `autoprefixer` | `^3.4.17` — Utility-first layout (`h-[100dvh]`) + custom grid/control classes in `src/styles.css` |
| **Build & Proxy** | `vite`, `@vitejs/plugin-react`, `typescript` | `^6.0.5` / `^5.7.2` — Type checking (`tsc -b`), bundling, and `/api/gemini` dev/preview server proxy |
| **Persistence** | Native `window.indexedDB` + `localStorage` | Offline-first project storage (`diagramcraft_db`) avoiding the 5MB `localStorage` quota limit |
| **Security** | Native `DOMParser` + `XMLSerializer` + custom validator | Prototype-pollution-safe JSON validation & SVG tag/attribute sanitization |
| **AI Client** | Native `fetch` + `AbortController` | Direct REST integration with Gemini `v1beta` (`generateContent`) with 20s per-model timeout |

---

## 2. Folder Structure & System Architecture

```text
drawcraft/
├── .env.local                       # Gitignored local GEMINI_API_KEY (read by Vite proxy)
├── .env.example                     # Safe environment variable template
├── vite.config.ts                   # Vite config + /api/gemini server-side key injection proxy
├── tailwind.config.js               # Tailwind config + safelist for grid-mode-{line,dot,none}
└── src/
    ├── main.tsx                     # Root mount wrapped in ErrorBoundary
    ├── App.tsx                      # Central coordinator: Fabric lifecycle, history, shortcuts, export
    ├── styles.css                   # Tailwind layers + unlayered CSS grids (.grid-mode-line/dot/none)
    ├── types/
    │   ├── diagram.ts               # DiagramProject, DiagramPage, CanvasSettings, SelectionState, HistoryState
    │   └── ai.ts                    # AiDiagramGraph, AiNode, AiEdge
    ├── constants/
    │   └── presets.ts               # PAPER_PRESETS, SHAPE_LIBRARY, SVG_SHAPES, FONT_FAMILIES, HISTORY_LIMIT
    ├── utils/
    │   ├── color.ts                 # getObjectColor() (normalizes #rgb / rgb() -> #rrggbb)
    │   ├── download.ts              # downloadBlob() & downloadDataUrl()
    │   └── id.ts                    # createId() using crypto.randomUUID()
    ├── services/
    │   ├── storageService.ts        # IndexedDB + localStorage fallback + 600ms debounced auto-save
    │   ├── validationService.ts     # validateAndNormalizeProject() (schema + __proto__ guard)
    │   ├── sanitizerService.ts      # sanitizeSvg() (strips <script>, on* handlers, javascript: hrefs)
    │   └── aiDiagramService.ts      # Gemini API client, model fallback, and cycle-safe layout engine
    └── components/
        ├── common/
        │   └── ErrorBoundary.tsx    # Global React crash recovery screen
        ├── layout/
        │   ├── Header.tsx           # Top menubar, AI Generate CTA, undo/redo, z-order, zoom, save badge
        │   ├── ToolbarMenu.tsx      # Dropdown menus with outside-click & Esc close
        │   ├── SidebarShapeLibrary.tsx # Searchable shape palette ('/' shortcut) + drag-and-drop tiles
        │   └── FooterPageBar.tsx    # Multi-page tabs, inline double-click rename, duplicate/delete page
        ├── canvas/
        │   └── CanvasStage.tsx      # Scrollable viewport, CSS grid paper wrapper, wheel zoom, drop target
        ├── inspector/
        │   ├── CanvasInspector.tsx  # Grid overlay, paper presets, orientation, Center Diagram on Paper
        │   └── StyleInspector.tsx   # Fill, stroke, dash, opacity, shadow, and typography controls
        └── dialogs/
            ├── ImportModal.tsx      # Upload/paste JSON project with validation errors
            └── AiPromptBar.tsx      # Cmd/Ctrl+K AI prompt modal, model picker, key config & Test Connection
```

### Component & Data Flow Diagram

```mermaid
flowchart TD
    Main["main.tsx + ErrorBoundary"] --> App["App.tsx (State + Fabric.js Controller)"]

    App --> Header["Header.tsx + ToolbarMenu.tsx"]
    App --> Sidebar["SidebarShapeLibrary.tsx"]
    App --> Stage["CanvasStage.tsx (#main-diagram-canvas)"]
    App --> Inspector["CanvasInspector.tsx / StyleInspector.tsx"]
    App --> Footer["FooterPageBar.tsx"]
    App --> Import["ImportModal.tsx"]
    App --> AiBar["AiPromptBar.tsx"]

    AiBar --> AiSvc["aiDiagramService.ts"]
    AiSvc -->|"/api/gemini"| ViteProxy["vite.config.ts Proxy (.env.local key)"]
    AiSvc -->|"BYOK x-goog-api-key"| GeminiAPI["Google Gemini v1beta API"]
    ViteProxy --> GeminiAPI

    App --> Storage["storageService.ts (IndexedDB + localStorage)"]
    App --> Sanitizer["sanitizerService.ts (DOMParser SVG clean)"]
    Import --> Validator["validationService.ts (Schema + Proto Guard)"]
    App --> Utils["utils/ (color, download, id) + constants/presets.ts"]
```

---

## 3. All Features Explained (A to Z)

### A. Layout & Crash Resilience
- **Files:** `src/main.tsx`, `src/components/common/ErrorBoundary.tsx`, `src/App.tsx`
- Full-viewport shell (`h-[100dvh] max-h-screen flex-col overflow-hidden`) keeps the **Header** and **Footer** pinned on screen while only the central canvas stage and sidebars scroll independently.
- `ErrorBoundary` catches unexpected runtime/canvas exceptions and lets the user reload cleanly without losing saved IndexedDB state.

### B. Top Toolbar & Menus
- **Files:** `src/components/layout/Header.tsx`, `src/components/layout/ToolbarMenu.tsx`
- **File Menu:** Import JSON (`Ctrl+O`), Export Project JSON (`Ctrl+S`), Download PNG, Download JPEG, Download SVG.
- **Edit Menu:** Undo (`Ctrl+Z`), Redo (`Ctrl+Y`), Duplicate (`Ctrl+D`), Delete (`Del`).
- **View Menu:** Zoom In (`Ctrl++`), Zoom Out (`Ctrl+-`), Grid Toggle (`line` -> `dot` -> `none`).
- **AI Generate CTA (`⌘K` / `Ctrl+K`):** Opens `AiPromptBar`.
- **Quick Action Icons:** Undo/Redo (`canUndo`/`canRedo`), Delete, Z-Order Layering (`bringObjectToFront`, `bringObjectForward`, `sendObjectBackwards`, `sendObjectToBack`).
- **Zoom Pill & Save Badge:** Displays current zoom percentage (click to reset to `100%`) and live save status (`Unsaved edits` vs `Saved (IndexedDB)`).

### C. Shape Library, Custom SVGs & Drag-and-Drop
- **Files:** `src/components/layout/SidebarShapeLibrary.tsx`, `src/constants/presets.ts`, `src/services/sanitizerService.ts`
- **13 Built-in Tools (`SHAPE_LIBRARY`):** Select cursor, Rectangle, Rounded Rectangle, Ellipse, Decision (Diamond `Polygon`), Triangle, Database (Cylinder SVG), Document (wavy-bottom SVG), Cloud (SVG), Text (`Textbox`), Sticky Note (`Textbox` with amber background/border), Line (`fabric.Line`), and Arrow (`fabric.Path`).
- **Live Search:** Filters shapes by label; pressing `/` outside text inputs focuses the search input.
- **Dual Insertion:** Click any tile or Quick Preset to insert at the paper center, or drag and drop onto an exact canvas coordinate via `getCanvasPointer`.
- **SVG Sanitization:** SVG shapes (`cylinder`, `document`, `cloud`) pass through `sanitizeSvg()` before `fabric.loadSVGFromString` + `fabric.util.groupSVGElements`.

### D. Canvas Stage, Coordinate System, Zoom & Pan
- **Files:** `src/components/canvas/CanvasStage.tsx`, `src/App.tsx`, `src/styles.css`
- **Paper + Grid Layering:** `<canvas id="main-diagram-canvas">` keeps `backgroundColor = 'transparent'`, sitting inside a styled paper `<div>` rendering `settings.background` and `.grid-mode-line` / `.grid-mode-dot` / `.grid-mode-none`.
- **Single-Coordinate Zoom (No Shift):** Zooming updates both the paper container CSS size (`Math.round(width * zoom)`) and Fabric's `canvas.setDimensions({ width: w * zoom, height: h * zoom })` + `canvas.setZoom(zoom)` synchronously—preventing double-scaling drift.
- **Canvas-Only Pinch/Wheel Zoom:** A non-passive `wheel` listener (`passive: false`) on `.canvas-stage` intercepts `Ctrl/Cmd + Wheel` (`preventDefault()`), zooming the canvas between `0.2x` and `3.0x` without zooming the browser window.
- **Stage Panning:** `Alt + Drag`, `Middle Mouse + Drag`, or `Space + Drag` scrolls the outer `.canvas-stage` container via `stageRef.current.panBy(dx, dy)`.

### E. Context-Aware Right Inspector
- **Files:** `src/components/inspector/CanvasInspector.tsx`, `src/components/inspector/StyleInspector.tsx`, `src/utils/color.ts`
- **Nothing Selected -> Canvas Settings:**
  - Switch Grid Overlay (`line`, `dot`, `none`) and Paper Background Color.
  - Paper Presets (`PAPER_PRESETS`): `4:3 Screen` (`1600x1200`), `16:9 Wide` (`1600x900`), `US Letter` (`816x1056`), `A4` (`794x1123`), `A3` (`1123x1588`).
  - Orientation toggle (`Portrait` / `Landscape`) swaps width/height dynamically.
  - **Align / Center Diagram on Paper:** Computes the bounding box across all objects (`centerDiagramOnPaper`) and shifts the diagram to the paper center.
- **Object / Multi-Object Selected -> Style & Typography Inspector:**
  - **Shape Styling:** Fill color, border stroke color, border width (`0-24`), line style (`solid`, `dashed` `[10, 6]`, `dotted` `[2, 6]`), opacity (`5%-100%`), drop shadow toggle.
  - **Group / Multi-Selection Aware:** `applyToObjectAndChildren()` propagates styles into grouped shapes (preserving cylinder lid opacity) and across `ActiveSelection` members, setting `dirty = true` and `setCoords()`.
  - **Text & Typography:** Shown when a text node or a `MultiSelection` containing text (`hasText`) is active—controls font family (`FONT_FAMILIES`), font size (`9-128px`), bold, italic, underline, and alignment (`left`, `center`, `right`).

### F. Multi-Page Projects & History
- **Files:** `src/components/layout/FooterPageBar.tsx`, `src/utils/id.ts`, `src/App.tsx`
- **Pages:** Each `DiagramPage` stores its own `fabricJson` and `canvasSettings`. Users can add pages, switch pages (`discardActiveObject` first), double-click or click **Rename** for inline tab editing, duplicate pages, or delete pages (protected when only 1 page remains).
- **Per-Page Undo/Redo (`historyRef`):** Stores up to `HISTORY_LIMIT` (`80`) JSON snapshots per page ID. `isRestoringRef` prevents `restoreJsonToCanvas()` from pushing snapshots during undo/redo or page switching.

### G. Persistence, Import Validation & Fidelity Export
- **Files:** `src/services/storageService.ts`, `src/components/dialogs/ImportModal.tsx`, `src/services/validationService.ts`, `src/utils/download.ts`
- **Storage:** Saves `DiagramProject` to IndexedDB (`diagramcraft_db` -> store `projects` -> key `active_project`) with `localStorage` fallback/migration and a `600ms` auto-save debounce (`Ctrl+S` saves immediately).
- **Import:** Accepts `.json` uploads or pasted JSON; recursively strips `__proto__`, `constructor`, and `prototype` keys and normalizes page settings before loading.
- **Export (`exportImage` & `exportSvg`):** Temporarily resets canvas dimensions to `1x` (`activeSettings.width x height`), resets `viewportTransform` to `[1, 0, 0, 1, 0, 0]`, applies the paper background color, exports `2x` PNG/JPEG or clean SVG, then restores live zoom/pan state.

### H. Keyboard Shortcuts
- `Ctrl/Cmd + K` — Toggle AI Prompt Bar
- `/` — Focus Shape Search (when not typing in an input)
- `Arrow Keys` / `Shift + Arrow Keys` — Nudge selected object by `1px` / `10px`
- `Delete` / `Backspace` — Remove selection
- `Ctrl/Cmd + D` — Duplicate selection (`+24px` offset)
- `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` — Undo / Redo
- `Ctrl/Cmd + A` — Select all objects on active page
- `Ctrl/Cmd + S` — Immediate IndexedDB save
- `Ctrl/Cmd + +` / `-` or `Ctrl/Cmd + Mouse Wheel` — Zoom canvas

---

## 4. How the Gemini AI Response Is Fetched, Parsed & Rendered

The AI generation pipeline lives in `src/components/dialogs/AiPromptBar.tsx`, `vite.config.ts`, `src/services/aiDiagramService.ts`, and `handleInsertAiObjects` in `src/App.tsx`.

### Sequence Diagram: Prompt to Canvas

```mermaid
sequenceDiagram
    actor User
    participant UI as AiPromptBar.tsx
    participant Svc as aiDiagramService.ts
    participant Proxy as Vite Proxy (/api/gemini)
    participant Gemini as Gemini v1beta API
    participant Fabric as App.tsx + Fabric.Canvas

    User->>UI: Enters prompt (or clicks Quick Suggestion)
    UI->>Svc: generateDiagramWithGemini(prompt, apiKey, model)
    Svc->>Svc: normalizeGeminiModel() + build candidateModels list

    alt No custom key in localStorage
        Svc->>Proxy: POST /api/gemini/v1beta/models/{model}:generateContent
        Proxy->>Gemini: Forward + inject x-goog-api-key from .env.local
    else Custom BYOK key saved
        Svc->>Gemini: POST https://generativelanguage.googleapis.com/v1beta/... (x-goog-api-key header)
    end

    Gemini-->>Svc: JSON { candidates[0].content.parts[0].text }
    Svc->>Svc: Strip markdown fences, JSON.parse -> AiDiagramGraph
    Svc-->>UI: Validated { title, layoutDirection, nodes, edges }

    UI->>Svc: buildFabricObjectsFromAiGraph(graph, centerX, centerY)
    Svc-->>UI: FabricObject[] (Groups + Arrow Paths + Edge Labels)
    UI->>Fabric: onInsertObjects(objects)
    Fabric->>Fabric: applyControls() -> canvas.add() -> ActiveSelection -> requestRenderAll()
    Fabric->>Fabric: recordCanvasState(true) -> History + IndexedDB auto-save
```

### Step-by-Step Rendering Pipeline

1. **Prompt & Schema Enforcement (`SYSTEM_INSTRUCTION`):**
   - `generateDiagramWithGemini` prepends a schema instruction telling Gemini to output raw JSON matching `AiDiagramGraph`:
     - `layoutDirection`: `'TB'` (Top-to-Bottom) or `'LR'` (Left-to-Right)
     - `nodes`: array of `{ id, type, label, fill, stroke }` (`rect`, `roundRect`, `diamond`, `cylinder`, `ellipse`, `sticky`)
     - `edges`: array of `{ from, to, label }`
   - Sends `generationConfig: { temperature: 0.2, topP: 0.8, responseMimeType: 'application/json' }`.

2. **Model Normalization, Routing & Fallbacks:**
   - `normalizeGeminiModel()` upgrades retired model IDs (such as `gemini-1.5-*` or `gemini-2.5-flash`) to `gemini-flash-lite-latest`.
   - Each request has a `20s` `AbortController` timeout.
   - `401`/`403` auth errors fail fast with a clear message; `404`/`429`/`5xx`/timeouts automatically try the next model in `FALLBACK_MODELS` (`gemini-flash-lite-latest` -> `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite` -> `gemini-4-hydrogen`).
   - If all network calls fail, the UI displays the error banner with an explicit **Use Offline Template** button (`generateFallbackDiagram()`).

3. **JSON Cleanup & Normalization:**
   - Reads `data.candidates[0].content.parts[0].text`, strips any stray markdown code fences, parses JSON, verifies `nodes.length > 0`, and normalizes defaults (`id`, `type`, `label`, `layoutDirection`).

4. **Cycle-Safe Hierarchical Graph Layout (`buildFabricObjectsFromAiGraph`):**

```mermaid
flowchart LR
    Graph["Raw AiDiagramGraph (nodes + edges)"] --> DFS["DFS Back-Edge Detection"]
    DFS -->|"Ignore cycle edges for ranking"| DAG["Acyclic dagAdjList + inDegree"]
    DAG --> BFS["BFS Longest-Path Ranking (capped safetySteps)"]
    BFS --> Coords["Compute X/Y per Rank (TB or LR) + Clamp >= 40px"]
    Coords --> Shapes["Build Node fabric.Group (Shape + Textbox)"]
    Coords --> Arrows["Build Edge fabric.Path Arrows + Label Textbox"]
    Shapes --> Out["Return FabricObject[]"]
    Arrows --> Out
```

   - **Cycle Safety:** Flowcharts frequently include retry loops (e.g., `Payment Failed -> Payment Gateway`). A DFS pass (`visitState: 0 | 1 | 2`) excludes back-edges from rank layering so BFS never enters an infinite loop, while still drawing the arrow for the edge.
   - **Coordinate Placement:** Groups nodes by rank (`NODE_W = 160`, `NODE_H = 75`, `GAP_X = 200/220`, `GAP_Y = 140/110`), centers them around `(activeSettings.width / 2, activeSettings.height / 2)`, and clamps `startX`/`startY` (`>= size/2 + 40`) so tall/wide graphs do not clip past the top or left paper edge.

5. **Turning Nodes & Edges into Fabric.js Objects:**
   - **Nodes:** Each node builds a geometric shape (`fabric.Rect`, rounded `fabric.Rect`, `fabric.Ellipse`, or diamond `fabric.Polygon`) plus a centered wrapped `fabric.Textbox` (`width: 140`, bold `14px Inter`), bundled into a `fabric.Group` at `(coords.x, coords.y)`.
   - **Edges:** Computes edge anchor points between `fromNode` and `toNode` (bottom-to-top for `TB`, right-to-left for `LR`), calculates arrowhead wings via `Math.atan2`, creates a `fabric.Path`, and places an optional white-backed `fabric.Textbox` at the midpoint when `edge.label` is present.

6. **Mounting onto the Live Canvas (`handleInsertAiObjects`):**
   - Clears prior selection, applies blue circular resize/rotate handles (`applyControls`) to each object, adds all generated objects to `canvasRef.current`, wraps them in a `fabric.ActiveSelection` so the user can move or resize the entire generated diagram immediately, triggers `canvas.requestRenderAll()`, records an Undo snapshot (`recordCanvasState(true)`), and schedules an IndexedDB auto-save.
