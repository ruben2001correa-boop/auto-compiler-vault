import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';

interface CodeViewerProps {
  filename: string;
  subtitle: string;
  code: string;
  onDownload: () => void;
}

export function CodeViewer({ filename, subtitle, code, onDownload }: CodeViewerProps) {
  const [copied, setCopied] = useState(false);

  const lines = code.split('\n');
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 font-mono truncate">{filename}</div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {subtitle} · {lines.length} líneas
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Guardar archivo</span>
          </button>
        </div>
      </div>

      <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[580px] overflow-y-auto">
        <table className="w-full border-collapse text-[13px] leading-6 font-mono">
          <tbody>
            {lines.map((line, index) => (
              <tr key={index} className="hover:bg-slate-900/70">
                <td className="select-none text-right pr-4 pl-4 text-slate-500 w-12 align-top tabular-nums border-r border-slate-800/80">
                  {index + 1}
                </td>
                <td className="pl-4 pr-6 whitespace-pre text-slate-100">{line || ' '}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
