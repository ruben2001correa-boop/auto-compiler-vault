import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Plus,
  SearchCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  addDaysToToday,
  fileToDataUrl,
  formatMoney,
  parseCopAmount,
  roundCop,
  todayString,
} from '../utils/formatters';
import { puedeOperarRutaCobro } from '../components/SubscriptionComponents';

interface Props {
  clientId?: number | null;
  onBack: () => void;
  onSaved: (savedClientId: number) => void;
}

const WEEK_DAYS = [
  'LUNES',
  'MARTES',
  'MIÉRCOLES',
  'JUEVES',
  'VIERNES',
  'SÁBADO',
  'DOMINGO',
];

export const ClientFormScreen: React.FC<Props> = ({
  clientId,
  onBack,
  onSaved,
}) => {
  const {
    db,
    session,
    isOwner,
    hasPermission,
    allClientsWithLoans,
    checkDuplicateIdentification,
    checkDuplicatePhone,
    saveClient,
    deleteClient,
    showToast,
  } = usePortfolio();

  const canCreateClients = isOwner || hasPermission('canCreateClients');
  const canModifyClients = isOwner || hasPermission('canModifyClients');
  const canDeleteClients = isOwner || hasPermission('canDeleteClients');
  const canRegisterLoans = isOwner || hasPermission('canRegisterLoans');

  const existing = useMemo(
    () => db.clients.find((c) => c.id === clientId) || null,
    [db.clients, clientId]
  );

  const [idType, setIdType] = useState(existing?.idType || 'DNI');
  const [identification, setIdentification] = useState(
    existing?.identification || ''
  );
  const [name, setName] = useState(existing?.name || '');
  const [phone, setPhone] = useState(existing?.phone || '');
  const [address, setAddress] = useState(existing?.address || '');
  const [city, setCity] = useState(existing?.city || '');
  const [email, setEmail] = useState(existing?.email || '');
  const [company, setCompany] = useState(existing?.company || '');
  const [groupName, setGroupName] = useState(existing?.groupName || 'GENERAL');
  const [loanLimit, setLoanLimit] = useState(String(existing?.loanLimit ?? 3));
  const [routeCode, setRouteCode] = useState(
    existing?.routeCode || session.routeCode
  );
  const [position, setPosition] = useState(
    String(
      existing?.position ??
        allClientsWithLoans.reduce(
          (m, c) => (c.client.position > m ? c.client.position : m),
          0
        ) + 1
    )
  );
  const [selectedDays, setSelectedDays] = useState<string[]>(() =>
    (
      existing?.collectionDays ||
      'LUNES,MARTES,MIÉRCOLES,JUEVES,VIERNES,SÁBADO'
    )
      .split(',')
      .filter(Boolean)
  );

  const [dupMessage, setDupMessage] = useState<string | null>(null);

  // Pending photos & references on create
  const [pendingPhotos, setPendingPhotos] = useState<
    Array<{ uri: string; description: string }>
  >([]);
  const [photoDesc, setPhotoDesc] = useState('');

  const [pendingRefs, setPendingRefs] = useState<
    Array<{ name: string; phone: string; address: string }>
  >([]);
  const [refName, setRefName] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [refAddr, setRefAddr] = useState('');

  // Optional Initial Loan (create mode only)
  const [createInitialLoan, setCreateInitialLoan] = useState(!existing);
  const [capital, setCapital] = useState('200000');
  const [rate, setRate] = useState('20');
  const [installments, setInstallments] = useState('20');
  const [modality, setModality] = useState('DIARIO');
  const [loanNote, setLoanNote] = useState('');

  const handleCheckId = () => {
    const res = checkDuplicateIdentification(identification, clientId);
    if (res.isDuplicate) {
      setDupMessage(
        `Duplicado encontrado: ${res.matchedName} en ruta ${res.matchedRoute}${
          res.isInOtherRoute ? ' (OTRA RUTA)' : ''
        }`
      );
    } else {
      setDupMessage('Identificación disponible (sin duplicados).');
    }
  };

  const canAndroidPickContact =
    typeof window !== 'undefined' &&
    Boolean(window.AndroidDeviceBridge?.pickContact);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__onAndroidContactPicked = (data) => {
      if (data?.name) {
        setName(data.name.trim().toUpperCase());
      }
      if (data?.phone) {
        setPhone(data.phone.trim());
      }
      showToast('Contacto importado del celular');
    };
    window.__onAndroidPermissionDenied = (kind) => {
      if (kind === 'contacts' || kind === 'contacts_picker') {
        showToast(
          'Permiso de contactos no concedido. Puedes escribir los datos manualmente.'
        );
      }
    };
    return () => {
      delete window.__onAndroidContactPicked;
      delete window.__onAndroidPermissionDenied;
    };
  }, [showToast]);

  const handleImportContact = () => {
    if (typeof window === 'undefined') return;
    window.AndroidDeviceBridge?.pickContact?.();
  };

  const handleCheckPhone = () => {
    const res = checkDuplicatePhone(phone, clientId);
    if (res.isDuplicate) {
      setDupMessage(
        `Celular duplicado: ${res.matchedName} en ruta ${res.matchedRoute}${
          res.isInOtherRoute ? ' (OTRA RUTA)' : ''
        }`
      );
    } else {
      setDupMessage('Celular disponible (sin duplicados).');
    }
  };

  const toggleDay = (day: string) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setPendingPhotos((prev) => [
        ...prev,
        { uri: dataUrl, description: photoDesc.trim() || file.name },
      ]);
      setPhotoDesc('');
      showToast('Foto adjuntada');
    } catch {
      showToast('No se pudo cargar la foto');
    }
  };

  const handleAddRef = () => {
    if (!refName.trim() || !refPhone.trim()) return;
    setPendingRefs((prev) => [
      ...prev,
      { name: refName.trim(), phone: refPhone.trim(), address: refAddr.trim() },
    ]);
    setRefName('');
    setRefPhone('');
    setRefAddr('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeOperarRutaCobro()) return;
    if (!name.trim() || !phone.trim()) {
      showToast('Completa nombre y celular del cliente');
      return;
    }

    const capNum = parseCopAmount(capital);
    const rateNum = parseFloat(rate.replace(',', '.')) || 20;
    const instNum = Math.max(1, parseInt(installments, 10) || 20);
    const interest = roundCop(capNum * (rateNum / 100));
    const quota = roundCop((capNum + interest) / instNum);

    const savedId = saveClient({
      client: {
        id: existing?.id,
        createdAt: existing?.createdAt,
        name: name.trim().toUpperCase(),
        identification: identification.trim() || String(Date.now() % 99999999),
        idType,
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        email: email.trim(),
        company: company.trim(),
        groupName: groupName.trim().toUpperCase() || 'GENERAL',
        loanLimit: parseInt(loanLimit, 10) || 3,
        routeCode: routeCode.trim().toUpperCase() || session.routeCode,
        position: parseInt(position, 10) || 1,
        collectionDays: selectedDays.join(','),
        referencesText: existing?.referencesText || '',
        photoUris: existing?.photoUris || '',
        latitude: existing?.latitude ?? null,
        longitude: existing?.longitude ?? null,
        scheduledDate: existing?.scheduledDate || todayString(),
        scheduledNote: existing?.scheduledNote || null,
        statusLabel: existing?.statusLabel || 'Cobrar Hoy',
        isActive: existing?.isActive ?? true,
        isFavorite: existing?.isFavorite ?? false,
        isHidden: existing?.isHidden ?? false,
        isRenewed: existing?.isRenewed ?? false,
      },
      initialLoan:
        !existing && canRegisterLoans && createInitialLoan && capNum > 0
          ? {
              code: `CR-${Date.now() % 10000}`,
              modality,
              interestRatePercent: rateNum,
              capitalInitial: capNum,
              capitalRemaining: capNum,
              interestRemaining: interest,
              moraRemaining: 0,
              installmentAmount: quota,
              totalInstallments: instNum,
              paidInstallments: 0,
              overdueInstallments: 0,
              daysOverdue: 0,
              startDate: todayString(),
              nextDueDate: addDaysToToday(1),
              note: loanNote.trim(),
              isSaleCredit: false,
            }
          : null,
      pendingPhotos,
      pendingReferences: pendingRefs,
    });

    onSaved(savedId);
  };

  const allowedToForm = existing ? canModifyClients : canCreateClients;

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 pb-8">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#C62828] px-3 py-3 text-white shadow">
        <button
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-base font-extrabold">
          {existing ? 'Modificar Cliente' : 'Crear Nuevo Cliente'}
        </h1>
      </header>

      {!allowedToForm ? (
        <div className="p-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
            {existing
              ? 'No tienes permiso para modificar clientes existentes.'
              : 'No tienes permiso para crear clientes nuevos.'}
          </div>
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-3 p-3">
        {dupMessage && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900">
            {dupMessage}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Tipo ID
              </label>
              <select
                value={idType}
                onChange={(e) => setIdType(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2 text-xs font-bold"
              >
                <option value="DNI">DNI / CC</option>
                <option value="NIT">NIT</option>
                <option value="PASAPORTE">PASAPORTE</option>
                <option value="RUC">RUC</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="text-[11px] font-bold text-neutral-700">
                Identificación
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={identification}
                  onChange={(e) => setIdentification(e.target.value)}
                  placeholder="Número documento"
                  className="h-10 flex-1 rounded-xl border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
                />
                <button
                  type="button"
                  onClick={handleCheckId}
                  className="flex h-10 items-center gap-1 rounded-xl bg-blue-50 px-2.5 text-[11px] font-bold text-[#1565C0]"
                  title="Verificar duplicado en otras rutas"
                >
                  <SearchCheck className="h-4 w-4" />
                  Validar
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-700">
              Nombre Completo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: MARÍA LÓPEZ"
              className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm uppercase outline-none focus:border-[#C62828]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-neutral-700">
                Celular / WhatsApp *
              </label>
              {canAndroidPickContact && (
                <button
                  type="button"
                  onClick={handleImportContact}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-extrabold text-[#2E7D32]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Importar de Contactos
                </button>
              )}
            </div>
            <div className="mt-1 flex gap-1.5">
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="3001234567"
                className="h-10 flex-1 rounded-xl border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
              />
              <button
                type="button"
                onClick={handleCheckPhone}
                className="flex h-10 items-center gap-1 rounded-xl bg-blue-50 px-2.5 text-[11px] font-bold text-[#1565C0]"
              >
                <SearchCheck className="h-4 w-4" />
                Validar
              </button>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-700">
              Dirección
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Calle, barrio, local..."
              className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Ciudad
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Negocio / Empresa
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Grupo
              </label>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-xs font-bold uppercase outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Código Ruta
              </label>
              {!isOwner && session.assignedRoutes.length > 1 ? (
                <select
                  value={routeCode}
                  onChange={(e) => setRouteCode(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold uppercase outline-none"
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
                  readOnly={!isOwner}
                  value={routeCode}
                  onChange={(e) => setRouteCode(e.target.value)}
                  className={`mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-xs font-bold uppercase outline-none ${
                    !isOwner ? 'bg-neutral-100 text-neutral-600' : ''
                  }`}
                />
              )}
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Posición
              </label>
              <input
                type="number"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-xs font-bold outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-700">
              Días de Cobro
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {WEEK_DAYS.map((d) => {
                const active = selectedDays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                      active
                        ? 'bg-[#C62828] text-white'
                        : 'bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    {d.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Photos & References */}
        {!existing && (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-extrabold text-neutral-800">
              Fotos y Referencias (Opcional)
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={photoDesc}
                onChange={(e) => setPhotoDesc(e.target.value)}
                placeholder="Descripción de foto..."
                className="h-9 flex-1 rounded-xl border border-neutral-300 px-2.5 text-xs outline-none"
              />
              <label className="flex h-9 cursor-pointer items-center gap-1 rounded-xl bg-neutral-900 px-3 text-xs font-bold text-white">
                <Camera className="h-3.5 w-3.5" />
                Foto
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
            {pendingPhotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pendingPhotos.map((p, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1 text-[11px]"
                  >
                    <img
                      src={p.uri}
                      alt={p.description}
                      className="h-7 w-7 rounded object-cover"
                    />
                    <span>{p.description}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5 pt-2">
              <input
                type="text"
                value={refName}
                onChange={(e) => setRefName(e.target.value)}
                placeholder="Ref. Nombre"
                className="h-9 rounded-lg border border-neutral-300 px-2 text-xs"
              />
              <input
                type="tel"
                value={refPhone}
                onChange={(e) => setRefPhone(e.target.value)}
                placeholder="Celular"
                className="h-9 rounded-lg border border-neutral-300 px-2 text-xs"
              />
              <button
                type="button"
                onClick={handleAddRef}
                className="flex h-9 items-center justify-center gap-1 rounded-lg bg-blue-50 text-xs font-bold text-[#1565C0]"
              >
                <Plus className="h-3.5 w-3.5" /> Ref
              </button>
            </div>
            {pendingRefs.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-lg bg-neutral-50 px-2.5 py-1.5 text-xs"
              >
                <span>
                  {r.name} · {r.phone}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPendingRefs((prev) => prev.filter((_, idx) => idx !== i))
                  }
                  className="text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Initial Loan on Create */}
        {!existing && canRegisterLoans && (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-xs font-extrabold text-neutral-800">
                Crear Préstamo Inicial
              </span>
              <input
                type="checkbox"
                checked={createInitialLoan}
                onChange={(e) => setCreateInitialLoan(e.target.checked)}
                className="h-4 w-4 accent-[#C62828]"
              />
            </label>

            {createInitialLoan && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-neutral-600">
                    Capital (COP $) · {formatMoney(parseCopAmount(capital))}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={capital}
                    onChange={(e) => setCapital(e.target.value)}
                    placeholder="200.000"
                    className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-600">
                    Interés (%)
                  </label>
                  <input
                    type="number"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-600">
                    Cuotas
                  </label>
                  <input
                    type="number"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-600">
                    Modalidad
                  </label>
                  <select
                    value={modality}
                    onChange={(e) => setModality(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs font-bold"
                  >
                    <option value="DIARIO">DIARIO</option>
                    <option value="SEMANAL">SEMANAL</option>
                    <option value="QUINCENAL">QUINCENAL</option>
                    <option value="MENSUAL">MENSUAL</option>
                    <option value="CADA 5 DÍAS">CADA 5 DÍAS</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <input
                    type="text"
                    value={loanNote}
                    onChange={(e) => setLoanNote(e.target.value)}
                    placeholder="Nota del préstamo (opcional)"
                    className="h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#C62828] text-sm font-extrabold text-white shadow-md hover:bg-[#B71C1C]"
        >
          <CheckCircle2 className="h-5 w-5" />
          Guardar Cliente
        </button>

        {existing && canDeleteClients && (
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  `¿Eliminar definitivamente a ${existing.name} y sus créditos asociados?`
                )
              ) {
                deleteClient(existing.id);
                onBack();
              }
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 text-xs font-extrabold text-[#C62828] hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            Eliminar Cliente
          </button>
        )}
      </form>
      )}
    </div>
  );
};
