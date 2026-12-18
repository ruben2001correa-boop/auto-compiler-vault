/**
 * Ruta Cobro — Módulo Legal: Términos, Privacidad, No Intermediación y Gestión de Datos
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 */
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  Lock,
  MessageCircle,
  Scale,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  FINANCIAL_NOTICE,
  LEGAL_DEFAULT_SUPPORT_WHATSAPP,
  LEGAL_UPDATED_AT,
  LEGAL_VERSION,
  LegalDocument,
  PRIVACY_POLICY,
  TERMS_AND_CONDITIONS,
  buildOwnerBackupRemovalRequestText,
} from '../legal/legalDocuments';
import {
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  getOrCreateDeviceId,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';
import { usePortfolio } from '../store/PortfolioContext';
import { copyToClipboard, openWhatsApp } from '../utils/formatters';

export type LegalModalTab =
  | 'terms'
  | 'privacy'
  | 'notice'
  | 'about'
  | 'data_removal';

interface Props {
  open: boolean;
  initialTab?: LegalModalTab;
  onClose: () => void;
  onLocalDataWiped?: () => void;
}

const DocumentView: React.FC<{ doc: LegalDocument }> = ({ doc }) => (
  <div className="space-y-3">
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5">
      <h3 className="text-sm font-extrabold text-neutral-900">{doc.title}</h3>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-bold text-neutral-500">
        <span className="rounded-full bg-white px-2 py-0.5 text-neutral-700 ring-1 ring-neutral-200">
          Versión {doc.version}
        </span>
        <span>Actualizado: {doc.updatedAt}</span>
      </div>
    </div>
    {doc.sections.map((section) => (
      <div key={section.id} className="space-y-1.5">
        <h4 className="text-xs font-extrabold text-neutral-900">
          {section.title}
        </h4>
        {section.paragraphs.map((p, idx) => (
          <p
            key={`${section.id}-p-${idx}`}
            className="text-xs leading-relaxed text-neutral-700"
          >
            {p}
          </p>
        ))}
      </div>
    ))}
  </div>
);

export const LegalPrivacyModal: React.FC<Props> = ({
  open,
  initialTab = 'terms',
  onClose,
  onLocalDataWiped,
}) => {
  const { session, isOwner, settings, wipeLocalPortfolioData, showToast } =
    usePortfolio();
  const [tab, setTab] = useState<LegalModalTab>(initialTab);

  // Local wipe confirmation state
  const [wipeScope, setWipeScope] = useState<'current_account' | 'all_device'>(
    session.loggedInUser ? 'current_account' : 'all_device'
  );
  const [wipeTargetPhone, setWipeTargetPhone] = useState<string>(
    session.ownerPhone || ''
  );
  const [confirmWipeChecked, setConfirmWipeChecked] = useState(false);
  const [wipeBusy, setWipeBusy] = useState(false);
  const [wipeFeedback, setWipeFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Owner cloud backup removal request state
  const [removalOwnerPhone, setRemovalOwnerPhone] = useState<string>(
    session.ownerPhone || ''
  );
  const [removalReason, setRemovalReason] = useState('');
  const [removalRequestedFeedback, setRemovalRequestedFeedback] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setWipeScope(session.loggedInUser ? 'current_account' : 'all_device');
      setWipeTargetPhone(session.ownerPhone || '');
      setRemovalOwnerPhone(session.ownerPhone || '');
      setConfirmWipeChecked(false);
      setWipeFeedback(null);
      setRemovalRequestedFeedback(null);
    }
  }, [open, initialTab, session.loggedInUser, session.ownerPhone]);

  if (!open) return null;

  const isCollectorSession = Boolean(session.loggedInUser && !isOwner);
  const cleanRemovalPhone = cleanColombianPhone(
    isOwner ? session.ownerPhone : removalOwnerPhone
  );

  const handleWipeLocal = async () => {
    if (wipeBusy || !confirmWipeChecked) return;
    setWipeBusy(true);
    setWipeFeedback(null);
    try {
      const res = await wipeLocalPortfolioData({
        scope: wipeScope,
        targetPhone:
          wipeScope === 'current_account'
            ? session.ownerPhone || wipeTargetPhone
            : undefined,
      });
      setWipeFeedback({ ok: res.ok, text: res.message });
      setConfirmWipeChecked(false);
      showToast(res.message);
      if (res.ok) {
        onLocalDataWiped?.();
      }
    } finally {
      setWipeBusy(false);
    }
  };

  const buildRemovalPayload = () =>
    buildOwnerBackupRemovalRequestText({
      ownerPhone: cleanRemovalPhone,
      deviceId: getOrCreateDeviceId(),
      reason: sanitizePlainText(removalReason, 180),
    });

  const handleSendRemovalWhatsApp = () => {
    if (!isValidColombianMobile(cleanRemovalPhone)) {
      showToast(
        'Ingresa un celular titular colombiano válido de 10 dígitos (inicia en 3).'
      );
      return;
    }
    const text = buildRemovalPayload();
    const supportNumber =
      settings.helpWhatsAppNumber || LEGAL_DEFAULT_SUPPORT_WHATSAPP;
    openWhatsApp(supportNumber, text);
    setRemovalRequestedFeedback(
      `Solicitud de baja generada para el titular ${cleanRemovalPhone}. Completa el envío en WhatsApp o copia el texto abajo.`
    );
  };

  const handleCopyRemovalText = async () => {
    if (!isValidColombianMobile(cleanRemovalPhone)) {
      showToast(
        'Ingresa un celular titular colombiano válido de 10 dígitos (inicia en 3).'
      );
      return;
    }
    await copyToClipboard(buildRemovalPayload());
    setRemovalRequestedFeedback(
      `Solicitud copiada al portapapeles para el titular ${cleanRemovalPhone}.`
    );
    showToast('Solicitud de baja copiada');
  };

  return (
    <div
      id="rc-modal-legal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3"
    >
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-[#141821] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-extrabold">
                Módulo Legal · Privacidad y Datos
              </h2>
              <p className="text-[10px] text-slate-300">
                Marea Mutante Studio · v{LEGAL_VERSION} ({LEGAL_UPDATED_AT})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar información legal"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-5 gap-1 border-b border-neutral-200 bg-neutral-50 p-1.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 ${
              tab === 'terms'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="truncate">Términos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 ${
              tab === 'privacy'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            <span className="truncate">Privacidad</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('notice')}
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 ${
              tab === 'notice'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span className="truncate">Aviso</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('about')}
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 ${
              tab === 'about'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span className="truncate">Autoría</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('data_removal')}
            className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 ${
              tab === 'data_removal'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="truncate">Datos</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed text-neutral-700">
          {tab === 'terms' && <DocumentView doc={TERMS_AND_CONDITIONS} />}
          {tab === 'privacy' && <DocumentView doc={PRIVACY_POLICY} />}
          {tab === 'notice' && <DocumentView doc={FINANCIAL_NOTICE} />}

          {tab === 'about' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#C62828]">
                  Huella Oficial y Cumplimiento
                </div>
                <p className="mt-1 text-sm font-extrabold text-neutral-900">
                  {STUDIO_AUTHORSHIP_SIGNATURE}
                </p>
                <div className="mt-2 space-y-1 text-[11px] text-neutral-600">
                  <div>
                    <strong>Estudio / Prestador:</strong> Marea Mutante Studio
                  </div>
                  <div>
                    <strong>Dirección:</strong> Rubén Correa
                  </div>
                  <div>
                    <strong>Versión legal vigente:</strong> {LEGAL_VERSION} (
                    {LEGAL_UPDATED_AT})
                  </div>
                  <div>
                    <strong>Infraestructura:</strong> Almacenamiento local +
                    Cloudflare Workers / KV + Pagos Wompi
                  </div>
                </div>
              </div>

              {session.loggedInUser && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950">
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    Registro de aceptación en sesión
                  </div>
                  <div className="mt-1 space-y-0.5">
                    <div>
                      Versión aceptada:{' '}
                      <strong>
                        {session.acceptedLegalVersion || LEGAL_VERSION}
                      </strong>
                    </div>
                    <div>
                      Fecha/hora:{' '}
                      <strong>
                        {session.acceptedLegalAt
                          ? new Date(session.acceptedLegalAt).toLocaleString(
                              'es-CO'
                            )
                          : 'Registrada al acceder'}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-neutral-200 p-3 text-[11px]">
                <h4 className="font-extrabold text-neutral-900">
                  Garantías de Seguridad
                </h4>
                <ul className="list-disc space-y-1 pl-4 text-neutral-600">
                  <li>
                    PINs protegidos con hash criptográfico con sal (PBKDF2) y
                    carteras aisladas por teléfono titular.
                  </li>
                  <li>
                    Copias diarias automáticas (.rcbak) cifradas con AES-256-GCM
                    vinculadas al titular autorizado.
                  </li>
                  <li>
                    Sin llaves privadas de Wompi en la aplicación cliente; toda
                    verificación ocurre en el servidor.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'data_removal' && (
            <div className="space-y-4">
              {/* Section 1: Borrar datos locales */}
              <div className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-red-950">
                  <Trash2 className="h-4 w-4 text-[#C62828]" />
                  Borrar datos locales del dispositivo
                </div>
                <p className="text-[11px] leading-snug text-red-900">
                  Elimina de este teléfono la base local, configuraciones, caché
                  de sesión y copias automáticas <code>.rcbak</code>.{' '}
                  <strong>No elimina</strong> el respaldo remoto en Cloudflare
                  Workers/KV (para eso usa la solicitud de baja más abajo).
                </p>

                <div className="grid grid-cols-1 gap-1.5">
                  {(session.loggedInUser ||
                    isValidColombianMobile(wipeTargetPhone)) && (
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-[11px] font-bold text-neutral-800">
                      <input
                        type="radio"
                        name="wipe_scope"
                        checked={wipeScope === 'current_account'}
                        onChange={() => setWipeScope('current_account')}
                        className="accent-[#C62828]"
                      />
                      <span>
                        Solo cuenta{' '}
                        {session.ownerPhone ||
                          cleanColombianPhone(wipeTargetPhone) ||
                          'seleccionada'}
                      </span>
                    </label>
                  )}
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-[11px] font-bold text-neutral-800">
                    <input
                      type="radio"
                      name="wipe_scope"
                      checked={wipeScope === 'all_device'}
                      onChange={() => setWipeScope('all_device')}
                      className="accent-[#C62828]"
                    />
                    <span>Todos los datos locales de Ruta Cobro en este equipo</span>
                  </label>
                </div>

                {!session.loggedInUser && wipeScope === 'current_account' && (
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={wipeTargetPhone}
                    onChange={(e) => setWipeTargetPhone(e.target.value)}
                    placeholder="Celular titular a borrar (10 dígitos)"
                    className="h-10 w-full rounded-xl border border-red-200 bg-white px-3 text-xs font-bold"
                  />
                )}

                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-[11px] text-neutral-800">
                  <input
                    type="checkbox"
                    checked={confirmWipeChecked}
                    onChange={(e) => setConfirmWipeChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#C62828]"
                  />
                  <span>
                    Confirmo que deseo borrar los datos locales seleccionados y
                    entiendo que esta acción cierra la sesión actual en este
                    equipo.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!confirmWipeChecked || wipeBusy}
                  onClick={handleWipeLocal}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#C62828] px-3 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {wipeBusy ? 'Borrando...' : 'Borrar Datos Locales'}
                </button>

                {wipeFeedback && (
                  <div
                    className={`rounded-lg px-2.5 py-2 text-[11px] font-bold ${
                      wipeFeedback.ok
                        ? 'bg-emerald-100 text-emerald-950'
                        : 'bg-red-100 text-red-900'
                    }`}
                  >
                    {wipeFeedback.text}
                  </div>
                )}
              </div>

              {/* Section 2: Solicitar baja de respaldo del titular */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Solicitar baja de respaldo del titular (Nube)
                </div>

                {isCollectorSession ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                    Estás en sesión de <strong>Cobrador Asignado</strong>. Por
                    seguridad y aislamiento, solo el <strong>Titular</strong> de
                    la cartera ({session.ownerPhone}) puede solicitar la baja
                    definitiva del respaldo en Cloudflare Workers/KV.
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] leading-snug text-slate-600">
                      Genera una solicitud formal para eliminar tu respaldo de
                      cartera alojado en Cloudflare Workers/KV asociado al
                      celular del Titular.
                    </p>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700">
                        Celular del Titular (10 dígitos)
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        readOnly={Boolean(session.loggedInUser && isOwner)}
                        value={isOwner ? session.ownerPhone : removalOwnerPhone}
                        onChange={(e) => setRemovalOwnerPhone(e.target.value)}
                        placeholder="Ej: 3001234567"
                        className={`mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold ${
                          isOwner ? 'bg-slate-100 text-slate-700' : 'bg-white'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700">
                        Motivo (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={removalReason}
                        onChange={(e) => setRemovalReason(e.target.value)}
                        placeholder="Ej: Cierre de ruta / cambio de cuenta"
                        className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={handleSendRemovalWhatsApp}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#2E7D32] px-3 text-[11px] font-extrabold text-white"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Enviar por WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyRemovalText}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-extrabold text-slate-800"
                      >
                        <Copy className="h-4 w-4" />
                        Copiar solicitud
                      </button>
                    </div>

                    {removalRequestedFeedback && (
                      <div className="rounded-lg bg-emerald-100 px-2.5 py-2 text-[11px] font-bold text-emerald-950">
                        {removalRequestedFeedback}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-neutral-200 bg-neutral-50 px-4 py-3 text-center">
          <div className="text-[10px] font-bold text-neutral-500">
            {STUDIO_AUTHORSHIP_SIGNATURE}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mt-2 h-10 w-full rounded-xl bg-neutral-900 text-xs font-extrabold text-white"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
