import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { copyTextSafe } from '../utils/clipboard';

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
    const ok = await copyTextSafe(code);
    setCopied(ok);
    if (ok) {
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="cyber-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-slate-800 bg-[#0a101d]">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-cyan-300 font-mono truncate">{filename}</div>
          <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {subtitle} · {lines.length} líneas
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-sm hover:border-cyan-400/50 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Guardar archivo</span>
          </button>
        </div>
      </div>

      <div className="bg-[#060911] text-slate-100 overflow-x-auto max-h-[580px] overflow-y-auto">
        <table className="w-full border-collapse text-[13px] leading-6 font-mono">
          <tbody>
            {lines.map((line, index) => (
              <tr key={index} className="hover:bg-cyan-950/20">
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
