import React, { ChangeEvent, useState } from 'react';
import { AlertCircle, FileUp, X } from 'lucide-react';
import { validateAndNormalizeProject } from '../../services/validationService';
import type { DiagramProject } from '../../types/diagram';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (project: DiagramProject) => void;
}

export function ImportModal({ isOpen, onClose, onImportSuccess }: ImportModalProps) {
  const [jsonText, setJsonText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  if (!isOpen) return null;

  const handleValidateAndSubmit = (raw: string) => {
    if (!raw.trim()) {
      setErrors(['Please select a file or paste project JSON.']);
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      const result = validateAndNormalizeProject(parsed);

      if (!result.isValid || !result.project) {
        setErrors(result.errors.length > 0 ? result.errors : ['Invalid DiagramCraft schema.']);
        return;
      }

      onImportSuccess(result.project);
      onClose();
    } catch {
      setErrors(['Syntax Error: Invalid JSON text. Please check for syntax errors or missing brackets.']);
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      setJsonText(text);
      handleValidateAndSubmit(text);
    } catch {
      setErrors(['Failed to read file from disk.']);
    }
    event.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-2xl border border-slate-200">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Import DiagramCraft Project</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a <code className="font-mono">.json</code> file or paste project data. Importing will load your pages and shapes.
            </p>
          </div>
          <button
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
            type="button"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-4 hover:border-blue-400 hover:bg-blue-50/50 cursor-pointer transition">
            <FileUp size={24} className="text-blue-600 mb-1" />
            <span className="text-xs font-semibold text-slate-700">Click to upload JSON file</span>
            <span className="text-[11px] text-slate-400">Accepts .json exported files</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Or Paste JSON Document
            </label>
            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                if (errors.length) setErrors([]);
              }}
              rows={8}
              className="w-full resize-none rounded-lg border border-slate-300 p-3 font-mono text-xs outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
              placeholder='{"title": "Architecture Diagram", "pages": [...]}'
            />
          </div>

          {errors.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 flex gap-2">
              <AlertCircle size={16} className="shrink-0 text-rose-500 mt-0.5" />
              <div className="space-y-1">
                {errors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition"
              type="button"
              onClick={() => handleValidateAndSubmit(jsonText)}
            >
              Validate & Import
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

