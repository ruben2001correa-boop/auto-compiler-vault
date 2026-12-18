import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Camera,
  ClipboardPaste,
  Copy,
  Gift,
  LocateFixed,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { ClientWithLoans, LoanEntity } from '../types/models';
import {
  addDaysToToday,
  buildWhatsAppUrl,
  copyToClipboard,
  fileToDataUrl,
  formatMoney,
  openGoogleMaps,
  openWaze,
  parseCopAmount,
  readClipboardText,
  todayString,
} from '../utils/formatters';
import {
  evaluateClientBehavior,
  formatTemplateBody,
  getContextualTemplates,
} from '../utils/seasonality';

export type ClientModalKind =
  | 'whatsapp'
  | 'call'
  | 'schedule'
  | 'transfer'
  | 'photos'
  | 'references'
  | 'map'
  | 'geolocate'
  | 'notes'
  | 'new_note'
  | 'new_loan'
  | 'additional'
  | null;

interface Props {
  kind: ClientModalKind;
  clientItem: ClientWithLoans | null;
  selectedLoan: LoanEntity | null;
  onClose: () => void;
}

const SCHEDULE_PRESETS = [
  { label: 'Hoy', days: 0 },
  { label: 'Mañana', days: 1 },
  { label: '2 Días', days: 2 },
  { label: '7 Días', days: 7 },
  { label: '8 Días', days: 8 },
  { label: '10 Días', days: 10 },
  { label: '14 Días', days: 14 },
  { label: '15 Días', days: 15 },
  { label: '20 Días', days: 20 },
  { label: '30 Días', days: 30 },
  { label: '31 Días', days: 31 },
  { label: '60 Días', days: 60 },
];

export const ClientActionModals: React.FC<Props> = ({
  kind,
  clientItem,
  selectedLoan,
  onClose,
}) => {
  const {
    db,
    isOwner,
    hasPermission,
    activeSeason,
    isClientGreetedThisSeason,
    markSeasonalGreetingSent,
    clearSeasonalGreetingSent,
    scheduleClient,
    transferClient,
    updateClientLocation,
    addClientPhoto,
    deleteClientPhoto,
    addClientReference,
    deleteClientReference,
    addNote,
    deleteNote,
    addNewLoanForClient,
    addAdditionalToLoan,
    showToast,
  } = usePortfolio();

  const client = clientItem?.client;
  const templates = db.messageTemplates;
  const canModifyClients = isOwner || hasPermission('canModifyClients');

  const clientPaymentCount = useMemo(
    () =>
      db.payments.filter(
        (p) => !p.isTemporary && p.clientId === (client?.id ?? -1)
      ).length,
    [db.payments, client?.id]
  );

  const clientBehavior = useMemo(
    () =>
      clientItem
        ? evaluateClientBehavior(clientItem, clientPaymentCount)
        : null,
    [clientItem, clientPaymentCount]
  );

  const alreadyGreeted = client ? isClientGreetedThisSeason(client.id) : false;

  const contextualTemplates = useMemo(
    () =>
      clientBehavior
        ? getContextualTemplates(activeSeason, clientBehavior)
        : { seasonalTemplates: [], standardTemplates: [], recommendedId: 'std-day' },
    [activeSeason, clientBehavior]
  );

  // WhatsApp
  const [waMessage, setWaMessage] = useState('');
  const [selectedTplIsSeasonal, setSelectedTplIsSeasonal] = useState(false);
  const [markGreetingOnSend, setMarkGreetingOnSend] = useState(false);

  // Schedule
  const [schedDate, setSchedDate] = useState(todayString());
  const [schedNote, setSchedNote] = useState('');
  const [syncToPhoneCalendar, setSyncToPhoneCalendar] = useState(true);
  const canAndroidCalendar =
    typeof window !== 'undefined' &&
    Boolean(window.AndroidDeviceBridge?.addCalendarReminder);

  useEffect(() => {
    if (kind === 'whatsapp' && client && clientItem) {
      const { seasonalTemplates, standardTemplates, recommendedId } =
        contextualTemplates;
      const shouldUseSeasonal =
        activeSeason.isSeasonal && !alreadyGreeted && seasonalTemplates.length > 0;
      const picked = shouldUseSeasonal
        ? seasonalTemplates.find((t) => t.id === recommendedId) ||
          seasonalTemplates[0]
        : standardTemplates.find((t) => t.id === recommendedId) ||
          standardTemplates[0];

      if (picked) {
        setWaMessage(formatTemplateBody(picked.body, clientItem));
        setSelectedTplIsSeasonal(picked.isSeasonal);
        setMarkGreetingOnSend(picked.isSeasonal);
      } else {
        const first =
          templates[0]?.body || 'Hola.. {nombre}, saldo {saldo}, cuota {cuota}';
        setWaMessage(formatTemplateBody(first, clientItem));
        setSelectedTplIsSeasonal(false);
        setMarkGreetingOnSend(false);
      }
    } else if (kind === 'schedule' && client) {
      setSchedDate(client.scheduledDate || todayString());
      setSchedNote(client.scheduledNote || '');
    }
  }, [
    kind,
    client,
    clientItem,
    templates,
    contextualTemplates,
    activeSeason.isSeasonal,
    alreadyGreeted,
  ]);

  // Transfer
  const [newRouteCode, setNewRouteCode] = useState('');

  // Photos
  const [photoDesc, setPhotoDesc] = useState('');

  // References
  const [refName, setRefName] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [refAddress, setRefAddress] = useState('');

  // Notes
  const [noteInput, setNoteInput] = useState('');

  // New loan (COP)
  const [loanCapital, setLoanCapital] = useState('200000');
  const [loanRate, setLoanRate] = useState('20');
  const [loanInst, setLoanInst] = useState('20');
  const [loanModality, setLoanModality] = useState('DIARIO');
  const [loanNote, setLoanNote] = useState('');

  // Additional (COP)
  const [addCap, setAddCap] = useState('100000');
  const [addRate, setAddRate] = useState('20');
  const [addNoteText, setAddNoteText] = useState('');

  // Geo
  const [geoLoading, setGeoLoading] = useState(false);

  const photos = useMemo(
    () => db.clientPhotos.filter((p) => p.clientId === (client?.id ?? -1)),
    [db.clientPhotos, client?.id]
  );
  const refs = useMemo(
    () => db.clientReferences.filter((r) => r.clientId === (client?.id ?? -1)),
    [db.clientReferences, client?.id]
  );
  const notes = useMemo(
    () => db.clientNotes.filter((n) => n.clientId === (client?.id ?? -1)),
    [db.clientNotes, client?.id]
  );

  if (!kind || !client || !clientItem) return null;

  const applyTemplate = (body: string, isSeasonalTpl = false) => {
    setWaMessage(formatTemplateBody(body, clientItem));
    setSelectedTplIsSeasonal(isSeasonalTpl);
    if (isSeasonalTpl && !alreadyGreeted) {
      setMarkGreetingOnSend(true);
    } else if (!isSeasonalTpl) {
      setMarkGreetingOnSend(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-neutral-100 pb-2">
          <h3 className="text-sm font-extrabold text-neutral-900">
            {kind === 'whatsapp' && 'Enviar WhatsApp'}
            {kind === 'call' && 'Llamar Cliente'}
            {kind === 'schedule' && 'Agendar Cobro'}
            {kind === 'transfer' && 'Trasladar Cliente'}
            {kind === 'photos' && 'Fotos del Cliente'}
            {kind === 'references' && 'Referencias del Cliente'}
            {kind === 'map' && 'Ver en Mapa'}
            {kind === 'geolocate' && 'Geolocalizar Cliente'}
            {kind === 'notes' && 'Notas del Cliente'}
            {kind === 'new_note' && 'Agregar Nota'}
            {kind === 'new_loan' && 'Nuevo Préstamo'}
            {kind === 'additional' &&
              `+ Adicional (${selectedLoan?.code || ''})`}
          </h3>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* WHATSAPP */}
        {kind === 'whatsapp' && (
          <div className="space-y-2.5">
            {/* Client Behavior & Seasonal Greeting Status */}
            {clientBehavior && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-[11px]">
                <div className="flex items-center gap-1.5 font-extrabold text-neutral-900">
                  {clientBehavior.tier === 'EXCELENTE' && (
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  )}
                  <span>{clientBehavior.badgeLabel}</span>
                </div>

                {activeSeason.isSeasonal && (
                  <div className="flex items-center gap-1.5">
                    {alreadyGreeted ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                          <CheckCircle2 className="h-3 w-3" />
                          Saludo {activeSeason.label} ya enviado
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearSeasonalGreetingSent(client.id);
                            showToast('Marca de saludo quitada');
                          }}
                          className="rounded-md border border-neutral-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-neutral-700"
                          title="Volver a habilitar sugerencia de saludo"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      </>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${activeSeason.theme.bannerBgClass} ${activeSeason.theme.bannerTextClass} border ${activeSeason.theme.bannerBorderClass}`}
                      >
                        {activeSeason.id === 'NAVIDAD' ? (
                          <Gift className="h-3 w-3" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Sugerencia {activeSeason.label}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Seasonal templates (only when active season) */}
            {activeSeason.isSeasonal &&
              contextualTemplates.seasonalTemplates.length > 0 && (
                <div>
                  <div className="mb-1 text-[11px] font-extrabold text-neutral-700">
                    Mensajes de {activeSeason.label}:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {contextualTemplates.seasonalTemplates.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => applyTemplate(t.body, true)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold ${activeSeason.theme.bannerBgClass} ${activeSeason.theme.bannerBorderClass} ${activeSeason.theme.bannerTextClass}`}
                      >
                        {t.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            <div>
              <div className="mb-1 text-[11px] font-bold text-neutral-600">
                Mensajes prácticos:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {contextualTemplates.standardTemplates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTemplate(t.body, false)}
                    className="rounded-lg border border-green-200 bg-green-50 px-2.5 py-1.5 text-[11px] font-bold text-[#2E7D32] hover:bg-green-100"
                  >
                    {t.title}
                  </button>
                ))}
                {templates
                  .filter(
                    (t) =>
                      ![
                        'Hola.. Buenas Días..',
                        'Hola.. Buenas Tardes..',
                        'Hola.. Buenas Noches..',
                      ].includes(t.title)
                  )
                  .map((t) => (
                    <button
                      key={`tpl-${t.id}`}
                      type="button"
                      onClick={() => applyTemplate(t.body, false)}
                      className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11px] font-bold text-neutral-700 hover:bg-neutral-100"
                    >
                      {t.title}
                    </button>
                  ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-neutral-600">
                Revisa o edita el mensaje antes de enviar:
              </label>
              <textarea
                rows={4}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 p-2.5 text-xs leading-relaxed text-neutral-900 outline-none focus:border-[#2E7D32]"
              />
            </div>

            {activeSeason.isSeasonal && !alreadyGreeted && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-[11px] font-bold text-neutral-800">
                <input
                  type="checkbox"
                  checked={markGreetingOnSend}
                  onChange={(e) => setMarkGreetingOnSend(e.target.checked)}
                  className="h-4 w-4 accent-[#2E7D32]"
                />
                <span>
                  Marcar saludo de {activeSeason.label} como enviado (evita
                  repetirlo)
                </span>
              </label>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(waMessage);
                  if (
                    activeSeason.isSeasonal &&
                    !alreadyGreeted &&
                    (markGreetingOnSend || selectedTplIsSeasonal)
                  ) {
                    markSeasonalGreetingSent(client.id, 'Copiado');
                  }
                  showToast('Mensaje copiado al portapapeles');
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-extrabold text-neutral-800"
                title="Copiar texto del mensaje"
              >
                <Copy className="h-4 w-4" />
                Copiar
              </button>
              <a
                href={buildWhatsAppUrl(client.phone, waMessage)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (
                    activeSeason.isSeasonal &&
                    !alreadyGreeted &&
                    markGreetingOnSend
                  ) {
                    markSeasonalGreetingSent(client.id, 'WhatsApp');
                  }
                  onClose();
                }}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2E7D32] px-3 text-xs font-extrabold text-white"
              >
                <MessageCircle className="h-4 w-4" />
                Abrir WhatsApp ({client.phone})
              </a>
            </div>
          </div>
        )}

        {/* LLAMAR */}
        {kind === 'call' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-neutral-50 p-3 text-center">
              <div className="text-xs text-neutral-500">{client.name}</div>
              <div className="mt-1 text-xl font-black text-neutral-900">
                {client.phone}
              </div>
            </div>
            <a
              href={`tel:${client.phone}`}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1565C0] text-xs font-extrabold text-white"
            >
              <Phone className="h-4 w-4" /> Abrir Marcador Telefónico
            </a>
            <button
              onClick={async () => {
                await copyToClipboard(client.phone);
                showToast('Numero De Telefono Copiado');
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white text-xs font-extrabold text-neutral-800"
            >
              <Copy className="h-4 w-4" /> Copiar Número
            </button>
          </div>
        )}

        {/* AGENDAR */}
        {kind === 'schedule' && (
          <div className="space-y-3">
            {!canModifyClients ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                No tienes permiso para modificar o agendar este cliente.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-1.5">
                  {SCHEDULE_PRESETS.map((p) => {
                    const target = addDaysToToday(p.days);
                    return (
                      <button
                        key={p.label}
                        onClick={() => setSchedDate(target)}
                        className={`rounded-lg py-1.5 text-[11px] font-bold ${
                          schedDate === target
                            ? 'bg-[#C62828] text-white'
                            : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label className="text-xs font-bold text-neutral-700">
                    Fecha de Cobro
                  </label>
                  <input
                    type="date"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-neutral-700">
                    Nota de Agenda
                  </label>
                  <input
                    type="text"
                    value={schedNote}
                    onChange={(e) => setSchedNote(e.target.value)}
                    placeholder="Ej: Pasar en la tarde"
                    className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-xs"
                  />
                </div>
                {canAndroidCalendar && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] font-bold text-neutral-700">
                    <input
                      type="checkbox"
                      checked={syncToPhoneCalendar}
                      onChange={(e) => setSyncToPhoneCalendar(e.target.checked)}
                      className="h-4 w-4 accent-[#C62828]"
                    />
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-[#C62828]" />
                    <span>Guardar recordatorio en el calendario del celular</span>
                  </label>
                )}
                <div className="flex gap-2">
                  {client.scheduledDate && (
                    <button
                      type="button"
                      onClick={() => {
                        scheduleClient(client.id, '', '');
                        onClose();
                      }}
                      className="h-11 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-bold text-neutral-700"
                    >
                      Quitar Agenda
                    </button>
                  )}
                  <button
                    onClick={() => {
                      scheduleClient(client.id, schedDate, schedNote);
                      if (canAndroidCalendar && syncToPhoneCalendar && schedDate) {
                        window.__onAndroidCalendarSaved = (saved) => {
                          if (saved) {
                            showToast('Agenda y recordatorio guardados en el calendario');
                          } else {
                            showToast('Agenda guardada en Ruta Cobro (sin permiso de calendario)');
                          }
                          delete window.__onAndroidCalendarSaved;
                        };
                        window.AndroidDeviceBridge?.addCalendarReminder?.(
                          schedDate,
                          `Cobro: ${client.name}`,
                          schedNote.trim() || `Cobro programado en Ruta Cobro (${client.phone})`
                        );
                      }
                      onClose();
                    }}
                    className="h-11 flex-1 rounded-xl bg-[#C62828] text-xs font-extrabold text-white"
                  >
                    Guardar Agenda
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* TRASLADAR (OWNER ONLY) */}
        {kind === 'transfer' && (
          <div className="space-y-3">
            {!isOwner ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                Solo el titular de la cartera puede trasladar clientes a otra ruta.
              </div>
            ) : (
              <>
                <div className="text-xs text-neutral-600">
                  Ruta actual: <strong>{client.routeCode}</strong>
                </div>
                <div>
                  <label className="text-xs font-bold text-neutral-700">
                    Codigo Ruta
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={newRouteCode}
                      onChange={(e) => setNewRouteCode(e.target.value)}
                      placeholder="Ej: RUTA-02"
                      className="h-10 flex-1 rounded-xl border border-neutral-300 px-3 text-xs font-bold uppercase"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const clip = await readClipboardText();
                        if (clip) setNewRouteCode(clip.trim().toUpperCase());
                        else showToast('Portapapeles vacío');
                      }}
                      className="flex h-10 items-center gap-1 rounded-xl bg-neutral-100 px-3 text-xs font-bold text-neutral-800"
                    >
                      <ClipboardPaste className="h-4 w-4" /> Pegar
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => {
                    if (!newRouteCode.trim()) return;
                    transferClient(client.id, newRouteCode);
                    onClose();
                  }}
                  className="h-11 w-full rounded-xl bg-[#C62828] text-xs font-extrabold text-white"
                >
                  Confirmar Traslado
                </button>
              </>
            )}
          </div>
        )}

        {/* FOTOS */}
        {kind === 'photos' && (
          <div className="space-y-3">
            {canModifyClients ? (
              <>
                <input
                  type="text"
                  value={photoDesc}
                  onChange={(e) => setPhotoDesc(e.target.value)}
                  placeholder="Descripción (Fachada, Documento, Negocio...)"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3 text-xs"
                />
                <label className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C62828] text-xs font-extrabold text-white">
                  <Camera className="h-4 w-4" /> Adicionar Mas Fotos
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const uri = await fileToDataUrl(file);
                      addClientPhoto(
                        client.id,
                        uri,
                        photoDesc || file.name
                      );
                      setPhotoDesc('');
                    }}
                  />
                </label>
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-950">
                Modo solo lectura: no tienes permiso para agregar o eliminar fotos.
              </div>
            )}
            <div className="space-y-2">
              {photos.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <img
                      src={p.uri}
                      alt={p.description}
                      className="h-12 w-12 rounded-lg object-cover"
                    />
                    <span className="font-bold">
                      {p.description || 'Foto cliente'}
                    </span>
                  </div>
                  {canModifyClients && (
                    <button
                      onClick={() => deleteClientPhoto(p.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {photos.length === 0 && (
                <p className="py-3 text-center text-xs text-neutral-500">
                  Sin fotos guardadas aún.
                </p>
              )}
            </div>
          </div>
        )}

        {/* REFERENCIAS */}
        {kind === 'references' && (
          <div className="space-y-3">
            {canModifyClients ? (
              <div className="space-y-2 rounded-xl bg-neutral-50 p-2.5">
                <input
                  type="text"
                  value={refName}
                  onChange={(e) => setRefName(e.target.value)}
                  placeholder="Nombre referencia"
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs"
                />
                <input
                  type="tel"
                  value={refPhone}
                  onChange={(e) => setRefPhone(e.target.value)}
                  placeholder="Celular"
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={refAddress}
                  onChange={(e) => setRefAddress(e.target.value)}
                  placeholder="Dirección"
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs"
                />
                <button
                  onClick={() => {
                    if (!refName.trim() || !refPhone.trim()) return;
                    addClientReference(client.id, refName, refPhone, refAddress);
                    setRefName('');
                    setRefPhone('');
                    setRefAddress('');
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-[#1565C0] text-xs font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" /> Adicionar Referencias
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-950">
                Modo solo lectura: no tienes permiso para editar referencias.
              </div>
            )}

            <div className="space-y-2">
              {refs.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-neutral-900">{r.name}</div>
                    <a
                      href={`tel:${r.phone}`}
                      className="font-bold text-[#1565C0] hover:underline"
                    >
                      {r.phone}
                    </a>
                    {r.address && (
                      <div className="text-[11px] text-neutral-500">
                        {r.address}
                      </div>
                    )}
                  </div>
                  {canModifyClients && (
                    <button
                      onClick={() => deleteClientReference(r.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MAPA */}
        {kind === 'map' && (
          <div className="space-y-2.5 text-xs">
            <div className="rounded-xl bg-neutral-50 p-3">
              <div className="font-bold text-neutral-800">{client.address}</div>
              <div className="mt-1 text-neutral-500">
                Coordenadas:{' '}
                {client.latitude !== null
                  ? `${client.latitude.toFixed(5)}, ${client.longitude?.toFixed(5)}`
                  : 'No registradas (se usará dirección)'}
              </div>
            </div>
            <button
              onClick={() =>
                openGoogleMaps(client.latitude, client.longitude, client.address)
              }
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1565C0] font-extrabold text-white"
            >
              <MapPin className="h-4 w-4" /> Abrir en Google Maps
            </button>
            <button
              onClick={() =>
                openWaze(client.latitude, client.longitude, client.address)
              }
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 font-extrabold text-white"
            >
              <Navigation className="h-4 w-4" /> Abrir en Waze
            </button>
          </div>
        )}

        {/* GEOLOCALIZAR */}
        {kind === 'geolocate' && (
          <div className="space-y-3 text-xs">
            {!canModifyClients ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para actualizar la ubicación de clientes.
              </div>
            ) : (
              <>
                <p className="text-neutral-600">
                  Obtén las coordenadas GPS actuales del dispositivo y guárdalas en
                  la ficha del cliente.
                </p>
                <button
                  disabled={geoLoading}
                  onClick={() => {
                    if (!navigator.geolocation) {
                      showToast('Geolocalización no soportada en este dispositivo');
                      return;
                    }
                    setGeoLoading(true);
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        setGeoLoading(false);
                        updateClientLocation(
                          client.id,
                          pos.coords.latitude,
                          pos.coords.longitude
                        );
                        onClose();
                      },
                      () => {
                        setGeoLoading(false);
                        showToast('Activa el GPS para obtener ubicación');
                      },
                      { enableHighAccuracy: true, timeout: 8000 }
                    );
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2E7D32] font-extrabold text-white disabled:opacity-60"
                >
                  <LocateFixed className="h-4 w-4" />
                  {geoLoading ? 'Obteniendo GPS...' : 'Guardar Ubicación Actual'}
                </button>
              </>
            )}
          </div>
        )}

        {/* NOTES / NEW NOTE */}
        {(kind === 'notes' || kind === 'new_note') && (
          <div className="space-y-3">
            {canModifyClients ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Escribe una nota..."
                  className="h-10 flex-1 rounded-xl border border-neutral-300 px-3 text-xs"
                />
                <button
                  onClick={() => {
                    if (!noteInput.trim()) return;
                    addNote(client.id, noteInput);
                    setNoteInput('');
                  }}
                  className="rounded-xl bg-[#C62828] px-3 text-xs font-extrabold text-white"
                >
                  Guardar
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-950">
                Modo solo lectura: no tienes permiso para crear o borrar notas.
              </div>
            )}
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between rounded-xl bg-neutral-50 p-2.5 text-xs"
                >
                  <div>
                    <div className="text-[10px] font-bold text-neutral-400">
                      {n.date}
                    </div>
                    <div>{n.content}</div>
                  </div>
                  {canModifyClients && (
                    <button
                      onClick={() => deleteNote(n.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* NUEVO PRÉSTAMO */}
        {kind === 'new_loan' && (
          <div className="space-y-2.5 text-xs">
            {!(isOwner || hasPermission('canRegisterLoans')) ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para registrar nuevos créditos.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-neutral-700">
                      Capital (COP) · {formatMoney(parseCopAmount(loanCapital))}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={loanCapital}
                      onChange={(e) => setLoanCapital(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-neutral-700">Interés (%)</label>
                    <input
                      type="number"
                      value={loanRate}
                      onChange={(e) => setLoanRate(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-neutral-700">Cuotas</label>
                    <input
                      type="number"
                      value={loanInst}
                      onChange={(e) => setLoanInst(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-neutral-700">Modalidad</label>
                    <select
                      value={loanModality}
                      onChange={(e) => setLoanModality(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2 font-bold"
                    >
                      <option value="DIARIO">DIARIO</option>
                      <option value="SEMANAL">SEMANAL</option>
                      <option value="QUINCENAL">QUINCENAL</option>
                      <option value="MENSUAL">MENSUAL</option>
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={loanNote}
                  onChange={(e) => setLoanNote(e.target.value)}
                  placeholder="Nota del préstamo"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <button
                  onClick={() => {
                    addNewLoanForClient({
                      clientId: client.id,
                      capital: parseCopAmount(loanCapital),
                      interestRate: parseFloat(loanRate.replace(',', '.')) || 20,
                      installments: parseInt(loanInst, 10) || 20,
                      modality: loanModality,
                      note: loanNote,
                    });
                    onClose();
                  }}
                  className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
                >
                  Crear Préstamo
                </button>
              </>
            )}
          </div>
        )}

        {/* ADICIONAL */}
        {kind === 'additional' && selectedLoan && (
          <div className="space-y-2.5 text-xs">
            {!(isOwner || hasPermission('canRegisterLoans')) ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para aplicar capital adicional.
              </div>
            ) : (
              <>
                <div>
                  <label className="font-bold text-neutral-700">
                    Capital Adicional (COP) · {formatMoney(parseCopAmount(addCap))}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={addCap}
                    onChange={(e) => setAddCap(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-neutral-700">
                    Interés sobre Adicional (%)
                  </label>
                  <input
                    type="number"
                    value={addRate}
                    onChange={(e) => setAddRate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
                  />
                </div>
                <input
                  type="text"
                  value={addNoteText}
                  onChange={(e) => setAddNoteText(e.target.value)}
                  placeholder="Motivo o nota..."
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <button
                  onClick={() => {
                    addAdditionalToLoan(
                      selectedLoan.id,
                      parseCopAmount(addCap),
                      parseFloat(addRate.replace(',', '.')) || 0,
                      addNoteText
                    );
                    onClose();
                  }}
                  className="h-11 w-full rounded-xl bg-[#EF6C00] font-extrabold text-white"
                >
                  Aplicar Adicional
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
