import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Search, FileCode2, FolderOpen } from 'lucide-react';
import type { DetectedFileItem, GeneratedArtifactFile } from '../types/builder';

interface FileExplorerProps {
  keyFiles: DetectedFileItem[];
  allFiles: DetectedFileItem[];
  generatedFiles: GeneratedArtifactFile[];
  archiveName?: string | null;
  sourceOriginLabel?: string | null;
  rootPrefix?: string | null;
  activeTab: 'detected' | 'generated';
  onTabChange: (tab: 'detected' | 'generated') => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

const CATEGORY_LABELS: Record<DetectedFileItem['category'], string> = {
  config: 'Configuración',
  source: 'Código fuente',
  native: 'Nativo / Android',
  server: 'Servidor',
  asset: 'Recurso',
  other: 'Otro',
};

const ACTION_LABELS: Record<GeneratedArtifactFile['action'], { label: string; colorClass: string }> = {
  created: { label: 'Nuevo archivo', colorClass: 'text-[#A3E635]' },
  updated: { label: 'Actualizado', colorClass: 'text-[#00E5FF]' },
  preserved: { label: 'Preservado', colorClass: 'text-slate-400' },
};

export function FileExplorer({
  keyFiles,
  allFiles,
  generatedFiles,
  archiveName,
  sourceOriginLabel,
  rootPrefix,
  activeTab,
  onTabChange,
}: FileExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllFiles, setShowAllFiles] = useState(false);
  const [selectedGeneratedIndex, setSelectedGeneratedIndex] = useState(0);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setShowAllFiles(false);
    setSelectedGeneratedIndex(0);
  }, [archiveName, allFiles]);

  const filteredDetectedFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const baseList = query ? allFiles : showAllFiles ? allFiles : keyFiles;
    if (!query) return baseList;
    return baseList.filter(
      (item) =>
        item.path.toLowerCase().includes(query) ||
        CATEGORY_LABELS[item.category].toLowerCase().includes(query)
    );
  }, [allFiles, keyFiles, searchQuery, showAllFiles]);

  const activeGeneratedFile =
    generatedFiles[selectedGeneratedIndex] ?? generatedFiles[0] ?? null;

  const handleCopyCode = async (file: GeneratedArtifactFile) => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedPath(file.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0F1623] flex flex-col h-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 px-6 py-4">
        <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800/80">
          <button
            type="button"
            onClick={() => onTabChange('detected')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'detected'
                ? 'bg-[#172235] text-[#00E5FF]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Archivos detectados ({allFiles.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('generated')}
            disabled={generatedFiles.length === 0}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === 'generated'
                ? 'bg-[#172235] text-[#A3E635]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Archivos inyectados ({generatedFiles.length})
          </button>
        </div>

        {activeTab === 'detected' && (
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar ruta..."
                aria-label="Filtrar archivos detectados"
                className="w-44 sm:w-52 rounded-lg border border-slate-800 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none"
              />
            </div>

            {!searchQuery && allFiles.length > keyFiles.length && (
              <button
                type="button"
                onClick={() => setShowAllFiles((prev) => !prev)}
                className="text-xs font-medium text-[#00E5FF] hover:text-[#66F1FF] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showAllFiles ? 'Solo principales' : `Ver todos (${allFiles.length})`}
              </button>
            )}
          </div>
        )}
      </div>

      {(archiveName || sourceOriginLabel) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0A0F1A] px-6 py-2.5 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-2 text-slate-300 min-w-0">
            <FolderOpen className="h-3.5 w-3.5 text-[#00E5FF] shrink-0" />
            {archiveName && (
              <span className="text-[#00E5FF] font-semibold">
                ZIP: {archiveName}
              </span>
            )}
            {archiveName && sourceOriginLabel && (
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
            )}
            {sourceOriginLabel && (
              <span className="truncate">Origen: {sourceOriginLabel}</span>
            )}
          </div>
          {rootPrefix ? (
            <span className="text-slate-400 shrink-0">
              Carpeta raíz: {rootPrefix}
            </span>
          ) : (
            <span className="text-slate-500 shrink-0">Raíz directa /</span>
          )}
        </div>
      )}

      {activeTab === 'detected' ? (
        <div className="flex-1 overflow-auto max-h-[540px]">
          {filteredDetectedFiles.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-400">
              No se encontraron archivos que coincidan con "{searchQuery}".
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#0D1320] border-b border-slate-800 text-xs font-medium text-slate-400">
                <tr>
                  <th className="py-2.5 pl-6 pr-3">Ruta del archivo</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Tamaño</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {filteredDetectedFiles.map((file) => (
                  <tr
                    key={file.path}
                    className="h-10 transition-colors hover:bg-slate-800/35"
                  >
                    <td className="py-2 pl-6 pr-3 font-mono text-xs text-slate-200 break-all">
                      {file.path}
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-400 whitespace-nowrap">
                      <span>{CATEGORY_LABELS[file.category]}</span>
                      {file.isKeyFile && (
                        <>
                          <span className="mx-1.5 text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#00E5FF]">Principal</span>
                        </>
                      )}
                    </td>
                    <td className="py-2 pl-3 pr-6 text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {formatBytes(file.sizeBytes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="flex flex-col flex-1">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-6 py-3 bg-[#0B101B]">
            {generatedFiles.map((file, idx) => {
              const isSelected = idx === selectedGeneratedIndex;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedGeneratedIndex(idx)}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'border-[#00E5FF]/60 bg-[#00E5FF]/10 text-[#00E5FF]'
                      : 'border-slate-800 bg-[#0F1623] text-slate-300 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{file.path}</span>
                </button>
              );
            })}
          </div>

          {activeGeneratedFile && (
            <div className="flex flex-col flex-1">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800/80 px-6 py-3.5 bg-[#0D1320]">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`font-semibold ${ACTION_LABELS[activeGeneratedFile.action].colorClass}`}>
                      {ACTION_LABELS[activeGeneratedFile.action].label}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-slate-300">
                      {activeGeneratedFile.path}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {activeGeneratedFile.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyCode(activeGeneratedFile)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#00E5FF]/50 hover:text-[#00E5FF] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedPath === activeGeneratedFile.path ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#A3E635]" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copiar archivo</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="flex-1 overflow-auto max-h-[400px] bg-[#070A11] p-6 font-mono text-xs leading-relaxed text-slate-200">
                <code>{activeGeneratedFile.content}</code>
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
