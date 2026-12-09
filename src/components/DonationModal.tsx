import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Heart,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { readJsonSafe, resolveApiUrl } from '../game/netUtils';

export interface BrebRewardPayload {
  oro?: number;
  extraLives?: number;
  donorUnlock?: boolean;
  gui?: number;
  mad?: number;
  hie?: number;
  tit?: number;
  cri?: number;
  tec?: number;
  frag_epico?: number;
  frag_legendario?: number;
  frag_divino?: number;
}

interface DonationWallRecord {
  id: string;
  donorName: string;
  amountCop: number;
  channel: string;
  reference: string;
  message: string;
  purpose: 'donation' | 'extra_life';
  grantedExtraLife?: boolean;
  grantedDonationRewards?: boolean;
  createdAt: number;
}

interface MyBrebRequest {
  id: string;
  code: string;
  donorName: string;
  purpose: 'donation' | 'extra_life';
  amountCop: number;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  grantExtraLife: boolean;
  grantDonationRewards: boolean;
  claimedByClient: boolean;
  decisionNote?: string;
  createdAt: number;
  reviewedAt?: number;
}

interface DevBrebRequest extends MyBrebRequest {
  playerProfileId: string;
  message: string;
}

interface DonationModalProps {
  open: boolean;
  purpose?: 'donation' | 'extra_life';
  playerProfileId: string;
  defaultDonorName: string;
  donorUnlocked: boolean;
  donorSkinEnabled: boolean;
  onToggleDonorSkin: () => void;
  onClose: () => void;
  onDonationRecorded: (
    amountCop: number,
    donorName: string,
    verifiedPurpose?: 'donation' | 'extra_life',
    rewards?: BrebRewardPayload | null,
    summaryLabel?: string
  ) => void;
}

export const GAME_CREATOR_NAME = 'Ruben Correa';
const BREB_KEY_FALLBACK = '@3155552964';

export function DonationModal({
  open,
  purpose = 'donation',
  playerProfileId,
  defaultDonorName,
  donorUnlocked,
  donorSkinEnabled,
  onToggleDonorSkin,
  onClose,
  onDonationRecorded,
}: DonationModalProps) {
  const [tab, setTab] = useState<'pay' | 'dev'>('pay');
  const [selectedPurpose, setSelectedPurpose] = useState<'donation' | 'extra_life'>(purpose);
  const [donorName, setDonorName] = useState(defaultDonorName || 'Capitán');
  const [amountCop, setAmountCop] = useState<string>(purpose === 'extra_life' ? '1000' : '20000');
  const [reference, setReference] = useState('');
  const [message, setMessage] = useState('');

  const [brebKey, setBrebKey] = useState(BREB_KEY_FALLBACK);
  const [creatorName, setCreatorName] = useState(GAME_CREATOR_NAME);
  const [donations, setDonations] = useState<DonationWallRecord[]>([]);
  const [myRequests, setMyRequests] = useState<MyBrebRequest[]>([]);
  const [totalCop, setTotalCop] = useState(0);
  const [supporterCount, setSupporterCount] = useState(0);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Developer verification state (validated solely on server)
  const [devPasskey, setDevPasskey] = useState('');
  const [devToken, setDevToken] = useState<string | null>(null);
  const [devRequests, setDevRequests] = useState<DevBrebRequest[]>([]);
  const [devChoices, setDevChoices] = useState<
    Record<string, { grantExtraLife: boolean; grantDonationRewards: boolean }>
  >({});
  const [devLoading, setDevLoading] = useState(false);
  const [devMsg, setDevMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedPurpose(purpose);
    setAmountCop(purpose === 'extra_life' ? '1000' : '20000');
    setErrorMsg(null);
    setFeedbackMsg(null);
  }, [open, purpose]);

  const claimApprovedNow = useCallback(
    async (silent = true) => {
      if (!playerProfileId) return;
      if (!silent) setClaiming(true);
      try {
        const res = await fetch(resolveApiUrl('/api/breb/claim-approved'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerProfileId }),
        });
        const parsed = await readJsonSafe<{
          ok?: boolean;
          claimedCount?: number;
          mergedRewards?: BrebRewardPayload | null;
          extraLivesGranted?: number;
          donationRewardGranted?: boolean;
          lastDonorName?: string;
          lastAmountCop?: number;
          myRequests?: MyBrebRequest[];
          donations?: DonationWallRecord[];
          totalCop?: number;
          supporterCount?: number;
        }>(res);
        if (res.ok && parsed.data) {
          if (Array.isArray(parsed.data.myRequests)) setMyRequests(parsed.data.myRequests);
          if (Array.isArray(parsed.data.donations)) setDonations(parsed.data.donations);
          if (typeof parsed.data.totalCop === 'number') setTotalCop(parsed.data.totalCop);
          if (typeof parsed.data.supporterCount === 'number') {
            setSupporterCount(parsed.data.supporterCount);
          }
          if ((parsed.data.claimedCount || 0) > 0 && parsed.data.mergedRewards) {
            const rewardSummary = [
              parsed.data.extraLivesGranted ? `+${parsed.data.extraLivesGranted} Vida Extra` : '',
              parsed.data.donationRewardGranted ? 'Premios Mecenas + Cofre' : '',
            ]
              .filter(Boolean)
              .join(' · ');
            onDonationRecorded(
              parsed.data.lastAmountCop || 0,
              parsed.data.lastDonorName || donorName,
              parsed.data.extraLivesGranted ? 'extra_life' : 'donation',
              parsed.data.mergedRewards,
              rewardSummary || 'Bre-B Aprobado'
            );
            setFeedbackMsg(`✅ ¡Aprobación recibida y acreditada: ${rewardSummary}!`);
          }
        }
      } finally {
        if (!silent) setClaiming(false);
      }
    },
    [donorName, onDonationRecorded, playerProfileId]
  );

  const loadDonationsAndRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        resolveApiUrl(`/api/breb/config?playerProfileId=${encodeURIComponent(playerProfileId || '')}`),
        { cache: 'no-store' }
      );
      const parsed = await readJsonSafe<{
        brebKey?: string;
        creatorName?: string;
        donations?: DonationWallRecord[];
        myRequests?: MyBrebRequest[];
        totalCop?: number;
        supporterCount?: number;
      }>(res);
      if (res.ok && parsed.data) {
        if (parsed.data.brebKey) setBrebKey(parsed.data.brebKey);
        if (parsed.data.creatorName) setCreatorName(parsed.data.creatorName);
        if (Array.isArray(parsed.data.donations)) setDonations(parsed.data.donations);
        if (Array.isArray(parsed.data.myRequests)) setMyRequests(parsed.data.myRequests);
        if (typeof parsed.data.totalCop === 'number') setTotalCop(parsed.data.totalCop);
        if (typeof parsed.data.supporterCount === 'number') {
          setSupporterCount(parsed.data.supporterCount);
        }
      }
      await claimApprovedNow(true);
    } finally {
      setLoading(false);
    }
  }, [claimApprovedNow, playerProfileId]);

  useEffect(() => {
    if (!open) return;
    void loadDonationsAndRequests();
  }, [open, loadDonationsAndRequests]);

  const loadDevRequests = useCallback(async (token: string) => {
    setDevLoading(true);
    setDevMsg(null);
    try {
      const res = await fetch(resolveApiUrl('/api/dev/breb/requests'), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const parsed = await readJsonSafe<{
        ok?: boolean;
        requests?: DevBrebRequest[];
        error?: string;
      }>(res);
      if (res.status === 401) {
        setDevToken(null);
        setDevMsg('Sesión de desarrollador expirada. Ingresa la clave nuevamente.');
        return;
      }
      if (!res.ok || !parsed.data?.requests) {
        setDevMsg(parsed.data?.error || 'No se pudieron cargar las solicitudes.');
        return;
      }
      const list = parsed.data.requests;
      setDevRequests(list);
      setDevChoices((prev) => {
        const next = { ...prev };
        for (const r of list) {
          if (!next[r.id]) {
            next[r.id] = {
              grantExtraLife: r.purpose === 'extra_life' || r.grantExtraLife,
              grantDonationRewards: r.purpose === 'donation' || r.grantDonationRewards,
            };
          }
        }
        return next;
      });
    } finally {
      setDevLoading(false);
    }
  }, []);

  if (!open) return null;

  const handleCopyBrebKey = () => {
    try {
      void navigator.clipboard.writeText(brebKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitBreb = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    const cleanRef = reference.trim();
    if (cleanRef.length < 4) {
      setErrorMsg('Ingresa la referencia o número de comprobante Bre-B (mínimo 4 caracteres).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(resolveApiUrl('/api/breb/submit'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerProfileId,
          donorName: donorName.trim() || 'Capitán Solidario',
          purpose: selectedPurpose,
          amountCop: Number(amountCop) || (selectedPurpose === 'extra_life' ? 1000 : 20000),
          reference: cleanRef,
          message: message.trim(),
        }),
      });
      const parsed = await readJsonSafe<{
        ok?: boolean;
        error?: string;
        request?: MyBrebRequest;
        myRequests?: MyBrebRequest[];
      }>(res);
      if (!res.ok || !parsed.data?.ok) {
        setErrorMsg(parsed.data?.error || 'No se pudo registrar el comprobante Bre-B.');
        return;
      }
      if (Array.isArray(parsed.data.myRequests)) {
        setMyRequests(parsed.data.myRequests);
      }
      setReference('');
      setMessage('');
      setFeedbackMsg(
        `⏳ Comprobante ${parsed.data.request?.code || ''} enviado y marcado "En revisión". Las recompensas o Vida Extra se activarán cuando el desarrollador apruebe tu pago.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDevAuth = async (e: FormEvent) => {
    e.preventDefault();
    setDevMsg(null);
    if (!devPasskey.trim()) {
      setDevMsg('Ingresa la clave de desarrollador.');
      return;
    }
    setDevLoading(true);
    try {
      const res = await fetch(resolveApiUrl('/api/dev/breb/auth'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: devPasskey }),
      });
      const parsed = await readJsonSafe<{ ok?: boolean; devToken?: string; error?: string }>(res);
      if (!res.ok || !parsed.data?.devToken) {
        setDevMsg(parsed.data?.error || 'Clave de desarrollador incorrecta.');
        return;
      }
      setDevToken(parsed.data.devToken);
      setDevPasskey('');
      await loadDevRequests(parsed.data.devToken);
    } finally {
      setDevLoading(false);
    }
  };

  const handleDevDecision = async (
    requestId: string,
    decision: 'approve' | 'reject'
  ) => {
    if (!devToken) return;
    const choice = devChoices[requestId] || {
      grantExtraLife: false,
      grantDonationRewards: false,
    };
    setDevLoading(true);
    setDevMsg(null);
    try {
      const res = await fetch(resolveApiUrl('/api/dev/breb/decide'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${devToken}`,
        },
        body: JSON.stringify({
          requestId,
          decision,
          grantExtraLife: decision === 'approve' ? choice.grantExtraLife : false,
          grantDonationRewards: decision === 'approve' ? choice.grantDonationRewards : false,
        }),
      });
      const parsed = await readJsonSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !parsed.data?.ok) {
        setDevMsg(parsed.data?.error || 'No se pudo guardar la decisión.');
        return;
      }
      setDevMsg(
        decision === 'approve'
          ? '✅ Solicitud aprobada. El jugador recibirá exactamente los ítems marcados en Sí.'
          : '❌ Solicitud rechazada.'
      );
      await loadDevRequests(devToken);
      await loadDonationsAndRequests();
    } finally {
      setDevLoading(false);
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] rounded-2xl bg-[#071625] border border-[#2a547a] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#0a1e31] border-b border-[#1c3d5b]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center">
              <Heart className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-50">
                Apoyo Directo Bre-B & Vida Extra
              </h2>
              <p className="text-xs text-slate-300">
                Llave Bre-B <b className="text-amber-300">{brebKey}</b> · Verificación manual del creador
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('pay')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                tab === 'pay'
                  ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                  : 'bg-[#081726] border-[#1f4263] text-slate-300'
              }`}
            >
              Pagar con Bre-B
            </button>
            <button
              type="button"
              onClick={() => setTab('dev')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1 cursor-pointer ${
                tab === 'dev'
                  ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                  : 'bg-[#081726] border-[#1f4263] text-slate-300'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Verificación de Desarrollador</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Bre-B"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#112c44] hover:bg-[#1a4163] text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto deck-scroll p-4">
          {tab === 'pay' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Bre-B Payment Form & My Requests */}
              <div className="lg:col-span-7 space-y-3">
                {/* Key card */}
                <div className="rounded-xl bg-gradient-to-br from-[#102b44] to-[#081928] border border-amber-400/55 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider font-bold text-amber-300">
                        Llave Oficial Bre-B (Colombia)
                      </div>
                      <div className="font-mono-num text-xl font-extrabold text-white mt-0.5">
                        {brebKey}
                      </div>
                      <div className="text-xs text-slate-300">
                        Titular: <b className="text-slate-100">{creatorName}</b>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyBrebKey}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedKey ? '¡Copiada!' : 'Copiar Llave'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    1. Transfiere desde tu app bancaria usando la llave <b>{brebKey}</b>. 2. Elige si es{' '}
                    <b>Donación</b> o <b>Vida Extra</b> y escribe tu referencia. 3. Tu solicitud quedará{' '}
                    <b className="text-amber-300">En revisión</b> hasta que el desarrollador la valide.
                  </p>
                </div>

                {/* Purpose Selection */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPurpose('donation');
                      setAmountCop('20000');
                    }}
                    className={`min-h-[52px] p-2.5 rounded-xl border text-left cursor-pointer ${
                      selectedPurpose === 'donation'
                        ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                        : 'bg-[#0b1f31] border-[#1f4263] text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>Donación de Apoyo</span>
                    </div>
                    <div className="text-[10.5px] text-slate-300 mt-0.5">
                      Mecenas Dorado + Cofre si se aprueba
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPurpose('extra_life');
                      setAmountCop('1000');
                    }}
                    className={`min-h-[52px] p-2.5 rounded-xl border text-left cursor-pointer ${
                      selectedPurpose === 'extra_life'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                        : 'bg-[#0b1f31] border-[#1f4263] text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold flex items-center gap-1.5">
                      <Heart className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Vida Extra (+1 · 1.000 COP)</span>
                    </div>
                    <div className="text-[10.5px] text-slate-300 mt-0.5">
                      Revive tu partida tras aprobación
                    </div>
                  </button>
                </div>

                {/* Form */}
                <form
                  onSubmit={handleSubmitBreb}
                  className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3.5 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Tu Nombre / Capitán
                      </label>
                      <input
                        type="text"
                        maxLength={36}
                        value={donorName}
                        onChange={(e) => setDonorName(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#071522] border border-[#22476a] text-xs text-slate-100"
                        placeholder="Nombre del capitán"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Monto enviado (COP)
                      </label>
                      <input
                        type="number"
                        min={1000}
                        step={1000}
                        value={amountCop}
                        onChange={(e) => setAmountCop(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#071522] border border-[#22476a] text-xs font-mono-num text-amber-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Referencia / Comprobante Bre-B *
                    </label>
                    <input
                      type="text"
                      maxLength={64}
                      required
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-1.5 rounded-lg bg-[#071522] border border-[#22476a] text-xs font-mono-num text-slate-100 focus:outline-none focus:border-amber-400"
                      placeholder="Ej: M12345678 / CUS / últimos dígitos"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nota opcional para el creador
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#071522] border border-[#22476a] text-xs text-slate-100"
                      placeholder="¡Gran juego pirata!"
                    />
                  </div>

                  {errorMsg && (
                    <div className="rounded-lg bg-rose-950/60 border border-rose-500/60 px-3 py-2 text-xs text-rose-200">
                      {errorMsg}
                    </div>
                  )}
                  {feedbackMsg && (
                    <div className="rounded-lg bg-amber-950/45 border border-amber-400/55 px-3 py-2 text-xs text-amber-100">
                      {feedbackMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm cursor-pointer"
                  >
                    {submitting
                      ? 'Enviando comprobante...'
                      : 'Enviar Referencia Bre-B (Queda En Revisión)'}
                  </button>
                </form>

                {/* Player's Bre-B requests */}
                <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-sky-300">
                      Tus Solicitudes Bre-B
                    </span>
                    <button
                      type="button"
                      disabled={claiming || loading}
                      onClick={() => void claimApprovedNow(false)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#081726] hover:bg-[#112c45] border border-[#244c70] text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${claiming || loading ? 'animate-spin' : ''}`} />
                      <span>Comprobar Aprobación</span>
                    </button>
                  </div>

                  {myRequests.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Aún no enviaste comprobantes desde este perfil.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto deck-scroll">
                      {myRequests.map((reqItem) => (
                        <div
                          key={reqItem.id}
                          className="rounded-lg bg-[#071522] border border-[#193855] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-100 truncate">
                              {reqItem.purpose === 'extra_life' ? '❤️ Vida Extra' : '🎁 Donación'} ·{' '}
                              <span className="font-mono-num text-amber-300">
                                ${reqItem.amountCop.toLocaleString('es-CO')} COP
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-400 font-mono-num truncate">
                              Ref: {reqItem.reference} · {reqItem.code}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold shrink-0 inline-flex items-center gap-1 ${
                              reqItem.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                                : reqItem.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-400/50'
                            }`}
                          >
                            {reqItem.status === 'pending' && (
                              <>
                                <Clock className="w-3 h-3" /> En revisión
                              </>
                            )}
                            {reqItem.status === 'approved' && (
                              <>
                                <CheckCircle2 className="w-3 h-3" />{' '}
                                {reqItem.claimedByClient ? 'Acreditado' : 'Aprobado'}
                              </>
                            )}
                            {reqItem.status === 'rejected' && (
                              <>
                                <XCircle className="w-3 h-3" /> Rechazado
                              </>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Mecenas Status & Wall */}
              <div className="lg:col-span-5 space-y-3">
                <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300">
                      Aspecto Mecenas Dorado
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        donorUnlocked
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {donorUnlocked ? 'DESBLOQUEADO' : 'BLOQUEADO'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Se desbloquea cuando el desarrollador aprueba premios por donación sobre tu comprobante Bre-B.
                  </p>
                  {donorUnlocked && (
                    <button
                      type="button"
                      onClick={onToggleDonorSkin}
                      className="w-full min-h-[40px] rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/60 text-amber-200 font-bold text-xs cursor-pointer"
                    >
                      {donorSkinEnabled
                        ? '✨ Skin Dorada Activa (Pulsa para alternar)'
                        : 'Activar Skin Dorada Mecenas'}
                    </button>
                  )}
                </div>

                <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-300">
                      Muro de Mecenas Bre-B
                    </span>
                    <span className="text-[11px] font-mono-num text-amber-300 font-bold">
                      {supporterCount} aportes · ${totalCop.toLocaleString('es-CO')} COP
                    </span>
                  </div>
                  {donations.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3 text-center">
                      Sé el primer capitán verificado por Bre-B en figurar en este muro.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto deck-scroll">
                      {donations.map((d) => (
                        <div
                          key={d.id}
                          className="rounded-lg bg-[#071522] border border-[#173652] px-2.5 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-amber-200 truncate">{d.donorName}</span>
                            <span className="font-mono-num text-emerald-300 font-bold shrink-0">
                              ${(d.amountCop || 0).toLocaleString('es-CO')} COP
                            </span>
                          </div>
                          {d.message && (
                            <p className="text-[10.5px] text-slate-300 mt-0.5 italic">“{d.message}”</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Developer Verification Panel */
            <div className="max-w-3xl mx-auto space-y-4">
              {!devToken ? (
                <form
                  onSubmit={handleDevAuth}
                  className="rounded-xl bg-[#0b1f31] border border-amber-400/50 p-5 space-y-3"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                    <Lock className="w-4 h-4" />
                    <span>Acceso Exclusivo · Verificación de Desarrollador</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Ingresa la clave única de desarrollador en el servidor para revisar comprobantes Bre-B y
                    decidir si otorgar Vida Extra y/o Premios por Donación.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={devPasskey}
                      onChange={(e) => setDevPasskey(e.target.value)}
                      placeholder="Clave única de desarrollador"
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#071522] border border-[#244c70] text-sm text-slate-100 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={devLoading}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer"
                    >
                      {devLoading ? 'Verificando...' : 'Desbloquear Panel'}
                    </button>
                  </div>
                  {devMsg && (
                    <div className="rounded-lg bg-rose-950/60 border border-rose-500/60 px-3 py-2 text-xs text-rose-200">
                      {devMsg}
                    </div>
                  )}
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Panel de Verificación Bre-B Activo</span>
                    </div>
                    <button
                      type="button"
                      disabled={devLoading}
                      onClick={() => void loadDevRequests(devToken)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0b1f31] border border-[#244c70] text-xs font-bold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${devLoading ? 'animate-spin' : ''}`} />
                      <span>Actualizar Cola</span>
                    </button>
                  </div>

                  {devMsg && (
                    <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/50 px-3 py-2 text-xs text-emerald-200">
                      {devMsg}
                    </div>
                  )}

                  {devRequests.length === 0 ? (
                    <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-6 text-center text-xs text-slate-400">
                      No hay solicitudes Bre-B registradas por ahora.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {devRequests.map((reqItem) => {
                        const choice = devChoices[reqItem.id] || {
                          grantExtraLife: reqItem.purpose === 'extra_life',
                          grantDonationRewards: reqItem.purpose === 'donation',
                        };
                        return (
                          <div
                            key={reqItem.id}
                            className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div>
                                <div className="text-sm font-extrabold text-slate-100">
                                  {reqItem.donorName}{' '}
                                  <span className="font-mono-num text-amber-300">
                                    · ${reqItem.amountCop.toLocaleString('es-CO')} COP
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-300 font-mono-num">
                                  Ref: <b>{reqItem.reference}</b> · Solicitud: {reqItem.purpose === 'extra_life' ? 'Vida Extra' : 'Donación'} · {reqItem.code}
                                </div>
                                {reqItem.message && (
                                  <div className="text-[11px] text-slate-400 italic mt-0.5">
                                    “{reqItem.message}”
                                  </div>
                                )}
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-extrabold ${
                                  reqItem.status === 'pending'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : reqItem.status === 'approved'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {reqItem.status === 'pending'
                                  ? 'En revisión'
                                  : reqItem.status === 'approved'
                                    ? 'Aprobado'
                                    : 'Rechazado'}
                              </span>
                            </div>

                            {/* Sí / No controls for Extra Life & Donation Rewards */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                              <div className="rounded-lg bg-[#071522] border border-[#193855] p-2 flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-200">Dar Vida Extra</span>
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDevChoices((prev) => ({
                                        ...prev,
                                        [reqItem.id]: { ...choice, grantExtraLife: true },
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-extrabold cursor-pointer ${
                                      choice.grantExtraLife
                                        ? 'bg-emerald-500 text-slate-950'
                                        : 'bg-[#0f253a] text-slate-300'
                                    }`}
                                  >
                                    Sí
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDevChoices((prev) => ({
                                        ...prev,
                                        [reqItem.id]: { ...choice, grantExtraLife: false },
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-extrabold cursor-pointer ${
                                      !choice.grantExtraLife
                                        ? 'bg-slate-600 text-white'
                                        : 'bg-[#0f253a] text-slate-300'
                                    }`}
                                  >
                                    No
                                  </button>
                                </div>
                              </div>

                              <div className="rounded-lg bg-[#071522] border border-[#193855] p-2 flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-200">
                                  Premios Donación
                                </span>
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDevChoices((prev) => ({
                                        ...prev,
                                        [reqItem.id]: { ...choice, grantDonationRewards: true },
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-extrabold cursor-pointer ${
                                      choice.grantDonationRewards
                                        ? 'bg-amber-400 text-slate-950'
                                        : 'bg-[#0f253a] text-slate-300'
                                    }`}
                                  >
                                    Sí
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDevChoices((prev) => ({
                                        ...prev,
                                        [reqItem.id]: { ...choice, grantDonationRewards: false },
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-extrabold cursor-pointer ${
                                      !choice.grantDonationRewards
                                        ? 'bg-slate-600 text-white'
                                        : 'bg-[#0f253a] text-slate-300'
                                    }`}
                                  >
                                    No
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={devLoading}
                                onClick={() => void handleDevDecision(reqItem.id, 'reject')}
                                className="min-h-[36px] px-3 py-1 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/60 text-xs font-bold text-rose-200 cursor-pointer"
                              >
                                Rechazar
                              </button>
                              <button
                                type="button"
                                disabled={devLoading}
                                onClick={() => void handleDevDecision(reqItem.id, 'approve')}
                                className="min-h-[36px] px-4 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                              >
                                Confirmar Decisión
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
