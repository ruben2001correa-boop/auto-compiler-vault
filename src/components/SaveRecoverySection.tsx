import { Download, History, ShieldCheck, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { getActiveSaveRoomId, getSaveStorageKey } from '../game/constants';
import {
  exportSaveToJsonString,
  getSaveBackupMetadataList,
  parseImportedSaveJson,
  restoreBackupSlot,
  type SaveBackupMeta,
} from '../game/saveBackup';
import type { PersistentState } from '../game/types';

interface SaveRecoverySectionProps {
  state?: PersistentState;
  onImportSave?: (saveObj: Record<string, unknown>, sourceLabel: string) => void;
  onNotify?: (msg: string) => void;
}

function formatAgeLabel(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin}m`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `hace ${diffHrs}h`;
  return new Date(ts).toLocaleDateString('es-ES');
}

export function SaveRecoverySection({
  state,
  onImportSave,
  onNotify,
}: SaveRecoverySectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  if (!state || !onImportSave) return null;

  const activeRoom = getActiveSaveRoomId();
  const primaryKey = getSaveStorageKey(activeRoom);
  const metas: SaveBackupMeta[] = getSaveBackupMetadataList(primaryKey);
  const backupSlots = metas.filter((m) => m.slot !== 'primary');
  void tick;

  const handleExport = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const jsonStr = exportSaveToJsonString(state, activeRoom);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const scopeTag = activeRoom ? `sala-${activeRoom}` : 'un-jugador';
      anchor.href = url;
      anchor.download = `one-pice-respaldo-${scopeTag}-dia${state.dayCount}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      const msg = `Respaldo exportado (${activeRoom ? `Sala ${activeRoom}` : 'Un Jugador'} · Día ${state.dayCount}).`;
      setStatusMsg(msg);
      onNotify?.(`💾 ${msg}`);
    } catch {
      setErrorMsg('No se pudo exportar el archivo de respaldo.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const parsed = parseImportedSaveJson(rawText);
      if (parsed.ok === false) {
        setErrorMsg(parsed.error);
        return;
      }
      onImportSave(parsed.stateObj, 'archivo JSON importado');
      setStatusMsg('Partida importada y validada con éxito.');
      setTick((t) => t + 1);
    } catch {
      setErrorMsg('Error leyendo el archivo seleccionado.');
    }
  };

  const handleRestoreSlot = (slot: 'backup_1' | 'backup_2') => {
    setErrorMsg(null);
    setStatusMsg(null);
    const restored = restoreBackupSlot(primaryKey, slot);
    if (!restored) {
      setErrorMsg('No se encontró una copia automática válida en esa ranura.');
      return;
    }
    onImportSave(
      restored,
      slot === 'backup_1' ? 'respaldo automático reciente' : 'respaldo automático anterior'
    );
    setStatusMsg('Copia local restaurada correctamente.');
    setTick((t) => t + 1);
  };

  return (
    <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          <span>Respaldo y Recuperación Local</span>
        </div>
        <span className="px-2 py-0.5 rounded bg-[#071522] border border-[#1f4263] text-[10px] font-bold text-cyan-200">
          Contexto: {activeRoom ? `Sala ${activeRoom}` : 'Un Jugador'}
        </span>
      </div>

      <p className="text-[11px] text-slate-300 leading-relaxed">
        El juego guarda automáticamente copias rotativas seguras y valida cada campo numérico al cargar. Puedes exportar un archivo <b>.json</b> o restaurar un punto automático anterior en cualquier momento.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleExport}
          className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Exportar Respaldo (.json)</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[42px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>Importar Respaldo (.json)</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {backupSlots.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-[#183852]">
          <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            <span>Copias Automáticas Locales ({backupSlots.length})</span>
          </div>
          {backupSlots.map((slotMeta) => (
            <div
              key={slotMeta.slot}
              className="rounded-lg bg-[#071522] border border-[#193852] px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-100">
                  {slotMeta.slot === 'backup_1' ? 'Última copia segura' : 'Copia previa'} · Día{' '}
                  {slotMeta.dayCount} · Nv.{slotMeta.level}
                </div>
                <div className="text-[10px] font-mono-num text-slate-400">
                  Balsa Nv.{slotMeta.raftLevel} · {slotMeta.oro} Oro · {formatAgeLabel(slotMeta.savedAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRestoreSlot(slotMeta.slot as 'backup_1' | 'backup_2')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0"
              >
                Restaurar
              </button>
            </div>
          ))}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/50 px-3 py-2 text-[11px] font-semibold text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg bg-rose-500/15 border border-rose-400/50 px-3 py-2 text-[11px] font-semibold text-rose-200">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
