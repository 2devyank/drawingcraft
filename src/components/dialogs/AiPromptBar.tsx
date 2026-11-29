import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  X,
  Key,
  Check,
  Loader2,
  AlertCircle,
  Wifi
} from 'lucide-react';
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_STORAGE_KEY,
  GEMINI_MODEL_STORAGE_KEY,
  SUPPORTED_GEMINI_MODELS,
  normalizeGeminiModel,
  testGeminiConnection,
  generateDiagramWithGemini,
  generateFallbackDiagram,
  buildFabricObjectsFromAiGraph
} from '../../services/aiDiagramService';
import type * as fabric from 'fabric';

interface AiPromptBarProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertObjects: (objects: fabric.FabricObject[]) => void;
  canvasCenter: { x: number; y: number };
}

const SAMPLE_PROMPTS = [
  { icon: '🚀', label: 'Microservices Architecture', prompt: 'Microservices architecture with API gateway, auth, payment, order service, and PostgreSQL' },
  { icon: '🔄', label: 'User Signup Flowchart', prompt: 'User registration flowchart with email validation, 2FA OTP verification, and welcome email' },
  { icon: '📦', label: 'Order Processing', prompt: 'Order fulfillment pipeline from checkout to inventory check, payment capture, packaging, and delivery tracking' },
  { icon: '🔀', label: 'Decision Tree', prompt: 'Customer support ticket escalation decision tree based on priority and customer tier' }
];

export function AiPromptBar({
  isOpen,
  onClose,
  onInsertObjects,
  canvasCenter
}: AiPromptBarProps) {
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showKeyConfig, setShowKeyConfig] = useState(false);

  const [apiKey, setApiKey] = useState(() => {
    return localStorage.getItem(GEMINI_API_STORAGE_KEY) || '';
  });
  const [modelName, setModelName] = useState(() => {
    const stored = localStorage.getItem(GEMINI_MODEL_STORAGE_KEY);
    const normalized = normalizeGeminiModel(stored);
    if (stored && stored !== normalized) {
      localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, normalized);
    }
    return normalized;
  });

  const isPresetModel = SUPPORTED_GEMINI_MODELS.some((m) => m.id === modelName);
  const [tempKey, setTempKey] = useState(apiKey);
  const [tempModel, setTempModel] = useState(isPresetModel ? modelName : 'custom');
  const [customModelInput, setCustomModelInput] = useState(isPresetModel ? '' : modelName);
  const [savedKeySuccess, setSavedKeySuccess] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setError(null);
      setTestResult(null);
    }
  }, [isOpen]);

  // Handle escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getEffectiveModel = () => {
    if (tempModel === 'custom') {
      return customModelInput.trim() || DEFAULT_GEMINI_MODEL;
    }
    return tempModel || modelName || DEFAULT_GEMINI_MODEL;
  };

  const handleGenerate = async (customPrompt?: string) => {
    const targetPrompt = (customPrompt || prompt).trim();
    if (!targetPrompt) return;

    setIsLoading(true);
    setError(null);

    try {
      const activeModel = getEffectiveModel();
      const graph = await generateDiagramWithGemini(targetPrompt, apiKey, activeModel);
      const objects = buildFabricObjectsFromAiGraph(graph, canvasCenter.x, canvasCenter.y);

      onInsertObjects(objects);
      setPrompt('');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to generate diagram. Please check your API key or network.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateFallback = () => {
    const targetPrompt = prompt.trim() || 'Process Workflow';
    const graph = generateFallbackDiagram(targetPrompt);
    const objects = buildFabricObjectsFromAiGraph(graph, canvasCenter.x, canvasCenter.y);
    onInsertObjects(objects);
    setPrompt('');
    onClose();
  };

  const handleSaveKey = () => {
    const cleanedKey = tempKey.trim();
    const chosenModel = getEffectiveModel();

    if (cleanedKey) {
      localStorage.setItem(GEMINI_API_STORAGE_KEY, cleanedKey);
    } else {
      localStorage.removeItem(GEMINI_API_STORAGE_KEY);
    }
    localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, chosenModel);

    setApiKey(cleanedKey);
    setModelName(chosenModel);
    setSavedKeySuccess(true);
    setTimeout(() => {
      setSavedKeySuccess(false);
      setShowKeyConfig(false);
    }, 900);
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    const chosenModel = getEffectiveModel();
    const res = await testGeminiConnection(tempKey.trim(), chosenModel);
    setTestResult({ ok: res.ok, message: res.message });
    setIsTesting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/25 backdrop-blur-[2px] animate-in fade-in duration-100">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden transition-all">
        {/* Header / Input Box */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100 bg-gradient-to-r from-blue-50/50 via-white to-purple-50/50">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <Sparkles size={18} />
          </div>

          <input
            ref={inputRef}
            type="text"
            disabled={isLoading}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isLoading) {
                handleGenerate();
              }
            }}
            placeholder="Describe a diagram to generate (e.g., 'E-commerce microservices with Kafka')..."
            className="flex-1 bg-transparent text-sm text-slate-800 placeholder-slate-400 outline-none font-medium"
          />

          <button
            type="button"
            disabled={isLoading || !prompt.trim()}
            onClick={() => handleGenerate()}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow hover:bg-blue-700 disabled:opacity-40 transition"
          >
            {isLoading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <span>Generate</span>
                <ArrowRight size={14} />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Loading state bar */}
        {isLoading && (
          <div className="px-5 py-4 flex items-center gap-3 bg-blue-50/60 border-b border-blue-100">
            <Loader2 size={18} className="animate-spin text-blue-600" />
            <div className="text-xs text-blue-900 font-medium">
              Gemini AI is analyzing your prompt and structuring shapes, layout, and connectors...
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-rose-50 text-rose-700 text-xs border-b border-rose-100">
            <div className="flex items-start gap-2">
              <AlertCircle size={16} className="shrink-0 text-rose-500 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={handleGenerateFallback}
              className="shrink-0 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white transition self-end sm:self-auto"
            >
              Use Offline Template
            </button>
          </div>
        )}

        {/* Quick Prompts */}
        <div className="p-4 bg-slate-50/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Quick Suggestions
            </span>
            <button
              type="button"
              onClick={() => setShowKeyConfig(!showKeyConfig)}
              className="flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600 transition"
            >
              <Key size={12} />
              <span>{showKeyConfig ? 'Hide API Key' : 'Configure Gemini API Key'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SAMPLE_PROMPTS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setPrompt(sample.prompt);
                  handleGenerate(sample.prompt);
                }}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 text-left text-xs font-medium text-slate-700 shadow-sm hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700 transition"
              >
                <span className="text-base">{sample.icon}</span>
                <span className="truncate">{sample.label}</span>
              </button>
            ))}
          </div>

          {/* API Key & Model Configuration Dropdown */}
          {showKeyConfig && (
            <div className="mt-3 p-3.5 rounded-xl border border-slate-200 bg-white text-xs space-y-3 animate-in fade-in duration-100 shadow-sm">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Active Gemini Model
                </label>
                <div className="flex gap-2">
                  <select
                    value={tempModel}
                    onChange={(e) => setTempModel(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-blue-500 bg-white"
                  >
                    {SUPPORTED_GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                    <option value="custom">Custom Model Endpoint...</option>
                  </select>
                </div>
                {tempModel === 'custom' && (
                  <input
                    type="text"
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    placeholder="e.g., gemini-3.8-flash, gemini-3-flash..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700">
                  Google Gemini API Key (Optional in Dev)
                </label>
                <p className="text-[11px] text-slate-500 mb-1.5">
                  Leave empty to use the server proxy (<code className="font-mono">.env.local</code>), or enter your own key (stored locally and sent via <code className="font-mono">x-goog-api-key</code> header).
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={tempKey}
                    onChange={(e) => setTempKey(e.target.value)}
                    placeholder="Using .env.local proxy (or paste key)"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={handleTestConnection}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
                  >
                    {isTesting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Wifi size={13} />
                    )}
                    <span>Test</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                  >
                    {savedKeySuccess ? (
                      <>
                        <Check size={14} className="text-white" />
                        <span>Saved!</span>
                      </>
                    ) : (
                      <span>Save</span>
                    )}
                  </button>
                </div>
                {testResult && (
                  <p
                    className={`mt-1.5 text-[11px] font-medium ${
                      testResult.ok ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {testResult.message}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
