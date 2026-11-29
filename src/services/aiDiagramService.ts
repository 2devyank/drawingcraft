import * as fabric from 'fabric';
import type { AiDiagramGraph, AiNode } from '../types/ai';

export const GEMINI_API_STORAGE_KEY = 'diagramcraft-gemini-key';
export const GEMINI_MODEL_STORAGE_KEY = 'diagramcraft-gemini-model';
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';

export const SUPPORTED_GEMINI_MODELS = [
  { id: 'gemini-flash-lite-latest', label: 'gemini-flash-lite-latest (Recommended - Fast & Reliable)' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Stable Low Latency)' },
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Fast Structured Output)' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (High Reasoning)' },
  { id: 'gemini-flash-latest', label: 'gemini-flash-latest (Auto-updating Flash)' },
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash (Latest Flash)' },
  { id: 'gemini-pro-latest', label: 'gemini-pro-latest (Complex Architectures)' }
];

const RETIRED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro',
  'gemini-1.5-pro-latest',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.0-flash-lite'
]);

const FALLBACK_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen'
];

const REQUEST_TIMEOUT_MS = 20000;

export function normalizeGeminiModel(modelName?: string | null): string {
  const trimmed = (modelName || '').trim();
  if (!trimmed || RETIRED_MODELS.has(trimmed)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

const SYSTEM_INSTRUCTION = `You are an expert software architect, system designer, and diagram generator.
Given a user description of a process, architecture, flowchart, or workflow, generate a structured diagram graph in JSON.
The JSON must strictly conform to this schema:
{
  "title": "Short descriptive diagram title",
  "layoutDirection": "TB" (Top-to-Bottom) or "LR" (Left-to-Right),
  "nodes": [
    {
      "id": "node_1",
      "type": "rect" | "roundRect" | "diamond" | "cylinder" | "ellipse" | "sticky",
      "label": "Brief node label (1-5 words)",
      "fill": "#hex color (use pleasant modern palettes: #eff6ff, #f0fdf4, #fef3c7, #fdf2f8, #f8fafc)",
      "stroke": "#hex color (matching darker border: #2563eb, #16a34a, #d97706, #db2777, #475569)"
    }
  ],
  "edges": [
    {
      "from": "node_1",
      "to": "node_2",
      "label": "optional short action label"
    }
  ]
}

Rules:
1. Provide between 4 and 10 nodes for clarity and balance.
2. Use "diamond" for decision/condition questions.
3. Use "cylinder" for databases and storage.
4. Use "rect" or "roundRect" for services, steps, and actions.
5. Provide logical connections in "edges". Every node should be connected.
6. Output ONLY the raw JSON without markdown formatting or code blocks.`;

function buildGeminiEndpoint(model: string, customApiKey: string): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };

  if (customApiKey) {
    // Pass key via HTTP header rather than URL query string so it stays out of URLs/logs
    headers['x-goog-api-key'] = customApiKey;
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers
    };
  }

  // Default: use local server proxy (/api/gemini) which injects GEMINI_API_KEY server-side from .env.local
  return {
    url: `/api/gemini/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function testGeminiConnection(
  apiKey: string,
  modelName: string = DEFAULT_GEMINI_MODEL
): Promise<{ ok: boolean; modelUsed: string; resolvedVersion?: string; latencyMs: number; message: string }> {
  const cleanKey = apiKey.trim();
  const model = normalizeGeminiModel(modelName);
  const start = performance.now();

  try {
    let response: Response;

    if (cleanKey) {
      // BYOK: verify user's own key directly against Google generateContent
      const { url, headers } = buildGeminiEndpoint(model, cleanKey);
      response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Return JSON: {"ok":true}' }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 32,
              responseMimeType: 'application/json'
            }
          })
        },
        15000
      );
    } else {
      // Proxy mode: run lightweight read-only check so testing does not consume the 1 free IP attempt
      response = await fetchWithTimeout('/api/gemini/v1beta/models?pageSize=1', { method: 'GET' }, 15000);
    }

    const latencyMs = Math.round(performance.now() - start);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        modelUsed: model,
        latencyMs,
        message: cleanKey
          ? `Unexpected response (HTTP ${response.status}). Check network or endpoint.`
          : 'No server proxy detected and no custom API key provided. Enter your Gemini API key below.'
      };
    }

    const data = await response.json();
    if (!response.ok) {
      const msg = data?.error?.message || `HTTP ${response.status}: ${response.statusText}`;
      return { ok: false, modelUsed: model, latencyMs, message: msg };
    }

    if (!cleanKey && typeof data?.remaining === 'number') {
      return {
        ok: true,
        modelUsed: model,
        resolvedVersion: model,
        latencyMs,
        message:
          data.remaining > 0
            ? `Proxy ready (${data.remaining}/${data.maxAttempts} free AI try left for your IP) in ${latencyMs}ms`
            : `Proxy connected, but free IP limit reached (0/${data.maxAttempts} left). Enter your own key or use Offline Templates.`
      };
    }

    return {
      ok: true,
      modelUsed: model,
      resolvedVersion: data?.modelVersion || model,
      latencyMs,
      message: `Connected (${data?.modelVersion || model}) in ${latencyMs}ms`
    };
  } catch (err: any) {
    const latencyMs = Math.round(performance.now() - start);
    const msg = err?.name === 'AbortError' ? 'Request timed out (15s)' : err?.message || 'Network request failed';
    return { ok: false, modelUsed: model, latencyMs, message: msg };
  }
}

class FatalApiError extends Error {}

export async function generateDiagramWithGemini(
  prompt: string,
  apiKey: string,
  modelName: string = DEFAULT_GEMINI_MODEL
): Promise<AiDiagramGraph> {
  const cleanKey = apiKey.trim();
  const primaryModel = normalizeGeminiModel(modelName);

  const candidateModels = Array.from(new Set([primaryModel, ...FALLBACK_MODELS]));
  let lastErrorMessage = '';

  for (const model of candidateModels) {
    const { url, headers } = buildGeminiEndpoint(model, cleanKey);
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `${SYSTEM_INSTRUCTION}\n\nUser Request: ${prompt}`
                  }
                ]
              }
            ],
            generationConfig: {
              temperature: 0.2,
              topP: 0.8,
              responseMimeType: 'application/json'
            }
          })
        },
        REQUEST_TIMEOUT_MS
      );

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new FatalApiError(
          cleanKey
            ? `Unexpected non-JSON response (HTTP ${response.status}).`
            : 'No API key configured. Enter your Gemini API key in Settings or configure GEMINI_API_KEY in .env.local.'
        );
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const apiMsg = errorData?.error?.message || `HTTP ${response.status}: ${response.statusText}`;
        lastErrorMessage = `${model}: ${apiMsg}`;

        // Fail fast on authentication / permission / invalid key errors
        if (response.status === 401 || response.status === 403) {
          throw new FatalApiError(
            `Authentication failed (${response.status}): ${apiMsg}. Please check your Gemini API key in Settings.`
          );
        }

        // Fail fast when our own proxy enforces per-IP demo rate limit
        if (response.status === 429 && errorData?.error?.status === 'RATE_LIMITED') {
          throw new FatalApiError(apiMsg);
        }

        // Retry next fallback model on 404 (retired), upstream 429 (quota), 5xx (high demand)
        if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
          continue;
        }

        throw new FatalApiError(apiMsg);
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        lastErrorMessage = `${model}: Empty response from AI model.`;
        continue;
      }

      const cleanJson = rawText
        .replace(/^```(json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      const parsed = JSON.parse(cleanJson) as AiDiagramGraph;

      if (!Array.isArray(parsed.nodes) || parsed.nodes.length === 0) {
        lastErrorMessage = `${model}: Diagram response contained no nodes.`;
        continue;
      }

      return {
        title: parsed.title || 'AI Diagram',
        layoutDirection: parsed.layoutDirection === 'LR' ? 'LR' : 'TB',
        nodes: parsed.nodes.map((n, i) => ({
          id: String(n.id || `node_${i + 1}`),
          type: n.type || 'rect',
          label: String(n.label || `Step ${i + 1}`),
          fill: n.fill,
          stroke: n.stroke
        })),
        edges: Array.isArray(parsed.edges) ? parsed.edges : []
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        lastErrorMessage = `${model}: Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`;
        continue;
      }
      if (err instanceof FatalApiError) {
        throw err;
      }
      lastErrorMessage = err?.message || 'Network request failed';
    }
  }

  throw new Error(
    `Gemini API Error: ${lastErrorMessage}. Check your API key in Settings or click 'Use Offline Template'.`
  );
}

export function generateFallbackDiagram(prompt: string, _reason?: string): AiDiagramGraph {
  const p = prompt.toLowerCase();

  if (p.includes('microservice') || p.includes('arch') || p.includes('backend') || p.includes('cloud')) {
    return {
      title: 'Microservices Architecture',
      layoutDirection: 'TB',
      nodes: [
        { id: 'client', type: 'roundRect', label: 'Client (Web & Mobile)', fill: '#eff6ff', stroke: '#3b82f6' },
        { id: 'gateway', type: 'rect', label: 'API Gateway', fill: '#f8fafc', stroke: '#475569' },
        { id: 'auth', type: 'rect', label: 'Auth Service', fill: '#fef3c7', stroke: '#d97706' },
        { id: 'orders', type: 'rect', label: 'Order Service', fill: '#f0fdf4', stroke: '#16a34a' },
        { id: 'products', type: 'rect', label: 'Product Service', fill: '#f0fdf4', stroke: '#16a34a' },
        { id: 'db', type: 'cylinder', label: 'Main Database (PostgreSQL)', fill: '#fdf2f8', stroke: '#db2777' },
        { id: 'cache', type: 'cylinder', label: 'Redis Cache', fill: '#fef2f2', stroke: '#dc2626' }
      ],
      edges: [
        { from: 'client', to: 'gateway', label: 'HTTPS / REST' },
        { from: 'gateway', to: 'auth', label: 'Validate Token' },
        { from: 'gateway', to: 'orders', label: 'Place Order' },
        { from: 'gateway', to: 'products', label: 'Query Catalog' },
        { from: 'orders', to: 'db' },
        { from: 'products', to: 'cache' }
      ]
    };
  }

  if (p.includes('auth') || p.includes('login') || p.includes('signup') || p.includes('user')) {
    return {
      title: 'User Authentication Flow',
      layoutDirection: 'TB',
      nodes: [
        { id: 'start', type: 'roundRect', label: 'User submits credentials', fill: '#eff6ff', stroke: '#3b82f6' },
        { id: 'validate', type: 'diamond', label: 'Valid credentials?', fill: '#fef3c7', stroke: '#d97706' },
        { id: '2fa_check', type: 'diamond', label: '2FA Enabled?', fill: '#fef3c7', stroke: '#d97706' },
        { id: 'send_otp', type: 'rect', label: 'Send OTP via SMS/App', fill: '#f8fafc', stroke: '#475569' },
        { id: 'generate_jwt', type: 'rect', label: 'Generate JWT & Session', fill: '#f0fdf4', stroke: '#16a34a' },
        { id: 'error', type: 'roundRect', label: 'Show Error Message', fill: '#fef2f2', stroke: '#dc2626' },
        { id: 'dashboard', type: 'roundRect', label: 'Redirect to Dashboard', fill: '#f0fdf4', stroke: '#16a34a' }
      ],
      edges: [
        { from: 'start', to: 'validate' },
        { from: 'validate', to: '2fa_check', label: 'Yes' },
        { from: 'validate', to: 'error', label: 'No' },
        { from: '2fa_check', to: 'send_otp', label: 'Yes' },
        { from: '2fa_check', to: 'generate_jwt', label: 'No' },
        { from: 'send_otp', to: 'generate_jwt', label: 'Verified' },
        { from: 'generate_jwt', to: 'dashboard' }
      ]
    };
  }

  // Generic process flowchart
  return {
    title: 'Process Workflow',
    layoutDirection: 'TB',
    nodes: [
      { id: 'start', type: 'roundRect', label: 'Start Request', fill: '#eff6ff', stroke: '#3b82f6' },
      { id: 'process', type: 'rect', label: 'Process Data', fill: '#f8fafc', stroke: '#475569' },
      { id: 'decision', type: 'diamond', label: 'Criteria Met?', fill: '#fef3c7', stroke: '#d97706' },
      { id: 'save', type: 'cylinder', label: 'Save Record', fill: '#f0fdf4', stroke: '#16a34a' },
      { id: 'reject', type: 'roundRect', label: 'Log Failure', fill: '#fef2f2', stroke: '#dc2626' },
      { id: 'complete', type: 'roundRect', label: 'Complete & Notify', fill: '#f0fdf4', stroke: '#16a34a' }
    ],
    edges: [
      { from: 'start', to: 'process' },
      { from: 'process', to: 'decision' },
      { from: 'decision', to: 'save', label: 'Yes' },
      { from: 'decision', to: 'reject', label: 'No' },
      { from: 'save', to: 'complete' }
    ]
  };
}

/**
 * Builds Fabric.js objects (nodes with labels and directional connector arrows)
 * arranged automatically in a clean hierarchical layout.
 */
export function buildFabricObjectsFromAiGraph(
  graph: AiDiagramGraph,
  centerX: number,
  centerY: number
): fabric.FabricObject[] {
  const isTB = graph.layoutDirection !== 'LR';

  // 1. Calculate node ranks (hierarchical layering, cycle-safe)
  const rawAdjList: Record<string, string[]> = {};
  const nodeIds = new Set(graph.nodes.map((n) => n.id));

  graph.nodes.forEach((n) => {
    rawAdjList[n.id] = [];
  });

  graph.edges.forEach((e) => {
    if (e.from !== e.to && nodeIds.has(e.from) && nodeIds.has(e.to)) {
      rawAdjList[e.from].push(e.to);
    }
  });

  // Detect and exclude back-edges via DFS so cycles (e.g., retry loops) never cause infinite loops
  const visitState: Record<string, 0 | 1 | 2> = {}; // 0=unvisited, 1=visiting, 2=visited
  const dagAdjList: Record<string, string[]> = {};
  const inDegree: Record<string, number> = {};

  graph.nodes.forEach((n) => {
    visitState[n.id] = 0;
    dagAdjList[n.id] = [];
    inDegree[n.id] = 0;
  });

  const dfs = (u: string) => {
    visitState[u] = 1;
    for (const v of rawAdjList[u] || []) {
      if (visitState[v] === 1) {
        // Back-edge creates a cycle — skip for rank computation (still drawn as an arrow)
        continue;
      }
      dagAdjList[u].push(v);
      inDegree[v] += 1;
      if (visitState[v] === 0) {
        dfs(v);
      }
    }
    visitState[u] = 2;
  };

  graph.nodes.forEach((n) => {
    if (visitState[n.id] === 0) {
      dfs(n.id);
    }
  });

  // Assign ranks on the guaranteed acyclic graph
  const ranks: Record<string, number> = {};
  const queue: string[] = [];

  graph.nodes.forEach((n) => {
    if (inDegree[n.id] === 0) {
      ranks[n.id] = 0;
      queue.push(n.id);
    }
  });

  if (queue.length === 0 && graph.nodes.length > 0) {
    ranks[graph.nodes[0].id] = 0;
    queue.push(graph.nodes[0].id);
  }

  let safetySteps = 0;
  const maxSteps = Math.max(graph.nodes.length * graph.nodes.length, 64);
  while (queue.length > 0 && safetySteps < maxSteps) {
    safetySteps += 1;
    const current = queue.shift()!;
    const currentRank = ranks[current] || 0;
    (dagAdjList[current] || []).forEach((next) => {
      if (ranks[next] === undefined || ranks[next] < currentRank + 1) {
        ranks[next] = Math.min(currentRank + 1, graph.nodes.length);
        queue.push(next);
      }
    });
  }

  // Ensure all nodes have a rank
  graph.nodes.forEach((n, idx) => {
    if (ranks[n.id] === undefined) {
      ranks[n.id] = Math.floor(idx / 2);
    }
  });

  // Group nodes by rank
  const rankGroups: Record<number, AiNode[]> = {};
  graph.nodes.forEach((n) => {
    const r = ranks[n.id];
    rankGroups[r] = rankGroups[r] || [];
    rankGroups[r].push(n);
  });

  const sortedRanks = Object.keys(rankGroups)
    .map(Number)
    .sort((a, b) => a - b);

  // Layout parameters
  const NODE_W = 160;
  const NODE_H = 75;
  const GAP_X = isTB ? 200 : 220;
  const GAP_Y = isTB ? 140 : 110;

  const nodeCoords: Record<string, { x: number; y: number; w: number; h: number }> = {};

  // Compute bounding box to center the whole diagram while preventing top/left clipping
  const totalRanks = sortedRanks.length;
  const maxInRank = Math.max(...Object.values(rankGroups).map((g) => g.length), 1);

  const totalWidth = isTB ? (maxInRank - 1) * GAP_X : (totalRanks - 1) * GAP_X;
  const totalHeight = isTB ? (totalRanks - 1) * GAP_Y : (maxInRank - 1) * GAP_Y;

  const startX = Math.max(NODE_W / 2 + 40, centerX - totalWidth / 2);
  const startY = Math.max(NODE_H / 2 + 40, centerY - totalHeight / 2);

  sortedRanks.forEach((rank, rankIndex) => {
    const group = rankGroups[rank];
    const groupCount = group.length;

    group.forEach((node, nodeIndex) => {
      let x = 0;
      let y = 0;

      if (isTB) {
        // rank determines Y, position in rank determines X
        const offset = ((groupCount - 1) * GAP_X) / 2;
        x = centerX - offset + nodeIndex * GAP_X;
        y = startY + rankIndex * GAP_Y;
      } else {
        // rank determines X, position in rank determines Y
        const offset = ((groupCount - 1) * GAP_Y) / 2;
        x = startX + rankIndex * GAP_X;
        y = centerY - offset + nodeIndex * GAP_Y;
      }

      nodeCoords[node.id] = { x, y, w: NODE_W, h: NODE_H };
    });
  });

  const createdObjects: fabric.FabricObject[] = [];

  // 2. Create Node Shapes & Text inside Groups
  graph.nodes.forEach((node) => {
    const coords = nodeCoords[node.id];
    if (!coords) return;

    const fill = node.fill || '#eff6ff';
    const stroke = node.stroke || '#3b82f6';

    let shapeObj: fabric.FabricObject;

    if (node.type === 'roundRect') {
      shapeObj = new fabric.Rect({
        width: coords.w,
        height: coords.h,
        rx: 14,
        ry: 14,
        fill,
        stroke,
        strokeWidth: 2,
        originX: 'center',
        originY: 'center'
      });
    } else if (node.type === 'ellipse') {
      shapeObj = new fabric.Ellipse({
        rx: coords.w / 2,
        ry: coords.h / 2,
        fill,
        stroke,
        strokeWidth: 2,
        originX: 'center',
        originY: 'center'
      });
    } else if (node.type === 'diamond') {
      const halfW = coords.w / 2;
      const halfH = coords.h / 2;
      shapeObj = new fabric.Polygon(
        [
          { x: 0, y: -halfH },
          { x: halfW, y: 0 },
          { x: 0, y: halfH },
          { x: -halfW, y: 0 }
        ],
        {
          fill,
          stroke,
          strokeWidth: 2,
          originX: 'center',
          originY: 'center'
        }
      );
    } else if (node.type === 'cylinder') {
      // 3D Cylinder simulated via rounded rectangle
      shapeObj = new fabric.Rect({
        width: coords.w,
        height: coords.h,
        rx: 8,
        ry: 8,
        fill,
        stroke,
        strokeWidth: 2,
        originX: 'center',
        originY: 'center'
      });
    } else {
      shapeObj = new fabric.Rect({
        width: coords.w,
        height: coords.h,
        fill,
        stroke,
        strokeWidth: 2,
        originX: 'center',
        originY: 'center'
      });
    }

    const textObj = new fabric.Textbox(node.label, {
      width: coords.w - 20,
      fontSize: 14,
      fontFamily: 'Inter',
      fontWeight: 'bold',
      fill: '#1e293b',
      textAlign: 'center',
      originX: 'center',
      originY: 'center',
      splitByGrapheme: false
    });

    const nodeGroup = new fabric.Group([shapeObj, textObj], {
      left: coords.x,
      top: coords.y,
      originX: 'center',
      originY: 'center',
      cornerStyle: 'circle',
      cornerColor: '#2563eb',
      borderColor: '#2563eb',
      transparentCorners: false,
      padding: 4
    });

    createdObjects.push(nodeGroup);
  });

  // 3. Create Connector Arrows for Edges
  graph.edges.forEach((edge) => {
    const fromNode = nodeCoords[edge.from];
    const toNode = nodeCoords[edge.to];
    if (!fromNode || !toNode) return;

    let startX = fromNode.x;
    let startY = fromNode.y;
    let endX = toNode.x;
    let endY = toNode.y;

    if (isTB) {
      startY = fromNode.y + fromNode.h / 2;
      endY = toNode.y - toNode.h / 2;
    } else {
      startX = fromNode.x + fromNode.w / 2;
      endX = toNode.x - toNode.w / 2;
    }

    // Direction vector
    const angle = Math.atan2(endY - startY, endX - startX);
    const headLength = 12;

    const arrowHead1X = endX - headLength * Math.cos(angle - Math.PI / 6);
    const arrowHead1Y = endY - headLength * Math.sin(angle - Math.PI / 6);
    const arrowHead2X = endX - headLength * Math.cos(angle + Math.PI / 6);
    const arrowHead2Y = endY - headLength * Math.sin(angle + Math.PI / 6);

    const pathData = `M ${startX} ${startY} L ${endX} ${endY} M ${arrowHead1X} ${arrowHead1Y} L ${endX} ${endY} L ${arrowHead2X} ${arrowHead2Y}`;

    const arrowPath = new fabric.Path(pathData, {
      stroke: '#475569',
      strokeWidth: 2,
      fill: '',
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
      selectable: true
    });

    createdObjects.push(arrowPath);

    // Optional Edge Label
    if (edge.label) {
      const midX = (startX + endX) / 2;
      const midY = (startY + endY) / 2 - 12;

      const edgeText = new fabric.Textbox(edge.label, {
        left: midX,
        top: midY,
        fontSize: 11,
        fontFamily: 'Inter',
        fill: '#475569',
        backgroundColor: '#ffffff',
        padding: 2,
        originX: 'center',
        originY: 'center',
        selectable: true
      });

      createdObjects.push(edgeText);
    }
  });

  return createdObjects;
}
