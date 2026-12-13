import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  Copy,
  Download,
  Edit3,
  Plus,
  RefreshCw,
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
  getStoredPhone,
  isValidColombianMobile,
  setStoredPhone,
} from '../services/workerApi';

interface Props {
  kind: string | null;
  onClose: () => void;
}

export const SettingsModals: React.FC<Props> = ({ kind, onClose }) => {
  const {
    db,
    session,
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
    syncStatus,
    lastSyncAt,
    lastSyncError,
    syncNow,
    restoreCloudBackup,
    preRestoreBackupMeta,
    rollbackPreRestoreBackup,
    createAccount,
    updateAccount,
    showToast,
  } = usePortfolio();

  // Profile & App Name
  const activeAccount =
    db.accounts.find((a) => a.fullName === session.loggedInUser) ||
    db.accounts[0];
  const [profName, setProfName] = useState(activeAccount?.fullName || '');
  const [profPass, setProfPass] = useState(activeAccount?.password || '');
  const [appNameInput, setAppNameInput] = useState(
    settings.appName || 'Ruta Cobro'
  );

  // Friend Account
  const [friendName, setFriendName] = useState('');
  const [friendUser, setFriendUser] = useState('');
  const [friendPass, setFriendPass] = useState('');
  const [friendRoute, setFriendRoute] = useState('RUTA-02');

  // Llavero
  const [routeInput, setRouteInput] = useState(session.routeCode);
  const [pinInput, setPinInput] = useState(settings.pinCode);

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

  // Backup
  const [backupImportText, setBackupImportText] = useState('');
  const activeStoredPhone = getStoredPhone();
  const [cloudPhone, setCloudPhone] = useState(() => getStoredPhone());
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudBackup, setCloudBackup] = useState<CloudBackupResult | null>(null);
  const [confirmRestoreStep, setConfirmRestoreStep] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // System
  const [sysPrinter, setSysPrinter] = useState(settings.printerName);
  const [sysWhatsApp, setSysWhatsApp] = useState(settings.helpWhatsAppNumber);
  const [sysGps, setSysGps] = useState(settings.trackGps);

  useEffect(() => {
    if (kind === 'backup') {
      const stored = getStoredPhone();
      if (stored) setCloudPhone(stored);
      setConfirmRestoreStep(false);
      setCloudError(null);
    }
  }, [kind]);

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
            {kind === 'backup' && 'Copia de Seguridad (JSON)'}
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
            <button
              onClick={syncAllTemporaryPayments}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2E7D32] font-extrabold text-white"
            >
              <CheckCircle2 className="h-4 w-4" />
              Sincronizar Pagos Temporales ({tempPaymentsCount})
            </button>
          </div>
        )}

        {/* LLAVERO */}
        {kind === 'llavero' && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-neutral-700">Código Ruta</label>
              <input
                type="text"
                value={routeInput}
                onChange={(e) => setRouteInput(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold uppercase"
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">PIN Seguridad</label>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
              />
            </div>
            <button
              onClick={() => {
                setRouteCode(routeInput);
                updateSettings({ pinCode: pinInput });
                showToast('Llavero actualizado');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
            >
              Guardar Llavero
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

        {/* BACKUP JSON & CLOUD D1 */}
        {kind === 'backup' && (
          <div className="space-y-3 text-xs">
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

              <input
                type="tel"
                inputMode="numeric"
                value={cloudPhone}
                onChange={(e) => {
                  setCloudPhone(e.target.value);
                  setConfirmRestoreStep(false);
                }}
                placeholder="Celular 10 dígitos (Ej: 3001234567)"
                maxLength={15}
                className="h-9 w-full rounded-lg border border-sky-200 bg-white px-2.5 text-xs font-bold"
              />

              {activeStoredPhone &&
                isValidColombianMobile(cloudPhone) &&
                cleanColombianPhone(cloudPhone) !== activeStoredPhone && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-900">
                    Atención: estás consultando un número distinto al activo (
                    <strong>{activeStoredPhone}</strong>). Verifica antes de
                    subir o restaurar cartera.
                  </div>
                )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={async () => {
                    const tel = cleanColombianPhone(cloudPhone);
                    if (!isValidColombianMobile(tel)) {
                      showToast(
                        'Ingresa un celular colombiano válido de 10 dígitos (inicia en 3).'
                      );
                      return;
                    }
                    setStoredPhone(tel);
                    const ok = await syncNow(tel);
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
                    setCloudLoading(true);
                    setCloudError(null);
                    setConfirmRestoreStep(false);
                    const res = await fetchCloudBackup(cloudPhone);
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
                              cloudBackup.movimientos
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
                  downloadTextFile(
                    `rutacobro_backup_${new Date().toISOString().slice(0, 10)}.json`,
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
                  await copyToClipboard(exportBackupJson());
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
            <div className="pt-1 text-center text-[10px] font-semibold text-neutral-400">
              {STUDIO_AUTHORSHIP_SIGNATURE}
            </div>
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
          </div>
        )}

        {/* PROFILE & APP NAME */}
        {kind === 'profile' && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-neutral-700">
                Nombre de la Aplicación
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
                Nombre del Cobrador
              </label>
              <input
                type="text"
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <div>
              <label className="font-bold text-neutral-700">Clave</label>
              <input
                type="password"
                value={profPass}
                onChange={(e) => setProfPass(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <button
              onClick={() => {
                updateSettings({
                  appName: appNameInput.trim() || 'Ruta Cobro',
                });
                if (activeAccount) {
                  updateAccount({
                    ...activeAccount,
                    fullName: profName.trim() || activeAccount.fullName,
                    password: profPass.trim() || activeAccount.password,
                  });
                }
                showToast('Perfil y nombre de app actualizados');
                onClose();
              }}
              className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
            >
              Guardar Perfil
            </button>
          </div>
        )}

        {/* CREATE FRIEND ACCOUNT */}
        {kind === 'friend_account' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-neutral-600">
              Crea una cuenta rápida para un amigo o compañero de ruta:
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
                value={friendPass}
                onChange={(e) => setFriendPass(e.target.value)}
                placeholder="Clave"
                className="h-10 rounded-xl border border-neutral-300 px-3"
              />
            </div>
            <input
              type="text"
              value={friendRoute}
              onChange={(e) => setFriendRoute(e.target.value)}
              placeholder="Código Ruta"
              className="h-10 w-full rounded-xl border border-neutral-300 px-3 uppercase"
            />
            <button
              onClick={() => {
                const res = createAccount(
                  {
                    username: friendUser,
                    password: friendPass,
                    fullName: friendName || friendUser,
                    routeCode: friendRoute.trim().toUpperCase() || 'RUTA-02',
                    canRegisterPayments: true,
                    canChangePaymentDate: true,
                    canRegisterLoans: true,
                    canDeleteLoans: false,
                    canModifyClients: true,
                    canViewCash: true,
                    canCreateClients: true,
                    canDeleteClients: false,
                  },
                  false
                );
                if (res.ok) {
                  setFriendName('');
                  setFriendUser('');
                  setFriendPass('');
                  onClose();
                } else if (res.error) {
                  showToast(res.error);
                }
              }}
              className="h-11 w-full rounded-xl bg-[#2E7D32] font-extrabold text-white"
            >
              Crear Cuenta a Amig@
            </button>
          </div>
        )}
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
