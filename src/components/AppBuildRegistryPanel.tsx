import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  ExternalLink,
  History,
  PackageCheck,
  Search,
  Trash2,
} from 'lucide-react';
import type { CompiledAppRecord } from '../types/builder';

interface AppBuildRegistryPanelProps {
  records: CompiledAppRecord[];
  hasActiveProject: boolean;
  activePackageName?: string | null;
  pendingTargetRecord: CompiledAppRecord | null;
  isBusy: boolean;
  onSelectRecord: (record: CompiledAppRecord) => void;
  onCancelPendingTarget: () => void;
  onRemoveRecord: (recordId: string) => void;
}

function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  return /^https?:\/\//i.test(value.trim());
}

export function AppBuildRegistryPanel({
  records,
  hasActiveProject,
  activePackageName,
  pendingTargetRecord,
  isBusy,
  onSelectRecord,
  onCancelPendingTarget,
  onRemoveRecord,
}: AppBuildRegistryPanelProps) {
  const [query, setQuery] = useState('');

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.appName.toLowerCase().includes(q) ||
        r.appSlug.toLowerCase().includes(q) ||
        r.packageName.toLowerCase().includes(q) ||
        r.lastInstallerName.toLowerCase().includes(q) ||
        r.originOrUrl.toLowerCase().includes(q)
    );
  }, [records, query]);

  const normalizedActivePkg = (activePackageName ?? '').trim().toLowerCase();

  return (
    <section
      id="registro-apps"
      aria-label="Registro persistente de aplicaciones compiladas"
      className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#00E5FF] shrink-0" />
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Registro de Apps Compiladas
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            {records.length === 0
              ? 'Historial persistente vacío · Cada APK, EXE o ensamblado guarda su ID Android, versión y build automáticamente'
              : `${records.length} ${
                  records.length === 1 ? 'aplicación registrada' : 'aplicaciones registradas'
                } · Al cargar o elegir una app se conserva su packageName y se sugiere el build siguiente (+1)`}
          </p>
        </div>

        {records.length > 3 && (
          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar app, package o instalador..."
              aria-label="Buscar en registro de aplicaciones compiladas"
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none"
            />
          </div>
        )}
      </div>

      {pendingTargetRecord && !hasActiveProject && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-4 py-3 text-xs"
        >
          <div className="space-y-0.5 text-slate-200 min-w-0">
            <p className="font-semibold text-[#00E5FF]">
              Actualización preparada para: {pendingTargetRecord.appName} (
              {pendingTargetRecord.packageName})
            </p>
            <p className="text-slate-300">
              Sube ahora el archivo <span className="font-mono text-slate-100">.zip</span>{' '}
              actualizado. Se conservará este ID de paquete y se asignará automáticamente el{' '}
              <span className="font-mono text-[#A3E635] font-semibold">
                Build #{pendingTargetRecord.lastVersionCode + 1}
              </span>{' '}
              (previo: v{pendingTargetRecord.lastVersionName} · b
              {pendingTargetRecord.lastVersionCode}).
            </p>
          </div>

          <button
            type="button"
            onClick={onCancelPendingTarget}
            className="rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancelar selección
          </button>
        </div>
      )}

      {records.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 bg-[#090D16] px-5 py-6 text-xs text-slate-400 leading-relaxed">
          Todavía no hay compilaciones registradas. Cuando compiles un{' '}
          <span className="font-mono text-slate-200">.apk</span>, un{' '}
          <span className="font-mono text-slate-200">.exe</span> o exportes un paquete ensamblado,
          AutoBuilder Studio registrará aquí el nombre, slug,{' '}
          <span className="font-mono text-slate-200">packageName</span>, último{' '}
          <span className="font-mono text-slate-200">versionCode</span>, instalador y origen para
          que tus próximas actualizaciones nunca colisionen.
        </div>
      ) : filteredRecords.length === 0 ? (
        <p className="text-xs text-slate-400 py-4">
          Ninguna aplicación coincide con &ldquo;{query}&rdquo;.
        </p>
      ) : (
        <div className="divide-y divide-slate-800/90 border-t border-slate-800/80">
          {filteredRecords.map((record) => {
            const isMatchedCurrent =
              hasActiveProject &&
              normalizedActivePkg !== '' &&
              record.packageName.toLowerCase() === normalizedActivePkg;
            const isPending =
              !hasActiveProject && pendingTargetRecord?.id === record.id;
            const nextCode = record.lastVersionCode + 1;
            const clickableUrl = isHttpUrl(record.runUrl)
              ? record.runUrl
              : isHttpUrl(record.publicUrl)
              ? record.publicUrl
              : isHttpUrl(record.originOrUrl)
              ? record.originOrUrl
              : null;

            return (
              <div
                key={record.id}
                className={`py-4 first:pt-4 last:pb-1 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 transition-colors ${
                  isMatchedCurrent || isPending ? 'bg-[#00E5FF]/[0.03] -mx-3 px-3 rounded-lg' : ''
                }`}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                    <h3 className="font-display text-base font-semibold text-slate-50 truncate">
                      {record.appName}
                    </h3>
                    <span className="font-mono text-xs text-slate-400">
                      slug: {record.appSlug}
                    </span>
                    <span aria-hidden="true" className="text-slate-600 text-xs">
                      ·
                    </span>
                    <span className="font-mono text-xs text-[#00E5FF]">
                      {record.packageName}
                    </span>
                    {isMatchedCurrent && (
                      <>
                        <span aria-hidden="true" className="text-slate-600 text-xs">
                          ·
                        </span>
                        <span className="text-xs font-semibold text-[#A3E635]">
                          Activa en proyecto actual
                        </span>
                      </>
                    )}
                    {isPending && (
                      <>
                        <span aria-hidden="true" className="text-slate-600 text-xs">
                          ·
                        </span>
                        <span className="text-xs font-semibold text-[#00E5FF]">
                          Lista para recibir ZIP actualizado
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
                    <span>
                      Última versión:{' '}
                      <strong className="text-slate-100">v{record.lastVersionName}</strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>
                      Último versionCode:{' '}
                      <strong className="text-slate-100">{record.lastVersionCode}</strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-[#A3E635]">
                      Siguiente build sugerido: #{nextCode}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-400">
                      {record.buildTargetSummary} ({record.buildCount}{' '}
                      {record.buildCount === 1 ? 'comp.' : 'comps.'})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span className="font-mono text-slate-200 break-all">
                      Instalador: {record.lastInstallerName}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    {clickableUrl ? (
                      <a
                        href={clickableUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#00E5FF] hover:underline font-mono truncate max-w-md"
                      >
                        <span className="truncate">
                          Origen/URL: {record.githubRepo || record.originOrUrl}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="font-mono text-slate-400 truncate max-w-md">
                        Origen: {record.originOrUrl}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-400">
                      <Clock className="h-3 w-3 text-slate-500 shrink-0" />
                      <span>{record.lastBuildDisplay}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onSelectRecord(record)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      isMatchedCurrent
                        ? 'border-[#A3E635]/60 bg-[#A3E635]/15 text-[#A3E635] hover:bg-[#A3E635]/25'
                        : 'border-[#00E5FF]/55 bg-[#00E5FF]/10 text-[#00E5FF] hover:bg-[#00E5FF]/20'
                    }`}
                  >
                    {isMatchedCurrent ? (
                      <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {hasActiveProject
                        ? isMatchedCurrent
                          ? `Alinear Build #${nextCode}`
                          : `Aplicar ID y Build #${nextCode}`
                        : isPending
                        ? `Listo (Build #${nextCode})`
                        : `Actualizar (Build #${nextCode})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRemoveRecord(record.id)}
                    title={`Eliminar ${record.appName} del registro`}
                    aria-label={`Eliminar registro de ${record.appName}`}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#090D16] p-2 text-slate-400 transition-colors hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
