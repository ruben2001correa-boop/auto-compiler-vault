import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  Copy,
  Download,
  Edit3,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { copyToClipboard, downloadTextFile } from '../utils/formatters';
import {
  CloudBackupResult,
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  fetchCloudBackup,
  formatDisplayDateTime,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';
import { isValidPin, normalizePinInput } from '../utils/authSecurity';
import {
  StoredRcbakEntry,
  listStoredRcbakBackups,
  readStoredRcbakBackup,
} from '../utils/encryptedBackup';
import type { LegalModalTab } from '../components/LegalPrivacyModal';
import { LEGAL_VERSION } from '../legal/legalDocuments';

interface Props {
  kind: string | null;
  onClose: () => void;
  onOpenLegal?: (tab?: LegalModalTab) => void;
}

export const SettingsModals: React.FC<Props> = ({
  kind,
  onClose,
  onOpenLegal,
}) => {
  const {
    db,
    session,
    activeAccount,
    isOwner,
    hasPermission,
    settings,
    tempPaymentsCount,
    updateSettings,
    setRouteCode,
    syncAllTemporaryPayments,
    addMessageTemplate,
    updateMessageTemplate,
    deleteMessageTemplate,
    addHoliday,
    deleteHoliday,
    loadPresetHolidays,
    exportBackupJson,
    restoreBackupJson,
    dailyRcbakMeta,
    createEncryptedBackupRcbak,
    restoreEncryptedBackupRcbak,
    syncStatus,
    lastSyncAt,
    lastSyncError,
    syncNow,
    restoreCloudBackup,
    preRestoreBackupMeta,
    rollbackPreRestoreBackup,
    createAccount,
    updateAccount,
    updateAccountPin,
    showToast,
  } = usePortfolio();

  // Profile & App Name
  const [profName, setProfName] = useState(activeAccount?.fullName || '');
  const [profNewPin, setProfNewPin] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [appNameInput, setAppNameInput] = useState(
    settings.appName || 'Ruta Cobro'
  );

  // Friend / Collector Account
  const [friendName, setFriendName] = useState('');
  const [friendUser, setFriendUser] = useState('');
  const [friendPhone, setFriendPhone] = useState('');
  const [friendPin, setFriendPin] = useState('');
  const [friendRoute, setFriendRoute] = useState('RUTA-02');
  const [creatingFriend, setCreatingFriend] = useState(false);

  // Llavero
  const [routeInput, setRouteInput] = useState(session.routeCode);
  const [pinInput, setPinInput] = useState('');
  const [savingLlavero, setSavingLlavero] = useState(false);

  // Company
  const [compName, setCompName] = useState(settings.companyName);
  const [compNit, setCompNit] = useState(settings.companyNit);
  const [compPhone, setCompPhone] = useState(settings.companyPhone);
  const [compAddr, setCompAddr] = useState(settings.companyAddress);
  const [compNote, setCompNote] = useState(settings.receiptNote);
  const [collectSundays, setCollectSundays] = useState(settings.collectSundays);
  const [allowFreeDays, setAllowFreeDays] = useState(settings.allowFreeDays);
  const [excludeHolidayMora, setExcludeHolidayMora] = useState(
    settings.excludeHolidayMora
  );

  // Holidays
  const [holDate, setHolDate] = useState('');
  const [holName, setHolName] = useState('');

  // Templates
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [editingTplId, setEditingTplId] = useState<number | null>(null);

  // Backup (strictly isolated to session.ownerPhone)
  const [backupImportText, setBackupImportText] = useState('');
  const lockedOwnerPhone = cleanColombianPhone(session.ownerPhone);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudBackup, setCloudBackup] = useState<CloudBackupResult | null>(null);
  const [confirmRestoreStep, setConfirmRestoreStep] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [rcbakBusy, setRcbakBusy] = useState(false);
  const [rcbakStatusMsg, setRcbakStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [storedRcbakList, setStoredRcbakList] = useState<StoredRcbakEntry[]>([]);

  // System
  const [sysPrinter, setSysPrinter] = useState(settings.printerName);
  const [sysWhatsApp, setSysWhatsApp] = useState(settings.helpWhatsAppNumber);
  const [sysGps, setSysGps] = useState(settings.trackGps);

  useEffect(() => {
    if (kind === 'backup') {
      setConfirmRestoreStep(false);
      setCloudError(null);
      setCloudBackup(null);
      setRcbakStatusMsg(null);
      if (isValidColombianMobile(lockedOwnerPhone)) {
        void listStoredRcbakBackups(lockedOwnerPhone).then(setStoredRcbakList);
      } else {
        setStoredRcbakList([]);
      }
    } else if (kind === 'llavero') {
      setRouteInput(session.routeCode);
      setPinInput('');
    } else if (kind === 'profile') {
      setProfName(activeAccount?.fullName || '');
      setProfNewPin('');
      setAppNameInput(settings.appName || 'Ruta Cobro');
    }
  }, [
    kind,
    lockedOwnerPhone,
    dailyRcbakMeta?.savedAt,
    session.routeCode,
    activeAccount?.fullName,
    settings.appName,
  ]);

  if (!kind) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-neutral-100 pb-2">
          <h3 className="text-sm font-extrabold uppercase text-neutral-900">
            {kind === 'main_adjust' && 'Ajuste Principal'}
            {kind === 'low_signal' && 'Baja Señal Internet'}
            {kind === 'llavero' && 'Llavero de Ruta'}
            {kind === 'company' && 'Datos de Empresa'}
            {kind === 'holidays' && 'Feriados'}
            {kind === 'msg_templates' && 'Plantilla Mensajes'}
            {kind === 'receipt_templates' && 'Plantilla Recibos'}
            {kind === 'backup' && 'Copia de Seguridad (Nube / .rcbak)'}
            {kind === 'system' && 'Configuración del Sistema'}
            {kind === 'profile' && 'Perfil y Nombre de App'}
            {kind === 'friend_account' && 'Crear Cuenta A Un Amig@'}
          </h3>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* AJUSTE PRINCIPAL */}
        {kind === 'main_adjust' && (
          <div className="space-y-3 text-xs">
            <ToggleRow
              label="Lista Compacta"
              checked={settings.compactList}
              onChange={(v) => updateSettings({ compactList: v })}
            />
            <ToggleRow
              label="Mostrar Íconos Favorito"
              checked={settings.showIcons}
              onChange={(v) => updateSettings({ showIcons: v })}
            />
            <ToggleRow
              label="Ocultar Clientes Sin Saldo"
              checked={settings.hideClients}
              onChange={(v) => updateSettings({ hideClients: v })}
            />
            <div>
              <div className="mb-1.5 font-bold text-neutral-700">
                Tamaño de Letra
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[1.0, 1.25, 1.5].map((s) => (
                  <button
                    key={s}
                    onClick={() => updateSettings({ fontScale: s })}
                    className={`h-9 rounded-xl font-extrabold ${
                      Math.abs(settings.fontScale - s) < 0.05
                        ? 'bg-[#C62828] text-white'
                        : 'bg-neutral-100 text-neutral-700'
                    }`}
                  >
                    {s}X
                  </button>
                ))}
              </div>
            </div>
            {onOpenLegal && <LegalSettingsPanel onOpenLegal={onOpenLegal} />}
          </div>
        )}

        {/* BAJA SEÑAL */}
        {kind === 'low_signal' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2 rounded-xl bg-orange-50 p-3 text-orange-900">
              <WifiOff className="h-5 w-5 shrink-0 text-orange-600" />
              <span>
                Modo offline local activo. Todos los cobros y clientes se
                guardan en el teléfono sin requerir internet.
              </span>
            </div>
            <ToggleRow
              label="Activar Modo Baja Señal"
              checked={settings.lowSignalMode}
              onChange={(v) => {
                updateSettings({ lowSignalMode: v });
                showToast(
                  v ? 'Modo Baja Señal activado' : 'Modo Baja Señal desactivado'
                );
              }}
            />
            {(isOwner || hasPermission('canRegisterPayments')) && (
              <button
                onClick={syncAllTemporaryPayments}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2E7D32] font-extrabold text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Sincronizar Pagos Temporales ({tempPaymentsCount})
              </button>
            )}
          </div>
        )}

        {/* LLAVERO */}
        {kind === 'llavero' && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-neutral-700">Código Ruta</label>
              {!isOwner && session.assignedRoutes.length > 1 ? (
                <select
                  value={routeInput}
                  onChange={(e) => setRouteInput(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 font-bold uppercase"
                >
                  {session.assignedRoutes.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={routeInput}
                  readOnly={!isOwner}
                  onChange={(e) => setRouteInput(e.target.value)}
                  className={`mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold uppercase ${
                    !isOwner ? 'bg-neutral-100 text-neutral-600' : ''
                  }`}
                />
              )}
              {!isOwner && (
                <p className="mt-1 text-[10px] text-neutral-500">
                  Ruta asignada por el titular ({session.ownerPhone}).
                </p>
              )}
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                Cambiar PIN de Seguridad (4 a 5 dígitos, opcional)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={5}
                value={pinInput}
                onChange={(e) => setPinInput(normalizePinInput(e.target.value))}
                placeholder="Deja vacío para mantener el PIN actual"
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold tracking-widest"
              />
            </div>
            <button
              disabled={savingLlavero}
              onClick={async () => {
                if (pinInput.trim()) {
                  if (!isValidPin(pinInput)) {
                    showToast('El nuevo PIN debe tener 4 o 5 dígitos numéricos.');
                    return;
                  }
                  if (activeAccount) {
                    setSavingLlavero(true);
                    const res = await updateAccountPin(activeAccount.id, pinInput);
                    setSavingLlavero(false);
                    if (!res.ok) {
                      showToast(res.error || 'No se pudo actualizar el PIN.');
                      return;
                    }
                  }
                }
                setRouteCode(routeInput);
                showToast('Llavero actualizado');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white disabled:opacity-60"
            >
              {savingLlavero ? 'Guardando...' : 'Guardar Llavero'}
            </button>
          </div>
        )}

        {/* EMPRESA */}
        {kind === 'company' && (
          <div className="space-y-2.5 text-xs">
            <input
              type="text"
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              placeholder="Nombre Empresa"
              className="h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={compNit}
                onChange={(e) => setCompNit(e.target.value)}
                placeholder="NIT / RUC"
                className="h-10 rounded-xl border border-neutral-300 px-3"
              />
              <input
                type="text"
                value={compPhone}
                onChange={(e) => setCompPhone(e.target.value)}
                placeholder="Teléfono"
                className="h-10 rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <input
              type="text"
              value={compAddr}
              onChange={(e) => setCompAddr(e.target.value)}
              placeholder="Dirección"
              className="h-10 w-full rounded-xl border border-neutral-300 px-3"
            />
            <input
              type="text"
              value={compNote}
              onChange={(e) => setCompNote(e.target.value)}
              placeholder="Nota al pie de recibos"
              className="h-10 w-full rounded-xl border border-neutral-300 px-3"
            />
            <ToggleRow
              label="Cobrar Domingos"
              checked={collectSundays}
              onChange={setCollectSundays}
            />
            <ToggleRow
              label="Permitir Días Libres"
              checked={allowFreeDays}
              onChange={setAllowFreeDays}
            />
            <ToggleRow
              label="Omitir Mora en Festivos"
              checked={excludeHolidayMora}
              onChange={setExcludeHolidayMora}
            />
            <button
              onClick={() => {
                updateSettings({
                  companyName: compName,
                  companyNit: compNit,
                  companyPhone: compPhone,
                  companyAddress: compAddr,
                  receiptNote: compNote,
                  collectSundays,
                  allowFreeDays,
                  excludeHolidayMora,
                });
                showToast('Datos de empresa guardados');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
            >
              Guardar Empresa
            </button>
          </div>
        )}

        {/* FERIADOS */}
        {kind === 'holidays' && (
          <div className="space-y-3 text-xs">
            <ToggleRow
              label="Omitir mora en días festivos"
              checked={settings.excludeHolidayMora}
              onChange={(v) => updateSettings({ excludeHolidayMora: v })}
            />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => loadPresetHolidays('CO')}
                className="rounded-lg bg-yellow-100 py-2 font-bold text-yellow-900"
              >
                Colombia 2026
              </button>
              <button
                onClick={() => loadPresetHolidays('MX')}
                className="rounded-lg bg-green-100 py-2 font-bold text-green-900"
              >
                México 2026
              </button>
              <button
                onClick={() => loadPresetHolidays('PE')}
                className="rounded-lg bg-red-100 py-2 font-bold text-red-900"
              >
                Perú 2026
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="date"
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
                className="h-9 rounded-lg border border-neutral-300 px-2"
              />
              <input
                type="text"
                value={holName}
                onChange={(e) => setHolName(e.target.value)}
                placeholder="Nombre festivo"
                className="h-9 flex-1 rounded-lg border border-neutral-300 px-2"
              />
              <button
                onClick={() => {
                  addHoliday(holDate, holName);
                  setHolDate('');
                  setHolName('');
                }}
                className="rounded-lg bg-[#1565C0] px-2.5 font-bold text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {db.holidays.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-lg bg-neutral-50 px-2.5 py-1.5"
                >
                  <span>
                    <strong>{h.date}</strong> — {h.name}
                  </span>
                  <button
                    onClick={() => deleteHoliday(h.id)}
                    className="text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PLANTILLA MENSAJES */}
        {kind === 'msg_templates' && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-950">
              Las sugerencias de temporada (Navidad, Año Nuevo, Reyes y Semana
              Santa) se activan automáticamente según la fecha al abrir
              WhatsApp. Aquí puedes guardar tus plantillas personalizadas.
            </div>
            <div className="space-y-2 rounded-xl bg-neutral-50 p-2.5">
              <input
                type="text"
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="Título (ej: Recordatorio Pago)"
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5"
              />
              <textarea
                rows={2}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="Usa {nombre}, {saldo}, {cuota}..."
                className="w-full rounded-lg border border-neutral-300 bg-white p-2"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (editingTplId !== null) {
                      const existing = db.messageTemplates.find(
                        (t) => t.id === editingTplId
                      );
                      updateMessageTemplate({
                        id: editingTplId,
                        title: tplTitle,
                        body: tplBody,
                        createdAt: existing?.createdAt ?? Date.now(),
                      });
                      setEditingTplId(null);
                    } else {
                      addMessageTemplate(tplTitle, tplBody);
                    }
                    setTplTitle('');
                    setTplBody('');
                  }}
                  className="h-9 flex-1 rounded-lg bg-[#2E7D32] font-extrabold text-white"
                >
                  {editingTplId !== null
                    ? 'Guardar Cambios'
                    : '+ Guardar Plantilla'}
                </button>
                {editingTplId !== null && (
                  <button
                    onClick={() => {
                      setEditingTplId(null);
                      setTplTitle('');
                      setTplBody('');
                    }}
                    className="h-9 rounded-lg border border-neutral-300 bg-white px-3 font-bold text-neutral-700"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </div>
            {db.messageTemplates.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-neutral-200 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="min-w-0 truncate">{t.title}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      onClick={() => {
                        setEditingTplId(t.id);
                        setTplTitle(t.title);
                        setTplBody(t.body);
                      }}
                      className="text-[#1565C0]"
                      title="Editar plantilla"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => deleteMessageTemplate(t.id)}
                      className="text-red-500"
                      title="Eliminar plantilla"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-neutral-600">{t.body}</p>
              </div>
            ))}
          </div>
        )}

        {/* PLANTILLA RECIBOS */}
        {kind === 'receipt_templates' && (
          <div className="space-y-2 text-xs">
            {['CLÁSICO', 'COMPACTO', 'DETALLADO'].map((st) => (
              <button
                key={st}
                onClick={() => {
                  updateSettings({ receiptStyle: st });
                  showToast(`Plantilla recibo: ${st}`);
                }}
                className={`flex w-full items-center justify-between rounded-xl border p-3 font-extrabold ${
                  settings.receiptStyle === st
                    ? 'border-[#C62828] bg-red-50 text-[#C62828]'
                    : 'border-neutral-200 bg-white text-neutral-700'
                }`}
              >
                <span>Estilo {st}</span>
                {settings.receiptStyle === st && <span>✓ Activo</span>}
              </button>
            ))}
          </div>
        )}

        {/* BACKUP (.rcbak ENCRYPTED + JSON + CLOUD D1) */}
        {kind === 'backup' && (
          <div className="space-y-3 text-xs">
            {/* Encrypted .rcbak daily backup & account-locked import (Titular OR assigned Cobrador) */}
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold text-emerald-950">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  Copia Diaria Cifrada (.rcbak)
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  AES-GCM + PBKDF2
                </span>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2 text-[11px] text-emerald-950">
                {dailyRcbakMeta ? (
                  <>
                    <div className="font-bold">
                      Última copia automática: {dailyRcbakMeta.lastDate}
                    </div>
                    <div className="truncate text-[10px] text-emerald-700">
                      {dailyRcbakMeta.fileName} ·{' '}
                      {formatDisplayDateTime(dailyRcbakMeta.savedAt)}
                    </div>
                  </>
                ) : (
                  <div className="text-emerald-900">
                    Se guarda automáticamente una vez al día al usar la cartera ({lockedOwnerPhone || 'sin titular'}).
                  </div>
                )}
              </div>

              {storedRcbakList.length > 0 && isOwner && (
                <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-emerald-200 bg-white p-2">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-800">
                    Copias guardadas en el equipo ({storedRcbakList.length})
                  </div>
                  {storedRcbakList.slice(0, 5).map((entry) => (
                    <div
                      key={entry.key}
                      className="flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="truncate font-semibold text-neutral-700">
                        {entry.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const content = await readStoredRcbakBackup(
                            lockedOwnerPhone,
                            entry.fileName
                          );
                          if (!content) {
                            showToast('No se pudo leer el archivo .rcbak guardado.');
                            return;
                          }
                          downloadTextFile(
                            entry.fileName,
                            content,
                            'application/octet-stream'
                          );
                          showToast(`Descargado ${entry.fileName}`);
                        }}
                        className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 font-extrabold text-emerald-900"
                      >
                        Descargar
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {isOwner && (
                  <button
                    type="button"
                    disabled={rcbakBusy}
                    onClick={async () => {
                      setRcbakBusy(true);
                      setRcbakStatusMsg(null);
                      const res = await createEncryptedBackupRcbak();
                      setRcbakBusy(false);
                      if (!res.ok || !res.content || !res.fileName) {
                        setRcbakStatusMsg({
                          ok: false,
                          text: res.error || 'No se pudo generar el archivo .rcbak.',
                        });
                        return;
                      }
                      downloadTextFile(
                        res.fileName,
                        res.content,
                        'application/octet-stream'
                      );
                      setRcbakStatusMsg({
                        ok: true,
                        text: `Respaldo cifrado generado: ${res.fileName}`,
                      });
                      showToast('Respaldo cifrado .rcbak descargado');
                      void listStoredRcbakBackups(lockedOwnerPhone).then(
                        setStoredRcbakList
                      );
                    }}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 font-extrabold text-white disabled:opacity-60"
                  >
                    <Download className="h-4 w-4" />
                    {rcbakBusy ? 'Cifrando...' : 'Guardar / Descargar .rcbak'}
                  </button>
                )}

                <label
                  className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-3 font-extrabold text-white ${
                    !isOwner ? 'sm:col-span-2' : ''
                  }`}
                >
                  <Upload className="h-4 w-4" /> Importar archivo .rcbak
                  <input
                    type="file"
                    accept=".rcbak,application/json,application/octet-stream"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        setRcbakBusy(true);
                        const out = await restoreEncryptedBackupRcbak(
                          String(reader.result || '')
                        );
                        setRcbakBusy(false);
                        setRcbakStatusMsg({ ok: out.ok, text: out.message });
                        if (out.ok) {
                          onClose();
                        } else {
                          showToast(out.message);
                        }
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>

              <p className="text-[10px] leading-snug text-emerald-900">
                Solo el titular ({lockedOwnerPhone}) o su cobrador asignado pueden abrir archivos .rcbak de esta cuenta. Archivos de otras cuentas o alterados son rechazados automáticamente.
              </p>

              {rcbakStatusMsg && (
                <div
                  className={`rounded-lg px-2.5 py-2 text-[11px] font-bold ${
                    rcbakStatusMsg.ok
                      ? 'bg-emerald-100 text-emerald-950'
                      : 'bg-red-100 text-red-900'
                  }`}
                >
                  {rcbakStatusMsg.text}
                </div>
              )}
            </div>

            {!isOwner ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="font-extrabold">
                    Nube y JSON completos reservados al Titular
                  </div>
                  <p className="mt-0.5 text-[11px]">
                    Por aislamiento de la cartera, solo el titular ({lockedOwnerPhone}) puede consultar, subir o restaurar copias en la nube o en JSON plano.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Cloud D1 Sync & Restore */}
                <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-extrabold text-sky-950">
                      <Cloud className="h-4 w-4 text-sky-600" />
                      Respaldo en la Nube
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-sky-800">
                      {syncStatus === 'syncing'
                        ? 'Sincronizando...'
                        : syncStatus === 'synced'
                        ? 'Al día'
                        : syncStatus === 'pending'
                        ? 'Pendiente'
                        : syncStatus === 'error'
                        ? 'Error red'
                        : 'Local'}
                    </span>
                  </div>

                  {lastSyncAt && (
                    <div className="text-[11px] text-sky-900">
                      Última sincronización: {formatDisplayDateTime(lastSyncAt)}
                    </div>
                  )}
                  {lastSyncError && (
                    <div className="text-[11px] font-semibold text-red-700">
                      {lastSyncError}
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-[11px]">
                    <span className="font-semibold text-sky-900">
                      Cartera vinculada al Titular:
                    </span>
                    <span className="flex items-center gap-1 font-extrabold text-sky-950">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      {lockedOwnerPhone || 'Sin celular'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={syncStatus === 'syncing'}
                      onClick={async () => {
                        if (!isValidColombianMobile(lockedOwnerPhone)) {
                          showToast('Tu sesión de titular no tiene un celular válido.');
                          return;
                        }
                        const ok = await syncNow(lockedOwnerPhone);
                        if (ok) showToast('Cartera sincronizada en la nube.');
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-lg bg-sky-700 font-extrabold text-white disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          syncStatus === 'syncing' ? 'animate-spin' : ''
                        }`}
                      />
                      Subir a la Nube
                    </button>
                    <button
                      type="button"
                      disabled={cloudLoading}
                      onClick={async () => {
                        if (!isValidColombianMobile(lockedOwnerPhone)) {
                          showToast('Tu sesión de titular no tiene un celular válido.');
                          return;
                        }
                        setCloudLoading(true);
                        setCloudError(null);
                        setConfirmRestoreStep(false);
                        const res = await fetchCloudBackup(lockedOwnerPhone);
                        setCloudLoading(false);
                        if (!res.ok) {
                          setCloudBackup(null);
                          setCloudError(
                            res.error || 'No se pudo consultar el respaldo.'
                          );
                        } else {
                          setCloudBackup(res);
                        }
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-lg border border-sky-700 bg-white font-extrabold text-sky-900 disabled:opacity-60"
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      {cloudLoading ? 'Consultando...' : 'Consultar respaldo'}
                    </button>
                  </div>

                  {cloudError && (
                    <div className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
                      {cloudError}
                    </div>
                  )}

                  {cloudBackup && (
                    <div className="space-y-2 rounded-lg border border-sky-200 bg-white p-2.5">
                      <div className="font-extrabold text-neutral-900">
                        Respaldo en la nube: {formatDisplayDateTime(cloudBackup.actualizadoEn)}
                      </div>
                      <div className="text-[11px] text-neutral-600">
                        Nube: <strong>{cloudBackup.clientes.length}</strong> clientes ·{' '}
                        <strong>{cloudBackup.movimientos.length}</strong> movimientos
                        <br />
                        Local actual: <strong>{db.clients.length}</strong> clientes ·{' '}
                        <strong>{db.loans.length}</strong> créditos ·{' '}
                        <strong>{db.payments.length}</strong> abonos
                      </div>
                      {cloudBackup.logs.length > 0 && (
                        <div className="max-h-24 space-y-1 overflow-y-auto rounded bg-neutral-50 p-2 text-[10px] text-neutral-600">
                          <div className="font-bold text-neutral-800">
                            Últimos registros:
                          </div>
                          {cloudBackup.logs.slice(0, 6).map((log, idx) => (
                            <div key={idx} className="truncate">
                              {typeof log === 'string'
                                ? log
                                : [
                                    log.fecha || log.createdAt,
                                    log.accion,
                                    log.detalle || log.mensaje,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </div>
                          ))}
                        </div>
                      )}

                      {!confirmRestoreStep ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreStep(true)}
                          className="h-9 w-full rounded-lg bg-[#2E7D32] font-extrabold text-white"
                        >
                          Restaurar respaldo desde la nube
                        </button>
                      ) : (
                        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5">
                          <div className="text-[11px] font-bold text-amber-950">
                            ¿Confirmas sobrescribir la cartera local con el respaldo del{' '}
                            {formatDisplayDateTime(cloudBackup.actualizadoEn)}?
                          </div>
                          <p className="text-[10px] text-amber-900">
                            Se guardará automáticamente una copia preventiva local antes
                            de aplicar este snapshot para evitar pérdidas.
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreStep(false)}
                              className="h-8 flex-1 rounded-lg border border-amber-300 bg-white font-bold text-amber-950"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const out = restoreCloudBackup(
                                  cloudBackup.clientes,
                                  cloudBackup.movimientos,
                                  { extra: cloudBackup }
                                );
                                if (out.ok) {
                                  setConfirmRestoreStep(false);
                                  onClose();
                                }
                              }}
                              className="h-8 flex-1 rounded-lg bg-[#C62828] font-extrabold text-white"
                            >
                              Sí, Restaurar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {preRestoreBackupMeta && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px]">
                      <div className="font-extrabold text-emerald-950">
                        Copia preventiva disponible (
                        {formatDisplayDateTime(preRestoreBackupMeta.savedAt)})
                      </div>
                      <div className="mt-0.5 text-emerald-900">
                        {preRestoreBackupMeta.clientsCount} clientes ·{' '}
                        {preRestoreBackupMeta.loansCount} créditos ·{' '}
                        {preRestoreBackupMeta.paymentsCount} abonos
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = rollbackPreRestoreBackup();
                          if (res.ok) onClose();
                          else showToast(res.message);
                        }}
                        className="mt-2 h-8 w-full rounded-lg border border-emerald-600 bg-white font-extrabold text-emerald-900"
                      >
                        Revertir a copia preventiva anterior
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      const json = exportBackupJson();
                      if (!json) return;
                      downloadTextFile(
                        `rutacobro_backup_${lockedOwnerPhone}_${new Date().toISOString().slice(0, 10)}.json`,
                        json,
                        'application/json'
                      );
                      showToast('Copia JSON descargada');
                    }}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#1565C0] font-extrabold text-white"
                  >
                    <Download className="h-4 w-4" /> Exportar JSON
                  </button>
                  <button
                    onClick={async () => {
                      const json = exportBackupJson();
                      if (!json) return;
                      await copyToClipboard(json);
                      showToast('JSON copiado al portapapeles');
                    }}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 font-extrabold text-neutral-800"
                  >
                    <Copy className="h-4 w-4" /> Copiar JSON
                  </button>
                </div>

                <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-neutral-900 font-extrabold text-white">
                  <Upload className="h-4 w-4" /> Seleccionar Archivo .JSON
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const res = restoreBackupJson(String(reader.result || ''));
                        if (res.ok) onClose();
                        else showToast(res.message);
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>

                <textarea
                  rows={4}
                  value={backupImportText}
                  onChange={(e) => setBackupImportText(e.target.value)}
                  placeholder="O pega aquí el JSON de respaldo para restaurar..."
                  className="w-full rounded-xl border border-neutral-300 p-2.5 text-[11px]"
                />
                <button
                  onClick={() => {
                    const res = restoreBackupJson(backupImportText);
                    if (res.ok) {
                      setBackupImportText('');
                      onClose();
                    } else {
                      showToast(res.message);
                    }
                  }}
                  className="h-10 w-full rounded-xl bg-[#2E7D32] font-extrabold text-white"
                >
                  Restaurar desde Texto JSON
                </button>
              </>
            )}
          </div>
        )}

        {/* SYSTEM */}
        {kind === 'system' && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-neutral-700">
                Nombre de la App
              </label>
              <input
                type="text"
                value={appNameInput}
                onChange={(e) => setAppNameInput(e.target.value)}
                placeholder="Ruta Cobro"
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                Nombre Impresora Térmica
              </label>
              <input
                type="text"
                value={sysPrinter}
                onChange={(e) => setSysPrinter(e.target.value)}
                placeholder="Ej: POS-58 Bluetooth"
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                WhatsApp Soporte / Ayuda
              </label>
              <input
                type="text"
                value={sysWhatsApp}
                onChange={(e) => setSysWhatsApp(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <ToggleRow
              label="Registrar ubicación GPS"
              checked={sysGps}
              onChange={setSysGps}
            />
            <button
              onClick={() => {
                updateSettings({
                  appName: appNameInput.trim() || 'Ruta Cobro',
                  printerName: sysPrinter,
                  helpWhatsAppNumber: sysWhatsApp,
                  trackGps: sysGps,
                });
                showToast('Configuración guardada');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
            >
              Guardar Configuración
            </button>
            {onOpenLegal && <LegalSettingsPanel onOpenLegal={onOpenLegal} />}
          </div>
        )}

        {/* PROFILE & APP NAME */}
        {kind === 'profile' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2">
              <span className="font-bold text-neutral-600">Perfil activo:</span>
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-extrabold text-[#C62828]">
                {isOwner ? 'TITULAR (DUEÑO)' : 'COBRADOR ASIGNADO'}
              </span>
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                Nombre de la Aplicación
              </label>
              <input
                type="text"
                readOnly={!isOwner}
                value={appNameInput}
                onChange={(e) => setAppNameInput(e.target.value)}
                placeholder="Ruta Cobro"
                className={`mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold ${
                  !isOwner ? 'bg-neutral-100 text-neutral-600' : ''
                }`}
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                Nombre Visible
              </label>
              <input
                type="text"
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">
                Cambiar PIN (4 a 5 dígitos, opcional)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={5}
                value={profNewPin}
                onChange={(e) => setProfNewPin(normalizePinInput(e.target.value))}
                placeholder="Deja vacío para conservar tu PIN actual"
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold tracking-widest"
              />
            </div>
            <button
              disabled={savingProfile}
              onClick={async () => {
                if (profNewPin.trim()) {
                  if (!isValidPin(profNewPin)) {
                    showToast('El nuevo PIN debe tener 4 o 5 dígitos numéricos.');
                    return;
                  }
                  if (activeAccount) {
                    setSavingProfile(true);
                    const res = await updateAccountPin(activeAccount.id, profNewPin);
                    setSavingProfile(false);
                    if (!res.ok) {
                      showToast(res.error || 'No se pudo actualizar el PIN.');
                      return;
                    }
                  }
                }
                if (isOwner) {
                  updateSettings({
                    appName: sanitizePlainText(appNameInput, 40) || 'Ruta Cobro',
                  });
                }
                if (activeAccount) {
                  updateAccount({
                    ...activeAccount,
                    fullName: sanitizePlainText(profName, 60) || activeAccount.fullName,
                  });
                }
                showToast('Perfil actualizado');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white disabled:opacity-60"
            >
              {savingProfile ? 'Guardando...' : 'Guardar Perfil'}
            </button>
          </div>
        )}

        {/* CREATE COLLECTOR / FRIEND ACCOUNT (OWNER ONLY) */}
        {kind === 'friend_account' && (
          <div className="space-y-2.5 text-xs">
            {!isOwner ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  Solo el titular de la cartera puede habilitar cobradores asignados.
                </div>
              </div>
            ) : (
              <>
                <p className="text-neutral-600">
                  Asigna un cobrador contratado dentro de tu cartera con PIN numérico de 4 o 5 dígitos:
                </p>
                <input
                  type="text"
                  value={friendName}
                  onChange={(e) => setFriendName(e.target.value)}
                  placeholder="Nombre completo"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={friendUser}
                    onChange={(e) => setFriendUser(e.target.value)}
                    placeholder="Usuario"
                    className="h-10 rounded-xl border border-neutral-300 px-3"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={5}
                    value={friendPin}
                    onChange={(e) => setFriendPin(normalizePinInput(e.target.value))}
                    placeholder="PIN (4-5 dígitos)"
                    className="h-10 rounded-xl border border-neutral-300 px-3 font-bold tracking-widest"
                  />
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={12}
                  value={friendPhone}
                  onChange={(e) => setFriendPhone(e.target.value)}
                  placeholder="Celular cobrador (10 dígitos, opcional)"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <input
                  type="text"
                  value={friendRoute}
                  onChange={(e) => setFriendRoute(e.target.value)}
                  placeholder="Código Ruta asignada (ej: RUTA-02)"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3 uppercase"
                />
                <button
                  disabled={creatingFriend}
                  onClick={async () => {
                    const cleanPhone = cleanColombianPhone(friendPhone);
                    if (friendPhone.trim() && !isValidColombianMobile(cleanPhone)) {
                      showToast('El celular del cobrador debe tener 10 dígitos válidos.');
                      return;
                    }
                    if (!isValidPin(friendPin)) {
                      showToast('El PIN debe ser numérico de 4 o 5 dígitos.');
                      return;
                    }
                    const cleanRoute =
                      sanitizePlainText(friendRoute, 24).toUpperCase() || 'RUTA-02';
                    setCreatingFriend(true);
                    const res = await createAccount(
                      {
                        username: sanitizePlainText(friendUser, 40).replace(/^@/, ''),
                        pin: friendPin,
                        collectorPhone: cleanPhone || undefined,
                        role: 'COBRADOR',
                        isActive: true,
                        fullName:
                          sanitizePlainText(friendName || friendUser, 60),
                        routeCode: cleanRoute,
                        assignedRoutes: [cleanRoute],
                        canRegisterPayments: true,
                        canChangePaymentDate: false,
                        canRegisterLoans: true,
                        canDeleteLoans: false,
                        canModifyClients: true,
                        canViewCash: false,
                        canCreateClients: true,
                        canDeleteClients: false,
                      },
                      false
                    );
                    setCreatingFriend(false);
                    if (res.ok) {
                      setFriendName('');
                      setFriendUser('');
                      setFriendPhone('');
                      setFriendPin('');
                      onClose();
                    } else if (res.error) {
                      showToast(res.error);
                    }
                  }}
                  className="h-11 w-full rounded-xl bg-[#2E7D32] font-extrabold text-white disabled:opacity-60"
                >
                  {creatingFriend ? 'Creando...' : 'Crear Cobrador Asignado'}
                </button>
              </>
            )}
          </div>
        )}

        <div className="mt-4 border-t border-neutral-100 pt-2 text-center text-[10px] font-semibold text-neutral-400">
          {STUDIO_AUTHORSHIP_SIGNATURE}
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 font-bold text-neutral-800">
    <span>{label}</span>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 accent-[#C62828]"
    />
  </label>
);

const LegalSettingsPanel: React.FC<{
  onOpenLegal: (tab?: LegalModalTab) => void;
}> = ({ onOpenLegal }) => (
  <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
    <div className="flex items-center justify-between text-[11px] font-extrabold text-neutral-800">
      <span>Legal, Privacidad y Datos</span>
      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-500 ring-1 ring-neutral-200">
        v{LEGAL_VERSION}
      </span>
    </div>
    <div className="grid grid-cols-3 gap-1.5">
      <button
        type="button"
        onClick={() => onOpenLegal('terms')}
        className="min-h-[38px] rounded-lg border border-neutral-200 bg-white px-2 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100"
      >
        Términos
      </button>
      <button
        type="button"
        onClick={() => onOpenLegal('privacy')}
        className="min-h-[38px] rounded-lg border border-neutral-200 bg-white px-2 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100"
      >
        Privacidad
      </button>
      <button
        type="button"
        onClick={() => onOpenLegal('notice')}
        className="min-h-[38px] rounded-lg border border-neutral-200 bg-white px-2 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100"
      >
        Aviso Legal
      </button>
    </div>
    <button
      type="button"
      onClick={() => onOpenLegal('data_removal')}
      className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-[11px] font-extrabold text-[#C62828] hover:bg-red-100"
    >
      <Trash2 className="h-3.5 w-3.5" />
      Borrar datos locales / Solicitar baja de respaldo
    </button>
  </div>
);
