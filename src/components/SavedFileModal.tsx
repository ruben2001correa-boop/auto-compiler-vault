import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDriveDownload,
  Monitor,
  RefreshCw,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { formatBytesReadable } from '../utils/chunkedZip';
import {
  ensureManagedBlobUrl,
  openOrShareSavedFile,
  retrySaveCompiledFile,
  type SavedFileRecord,
} from '../utils/universalFileSaver';

interface SavedFileModalProps {
  record: SavedFileRecord | null;
  onClose: () => void;
  onUpdatedRecord?: (next: SavedFileRecord) => void;
}

export function SavedFileModal({
  record,
  onClose,
  onUpdatedRecord,
}: SavedFileModalProps) {
  const [currentRecord, setCurrentRecord] = useState<SavedFileRecord | null>(record);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionIsError, setActionIsError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setCurrentRecord(record);
    setActionMessage(null);
    setActionIsError(false);
    setIsBusy(false);
  }, [record]);

  if (!currentRecord || currentRecord.status === 'cancelled') {
    return null;
  }

  const activeRecord = currentRecord;

  const runtimeLabel =
    activeRecord.runtime === 'android-capacitor'
      ? 'APK Android Nativa'
      : activeRecord.runtime === 'desktop-electron'
      ? 'App Windows Escritorio (.exe)'
      : activeRecord.runtime === 'desktop-nwjs'
      ? 'Escritorio NW.js'
      : 'Navegador Web';

  const RuntimeIcon =
    activeRecord.runtime === 'android-capacitor'
      ? Smartphone
      : activeRecord.runtime === 'desktop-electron' ||
        activeRecord.runtime === 'desktop-nwjs'
      ? Monitor
      : Globe;

  const isApk = activeRecord.fileName.toLowerCase().endsWith('.apk');
  const isRetrying = activeRecord.status === 'retrying' || isBusy;
  const isFailed = activeRecord.status === 'failed' && !isRetrying;

  const directDownloadHref =
    activeRecord.manualDownloadUrl ||
    ensureManagedBlobUrl(activeRecord.blob, activeRecord.mimeType, activeRecord.id);

  const permissionLabel =
    activeRecord.permissionState === 'granted'
      ? 'Permiso de almacenamiento concedido'
      : activeRecord.permissionState === 'scoped-android'
      ? 'Almacenamiento con ámbito Android (Documents / FileProvider)'
      : activeRecord.permissionState === 'denied' ||
        activeRecord.permissionState === 'prompt'
      ? 'Permiso de almacenamiento público limitado'
      : null;

  const handleOpenOrShare = async () => {
    setIsBusy(true);
    setActionMessage(null);
    setActionIsError(false);
    try {
      const res = await openOrShareSavedFile(activeRecord);
      if (res.updatedRecord) {
        setCurrentRecord(res.updatedRecord);
        if (res.updatedRecord.status === 'saved') {
          onUpdatedRecord?.(res.updatedRecord);
        }
      }
      setActionIsError(!res.ok);
      setActionMessage(res.detail);
    } catch (err) {
      setActionIsError(true);
      setActionMessage(
        err instanceof Error ? err.message : 'No se pudo compartir o abrir el archivo.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleRetryOrResave = async (preferBrowserBlobOnly = false) => {
    setIsBusy(true);
    setActionMessage(null);
    setActionIsError(false);
    try {
      const next = await retrySaveCompiledFile(activeRecord, {
        preferShareOnAndroid: true,
        allowWebSavePicker: !preferBrowserBlobOnly,
        suppressUiCallback: true,
        onStatusChange: (snapshot) => {
          setCurrentRecord(snapshot);
        },
      });
      if (next.status === 'saved') {
        setCurrentRecord(next);
        onUpdatedRecord?.(next);
        setActionIsError(false);
        setActionMessage(`Archivo guardado en: ${next.savedPathLabel}`);
      } else if (next.status === 'cancelled') {
        setCurrentRecord(activeRecord);
        setActionIsError(false);
        setActionMessage('Selección de carpeta cancelada. Puedes usar "Descarga directa" o reintentar.');
      } else {
        setCurrentRecord(next);
        setActionIsError(true);
        setActionMessage(
          next.errorMessage || 'El reintento no pudo completar el guardado automático.'
        );
      }
    } catch (err) {
      setActionIsError(true);
      setActionMessage(
        err instanceof Error ? err.message : 'No se pudo volver a guardar el archivo.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const borderAccentClass = isFailed
    ? 'border-rose-500/55'
    : isRetrying
    ? 'border-[#00E5FF]/55'
    : 'border-[#A3E635]/45';

  const statusBadge = isRetrying
    ? {
        label: `Reintentando guardado (intento #${activeRecord.attemptsCount ?? 1})`,
        badgeClass: 'border-[#00E5FF]/45 bg-[#00E5FF]/15 text-[#7CF2FF]',
        iconWrapClass: 'border-[#00E5FF]/40 bg-[#00E5FF]/15 text-[#00E5FF]',
      }
    : isFailed
    ? {
        label: 'Fallo al guardar automáticamente',
        badgeClass: 'border-rose-500/45 bg-rose-500/15 text-rose-200',
        iconWrapClass: 'border-rose-500/45 bg-rose-500/15 text-rose-400',
      }
    : {
        label: 'Guardado completado',
        badgeClass: 'border-[#A3E635]/45 bg-[#A3E635]/15 text-[#D9F99D]',
        iconWrapClass: 'border-[#A3E635]/40 bg-[#A3E635]/15 text-[#A3E635]',
      };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Estado de guardado de archivo"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border ${borderAccentClass} bg-[#0F1623] p-6 shadow-2xl space-y-5`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`rounded-xl border p-2.5 shrink-0 ${statusBadge.iconWrapClass}`}>
              {isRetrying ? (
                <RefreshCw className="h-6 w-6 animate-spin" />
              ) : isFailed ? (
                <AlertTriangle className="h-6 w-6" />
              ) : (
                <CheckCircle2 className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#00E5FF]">
                <RuntimeIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{runtimeLabel}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="tabular-nums text-slate-300">
                  {formatBytesReadable(activeRecord.sizeBytes)}
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-50 break-all">
                {isFailed
                  ? `No se pudo guardar: ${activeRecord.fileName}`
                  : isRetrying
                  ? `Guardando: ${activeRecord.fileName}`
                  : `Archivo listo: ${activeRecord.fileName}`}
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadge.badgeClass}`}
              >
                {statusBadge.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar confirmación de guardado"
            className="rounded-lg border border-slate-700 bg-[#090D16] p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-2 text-xs">
          <div className="flex items-center gap-2 text-slate-400 font-medium">
            <HardDriveDownload
              className={`h-4 w-4 shrink-0 ${
                isFailed ? 'text-rose-400' : isRetrying ? 'text-[#00E5FF]' : 'text-[#A3E635]'
              }`}
            />
            <span>
              {isFailed ? 'Destino intentado:' : 'Ruta o destino del archivo:'}
            </span>
          </div>
          <p className="font-mono text-slate-100 break-all leading-relaxed">
            <strong
              className={
                isFailed
                  ? 'text-rose-300'
                  : isRetrying
                  ? 'text-[#00E5FF]'
                  : 'text-[#A3E635]'
              }
            >
              {activeRecord.savedPathLabel}
            </strong>
          </p>

          {permissionLabel && activeRecord.runtime === 'android-capacitor' && (
            <p className="text-[11px] font-mono text-slate-400">
              Estado de permiso Android: {permissionLabel}
            </p>
          )}

          {isApk && activeRecord.runtime === 'android-capacitor' && !isFailed && (
            <p className="text-[11px] text-slate-300 leading-relaxed pt-1">
              Toca <strong className="text-[#00E5FF]">Compartir / Instalar APK</strong> para abrirlo directamente con el instalador del paquete de Android.
            </p>
          )}

          {activeRecord.errorMessage && (
            <p className="text-[11px] text-rose-300 leading-relaxed pt-1 break-words">
              Detalle: {activeRecord.errorMessage}
            </p>
          )}

          {activeRecord.warningNote && !activeRecord.errorMessage && (
            <p className="text-[11px] text-amber-300 leading-relaxed pt-1">
              {activeRecord.warningNote}
            </p>
          )}
        </div>

        {actionMessage && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-xs break-words ${
              actionIsError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-100'
                : 'border-[#00E5FF]/35 bg-[#00E5FF]/10 text-slate-100'
            }`}
          >
            {actionMessage}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={isRetrying}
            onClick={() => void handleRetryOrResave(false)}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-[#A3E635]/50 bg-[#A3E635]/15 px-4 py-2.5 text-xs font-semibold text-[#E2F7BA] hover:bg-[#A3E635]/25 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isRetrying ? (
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span>
              {isFailed
                ? 'Reintentar guardado'
                : activeRecord.runtime === 'web-browser'
                ? 'Descargar de nuevo / Elegir ruta'
                : 'Volver a guardar copia'}
            </span>
          </button>

          {(activeRecord.shareSupported || activeRecord.runtime !== 'desktop-electron' || !isFailed) && (
            <button
              type="button"
              disabled={isRetrying || (isFailed && !activeRecord.nativeUri && activeRecord.runtime === 'android-capacitor')}
              onClick={() => void handleOpenOrShare()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#00E5FF] px-4 py-2.5 text-xs font-bold text-[#041019] hover:bg-[#52F0FF] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {activeRecord.runtime === 'android-capacitor' || activeRecord.shareSupported ? (
                <Share2 className="h-4 w-4 shrink-0" />
              ) : (
                <FolderOpen className="h-4 w-4 shrink-0" />
              )}
              <span>
                {activeRecord.runtime === 'android-capacitor'
                  ? isApk
                    ? 'Compartir / Instalar APK'
                    : 'Abrir / Compartir'
                  : activeRecord.runtime === 'desktop-electron'
                  ? 'Abrir carpeta'
                  : activeRecord.shareSupported
                  ? 'Compartir archivo'
                  : 'Guardar copia'}
              </span>
            </button>
          )}
        </div>

        {directDownloadHref && activeRecord.runtime !== 'desktop-electron' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#090D16]/80 px-3.5 py-2.5 text-[11px]">
            <span className="text-slate-400">
              ¿No inició la descarga? Usa el enlace directo (permanece activo):
            </span>
            <a
              href={directDownloadHref}
              download={activeRecord.fileName}
              rel="noopener"
              className="inline-flex items-center gap-1.5 font-semibold text-[#00E5FF] hover:text-[#7CF2FF] underline underline-offset-2"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>Descarga directa ({activeRecord.fileName})</span>
            </a>
          </div>
        )}

        <p className="text-[11px] font-mono text-slate-500 text-right">
          AutoBuilder Studio · Marea Mutante Estudio
        </p>
      </div>
    </div>
  );
}
