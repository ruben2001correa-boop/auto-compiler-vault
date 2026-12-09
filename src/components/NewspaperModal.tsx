import { useState } from 'react';
import {
  Bot,
  Compass,
  Crosshair,
  Eye,
  Feather,
  Lock,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  Skull,
  Sparkles,
  Trophy,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  computeBountyPosterProfile,
  computeFactionReputations,
  resolveTimelineState,
} from '../game/pressEngine';
import { getShipClassName, TITLE_MAP } from '../game/socialAndKingdoms';
import type { PersistentState } from '../game/types';

interface NewspaperModalProps {
  open: boolean;
  state: PersistentState;
  roomName?: string | null;
  aiLoading?: boolean;
  aiError?: string | null;
  onGenerateAiEdition?: () => void;
  onRevealBlackMarketNews?: (articleId: string) => void;
  onClose: () => void;
  onHuntBounty: (bountyId: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  PORTADA: 'text-amber-300 border-amber-400/50 bg-amber-400/15',
  PELIGRO: 'text-rose-300 border-rose-500/60 bg-rose-500/15',
  CRÓNICA: 'text-fuchsia-300 border-fuchsia-400/50 bg-fuchsia-500/15',
  GUERRA: 'text-orange-300 border-orange-400/55 bg-orange-500/15',
  'DUELO PVP': 'text-rose-300 border-rose-500/65 bg-rose-500/20',
  CLANES: 'text-cyan-300 border-cyan-400/60 bg-cyan-500/15',
  SALA: 'text-sky-300 border-sky-400/55 bg-sky-500/15',
  'ALBA LIBRE': 'text-emerald-300 border-emerald-400/60 bg-emerald-500/15',
  FILTRACIÓN: 'text-violet-200 border-violet-400/70 bg-violet-500/20',
  DISTURBIO: 'text-amber-200 border-amber-500/65 bg-amber-500/20',
  RECOMPENSA: 'text-rose-300 border-rose-400/50 bg-rose-400/10',
  MUNDO: 'text-sky-300 border-sky-400/50 bg-sky-400/10',
  CLIMA: 'text-cyan-300 border-cyan-400/50 bg-cyan-400/10',
  ECONOMÍA: 'text-emerald-300 border-emerald-400/50 bg-emerald-400/10',
};

export function NewspaperModal({
  open,
  state,
  roomName = null,
  aiLoading = false,
  onGenerateAiEdition,
  onRevealBlackMarketNews,
  onClose,
  onHuntBounty,
}: NewspaperModalProps) {
  const [truthView, setTruthView] = useState<'oficial' | 'filtrada'>('oficial');

  if (!open) return null;

  const titleName = TITLE_MAP[state.activeTitleId]?.name || 'Sin título aún';
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const claimedCount = state.pirateBounties.filter((b) => b.claimed).length;
  const alliedBots = (state.factionDirector?.pirateBots || []).filter((b) => b.alliedWithPlayer);

  const timeline = resolveTimelineState(state, false);
  const stage = state.newspaper.timelineStage || timeline.stage;
  const stageBadge =
    stage === 'pre_salto'
      ? 'Pre-Salto'
      : stage === 'salto_2_anos'
        ? 'Salto Temporal · 2 Años'
        : 'Post-Salto';
  const arcLabel = state.newspaper.timelineArcLabel || timeline.arcLabel;
  const editionSource = state.newspaper.editionSource || 'offline';
  const isOnlineEdition = editionSource === 'online';

  const poster = state.newspaper.posterQuirk || computeBountyPosterProfile(state, timeline);
  const rep = state.newspaper.reputationSnapshot || computeFactionReputations(state);

  const corvusHeadline =
    state.newspaper.corvusHeadline ||
    state.newspaper.articles?.[0]?.headline ||
    `¡EXTRA! ${state.playerProfile.name} agita las rutas del mar`;
  const corvusLead =
    state.newspaper.corvusLead ||
    state.newspaper.aiSummary ||
    'Por "Pluma Negra" Corvus · Edición marítima impresa en alta mar con reportes de gaviotas corresponsales.';

  const officialHeadline =
    state.newspaper.officialCensoredHeadline ||
    '🏛️ [COMUNICADO DE LA MARINA] Incidentes menores bajo control naval';
  const officialBody =
    state.newspaper.officialCensoredBody ||
    'La Marina mantiene sus patrullas y minimiza cualquier choque reciente con tripulaciones libres.';
  const truthHeadline =
    state.newspaper.truthFilteredHeadline ||
    '🕵️ [VERDAD FILTRADA] Lo que realmente ocurrió en alta mar';
  const truthBody =
    state.newspaper.truthFilteredBody ||
    'Informantes portuarios confirman que La Marina ocultó los verdaderos hechos de esta jornada.';

  const rumorNote =
    state.newspaper.rumorNote ||
    'Rumor de muelle: vigila el viento y revisa la reputación de tus puertos antes de comerciar.';

  const stageColorClass =
    stage === 'salto_2_anos'
      ? 'bg-amber-500/20 border-amber-300/70 text-amber-200'
      : stage === 'post_salto'
        ? 'bg-fuchsia-500/20 border-fuchsia-400/60 text-fuchsia-200'
        : 'bg-sky-500/20 border-sky-400/60 text-sky-200';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/88 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-5xl max-h-[92dvh] rounded-xl bg-[#071625] border border-[#2b5276] shadow-2xl flex flex-col overflow-hidden">
        {/* Masthead */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 bg-[#0b1f33] border-b border-[#204464]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/50 flex items-center justify-center shrink-0">
              <Newspaper className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-base sm:text-xl font-extrabold text-amber-200 tracking-wide truncate">
                  EL CORREO DEL HORIZONTE
                </h2>
                {roomName && (
                  <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/55 text-[10px] font-extrabold text-cyan-200">
                    Sala · {roomName}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 font-mono-num truncate">
                Edición #{state.newspaper.edition} · Día {state.dayCount} · Dirigido por &ldquo;Pluma Negra&rdquo; Corvus
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onGenerateAiEdition && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={onGenerateAiEdition}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 disabled:opacity-50 border border-emerald-400/55 text-emerald-200 text-xs font-bold cursor-pointer"
                title="Actualizar crónica híbrida de El Correo del Horizonte"
              >
                {aiLoading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Bot className="w-3.5 h-3.5" />
                )}
                <span>{aiLoading ? 'Imprimiendo...' : 'Actualizar Edición'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#112c44] hover:bg-[#1a4163] text-slate-200 cursor-pointer shrink-0"
              aria-label="Cerrar periódico"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto deck-scroll p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Left: 5 Mandatory Editorial Blocks + Feed */}
          <div className="lg:col-span-7 space-y-3">
            {/* BLOQUE 1: Etapa y Progreso Actual */}
            <section className="rounded-xl bg-[#0a1d30] border border-[#23486b] p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                    1. Etapa y Progreso
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${stageColorClass}`}>
                    {stageBadge}
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400">
                    {state.newspaper.timeskipYearsLabel || timeline.timeskipYearsLabel}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${
                    isOnlineEdition
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-slate-700/40 border-slate-500/50 text-slate-200'
                  }`}
                >
                  {isOnlineEdition ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  <span>{isOnlineEdition ? 'Edición en Vivo' : 'Edición Local'}</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-200 truncate">{arcLabel}</span>
                <span className="font-mono-num text-[11px] text-sky-300 shrink-0">
                  {timeline.progressPercent}% campaña
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#05101b] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-400 transition-all"
                  style={{ width: `${Math.max(5, Math.min(100, timeline.progressPercent))}%` }}
                />
              </div>
            </section>

            {/* BLOQUE 2: Titular Principal de El Correo del Horizonte */}
            <section className="rounded-xl bg-gradient-to-b from-[#11243a] to-[#0a1a2c] border border-amber-400/45 p-3.5 space-y-1.5 shadow">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  <Feather className="w-3.5 h-3.5" />
                  <span>2. Portada · &ldquo;Pluma Negra&rdquo; Corvus</span>
                </span>
                <span className="text-[10px] font-mono-num text-slate-400">
                  Edición #{state.newspaper.edition}
                </span>
              </div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-amber-100 leading-snug">
                {corvusHeadline}
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">{corvusLead}</p>
            </section>

            {/* BLOQUE 3: La Noticia del Jugador (Recompensa y Reputación) */}
            <section className="rounded-xl bg-[#f3e5c8] text-slate-900 border-2 border-[#a67c46] p-3.5 shadow-lg space-y-2">
              <div className="flex items-center justify-between border-b-2 border-[#8c6230] pb-1 gap-2">
                <span className="font-display font-black tracking-[0.16em] text-xs sm:text-sm text-[#5c3610]">
                  3. SE BUSCA · DEAD OR ALIVE
                </span>
                <span className="font-mono-num text-[10px] font-bold text-[#6e461b]">
                  ID {state.playerProfile.id}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-base sm:text-lg font-extrabold text-[#2b1704] truncate">
                    {state.clan.founded ? `[${state.clan.tag}] ` : ''}
                    {state.playerProfile.name}
                  </div>
                  <div className="text-[11px] font-bold text-[#7c3518]">
                    Apodo de prensa: &ldquo;{poster.corvusEpithet}&rdquo;
                  </div>
                  <div className="text-[11px] font-semibold text-[#5c3a14]">
                    {titleName} · {shipClass} (Nv.{state.raft.level})
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase font-bold tracking-wider text-[#6e461b]">
                    {state.bounty > 0 ? 'Recompensa Oficial' : 'Sin Orden Activa'}
                  </div>
                  <div className="font-mono-num text-lg sm:text-xl font-black text-[#8f2d14]">
                    {state.bounty > 0 ? `${state.bounty.toLocaleString()} B` : '0 B'}
                  </div>
                  <div className="text-[10px] font-mono-num text-[#6e461b]">
                    Corvus estima: {poster.corvusInflatedBounty.toLocaleString()} B
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-[#e6d3ad] border border-[#b78f58] px-2.5 py-1.5 text-[11px] text-[#472a0b]">
                <span className="font-bold">Curiosidad de cartel: </span>
                <span>{poster.photoQuirk}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <div className="rounded-lg bg-[#1d2838] text-slate-100 px-2.5 py-1.5 border border-[#3a4f6e]">
                  <div className="text-[9px] uppercase tracking-wider text-sky-300 font-bold">
                    La Marina ({rep.marinaStars}★)
                  </div>
                  <div className="font-extrabold text-amber-200">{rep.marinaTier}</div>
                </div>
                <div className="rounded-lg bg-[#231b2e] text-slate-100 px-2.5 py-1.5 border border-[#4a3763]">
                  <div className="text-[9px] uppercase tracking-wider text-fuchsia-300 font-bold">
                    Submundo y Puertos
                  </div>
                  <div className="font-extrabold text-emerald-200">
                    {rep.submundoTier} · <span className="text-amber-200">{rep.merchantModifierLabel}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* BLOQUE 4: Versión Oficial vs. Lo Que Realmente Pasó */}
            <section className="rounded-xl bg-[#09192a] border border-[#24486b] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>4. Versión Oficial vs. Verdad Filtrada</span>
                </div>
                <div className="inline-flex rounded-lg bg-[#05101b] p-0.5 border border-[#1d3b58]">
                  <button
                    type="button"
                    onClick={() => setTruthView('oficial')}
                    className={`px-2 py-1 rounded text-[10px] font-extrabold cursor-pointer ${
                      truthView === 'oficial'
                        ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Lock className="w-3 h-3 inline mr-1" />
                    Versión Marina
                  </button>
                  <button
                    type="button"
                    onClick={() => setTruthView('filtrada')}
                    className={`px-2 py-1 rounded text-[10px] font-extrabold cursor-pointer ${
                      truthView === 'filtrada'
                        ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Eye className="w-3 h-3 inline mr-1" />
                    Verdad Filtrada
                  </button>
                </div>
              </div>

              {truthView === 'oficial' ? (
                <div className="rounded-lg bg-[#12182b] border border-rose-400/40 p-2.5 space-y-1">
                  <div className="text-xs font-extrabold text-rose-200">{officialHeadline}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{officialBody}</p>
                </div>
              ) : (
                <div className="rounded-lg bg-[#14132b] border border-violet-400/50 p-2.5 space-y-1">
                  <div className="text-xs font-extrabold text-violet-200">{truthHeadline}</div>
                  <p className="text-xs text-slate-200 leading-relaxed">{truthBody}</p>
                </div>
              )}
            </section>

            {/* BLOQUE 5: Nota Secundaria / Rumor de Fondo */}
            <section className="rounded-xl bg-[#081928] border border-cyan-500/35 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>5. Nota Secundaria y Rumor de Fondo</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{rumorNote}</p>
            </section>

            {/* Daily Gazette Articles + Black Market Leaks */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300">
                <span>Archivo de Crónicas · Día {state.dayCount}</span>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {state.newspaper.articles.length} despachos
                </span>
              </div>
              {state.newspaper.articles.map((art) => {
                const isCensored = Boolean(art.censoredByMarina && !art.truthRevealed);
                const isLeaked = Boolean(art.censoredByMarina && art.truthRevealed);
                const leakCost = Math.max(15, art.leakCostOro || 65);
                const shownHeadline = isCensored && art.officialHeadline ? art.officialHeadline : isLeaked && art.truthHeadline ? art.truthHeadline : art.headline;
                const shownBody = isCensored && art.officialBody ? art.officialBody : isLeaked && art.truthBody ? art.truthBody : art.body;
                return (
                  <article
                    key={art.id}
                    className={`rounded-lg p-3 space-y-1.5 border ${
                      isCensored
                        ? 'bg-[#12182b] border-rose-400/45'
                        : isLeaked
                          ? 'bg-[#13142a] border-violet-400/55'
                          : 'bg-[#0b1f31] border-[#1d3f5e]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                            CATEGORY_COLORS[art.category] || 'text-slate-200 border-slate-500'
                          }`}
                        >
                          {art.category}
                        </span>
                        {isCensored && (
                          <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/55 text-rose-200">
                            🔒 CENSURA MARINA
                          </span>
                        )}
                        {isLeaked && (
                          <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/55 text-violet-200">
                            🕵️ MERCADO NEGRO · VERDAD REAL
                          </span>
                        )}
                        {art.viaAi && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                            CORVUS EN VIVO
                          </span>
                        )}
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">Día {art.day}</span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-100 leading-snug">{shownHeadline}</h4>
                    <p className="text-xs text-slate-300 leading-relaxed">{shownBody}</p>
                    {isCensored && onRevealBlackMarketNews && (
                      <div className="pt-1.5 border-t border-rose-400/25 flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] text-rose-200/85">
                          Secreto Nv.{art.secrecyLevel || 3} · {art.censorshipReason || 'Solo versión oficial'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRevealBlackMarketNews(art.id)}
                          disabled={state.resources.oro < leakCost}
                          className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white text-[10px] font-extrabold cursor-pointer"
                        >
                          🕵️ Comprar Filtración ({leakCost} Oro)
                        </button>
                      </div>
                    )}
                    {isLeaked && art.officialHeadline && (
                      <div className="pt-1 border-t border-violet-400/25 text-[10px] text-slate-400">
                        Versión censurada de La Marina: <span className="italic">{art.officialHeadline}</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {alliedBots.length > 0 && (
              <div className="rounded-lg bg-emerald-950/30 border border-emerald-400/40 p-2.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Alianzas Piratas Activas ({alliedBots.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {alliedBots.map((ab) => (
                    <span
                      key={ab.id}
                      className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-bold text-emerald-200"
                    >
                      🤝 {ab.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(state.factionDirector?.pirateBots || []).length > 0 && (
              <div className="rounded-lg bg-[#091a2a] border border-[#1d3f5e] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                  <span>Estado de Flotas y Capitanes</span>
                  <span className="font-mono-num text-slate-400">
                    {(state.factionDirector?.pirateBots || []).filter((b) =>
                      (b.statusLabel || '').toLowerCase().includes('explorando')
                    ).length}{' '}
                    en otros mares
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {(state.factionDirector?.pirateBots || []).slice(0, 6).map((bot) => (
                    <div
                      key={bot.id}
                      className="rounded border border-[#183652] bg-[#071422] px-2 py-1 text-[10px] leading-snug"
                    >
                      <div className="font-bold text-slate-100 truncate">{bot.name}</div>
                      <div className="text-slate-400 truncate">
                        {bot.statusLabel || 'Explorando otros mares / patrullando rutas'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Pirate Head Bounties */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
                <Skull className="w-4 h-4" />
                <span>Recompensas por Piratas</span>
              </div>
              <span className="font-mono-num text-[11px] text-slate-300">
                Capturados: {claimedCount}/{state.pirateBounties.length}
              </span>
            </div>

            <div className="space-y-2">
              {state.pirateBounties.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-lg p-3 border ${
                    b.claimed
                      ? 'bg-[#081722] border-emerald-500/40 opacity-75'
                      : b.active
                        ? 'bg-[#1a1f33] border-amber-400'
                        : 'bg-[#0b1f31] border-[#214566]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-amber-200 truncate">{b.name}</div>
                      <div className="text-[11px] text-rose-300 font-semibold">
                        {b.epithet} · Peligro {'★'.repeat(Math.min(6, b.dangerLevel))}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-xs font-extrabold text-amber-300">
                        {b.bountyValue.toLocaleString()} B
                      </div>
                      <div className="font-mono-num text-[10px] text-emerald-300">
                        +{b.rewardOro} Oro · +{b.rewardFame} Fama
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">{b.description}</p>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    {b.claimed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Cabeza Cobrada</span>
                      </span>
                    ) : b.active ? (
                      <span className="text-[11px] font-bold text-amber-300">
                        ¡Objetivo marcado en el minimapa!
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Se busca vivo o hundido</span>
                    )}

                    {!b.claimed && (
                      <button
                        type="button"
                        onClick={() => onHuntBounty(b.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>{b.active ? 'Ir / Reubicar' : 'Rastrear y Cazar'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
