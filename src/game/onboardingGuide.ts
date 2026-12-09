import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import { STORY_MISSION_MAP } from './storyMissions';
import type { PersistentState } from './types';

export interface OnboardingStepDef {
  id: string;
  title: string;
  hint: string;
  actionLabel?: string;
  actionTab?: 'islands' | 'craft' | 'crew' | 'story';
}

export interface ContextualLazyHint {
  id: string;
  title: string;
  text: string;
}

const PROGRESSIVE_STEPS: OnboardingStepDef[] = [
  {
    id: 'step_helm',
    title: '1. Zarpa y toma el Timón',
    hint: 'Usa WASD o el Joystick y pulsa [Timón / F] en tu balsa para navegar rumbo a la flecha cian.',
  },
  {
    id: 'step_mission1',
    title: '2. Primer Combate · Boya',
    hint: 'Sigue la señal cian a "La Boya de los Nombres" y derrota 3 enemigos con [Atacar / Espacio].',
    actionLabel: 'Historia',
    actionTab: 'story',
  },
  {
    id: 'step_island',
    title: '3. Pisa tierra y construye',
    hint: 'Desembarca en una isla cercana y abre [Menú → Islas] para levantar un Refugio o Pueblo.',
    actionLabel: 'Islas',
    actionTab: 'islands',
  },
  {
    id: 'step_newspaper',
    title: '4. Prensa, Antenas y Alianzas',
    hint: 'Lee "El Correo" para ver recompensas o filtraciones, destruye antenas enemigas en <4s y decide alianzas pirata.',
  },
];

const milestoneHintCache = new TtlLruCache<string, boolean>(64, 180_000);

export function getActiveOnboardingStep(state: PersistentState): {
  step: OnboardingStepDef;
  stepIndex: number;
  activeMissionTitle: string | null;
  activeMissionProgressText: string | null;
} {
  return safeSubsystemRun(
    {
      step: PROGRESSIVE_STEPS[0],
      stepIndex: 0,
      activeMissionTitle: null,
      activeMissionProgressText: null,
    },
    () => {
      const idx = Math.min(PROGRESSIVE_STEPS.length - 1, Math.max(0, state.tutorialStep || 0));
      const activeProg = state.storyMissions.find(
        (m) => m.status === 'active' || m.status === 'decision_pending'
      );
      const activeDef = activeProg ? STORY_MISSION_MAP[activeProg.id] : null;
      return {
        step: PROGRESSIVE_STEPS[idx],
        stepIndex: idx,
        activeMissionTitle: activeDef?.title || null,
        activeMissionProgressText:
          activeDef && activeProg ? `${activeProg.progress}/${activeProg.target}` : null,
      };
    }
  );
}

/**
 * Emits non-saturating lazy contextual hints ONLY once per milestone in the current session,
 * avoiding modal/HUD spam during the first minute.
 */
export function pollContextualLazyHint(
  state: PersistentState,
  flags: {
    nearMonolithWithoutRobina?: boolean;
    antennaCountdownActive?: boolean;
    hasCensoredNews?: boolean;
    hasAllianceOffer?: boolean;
    roomConnected?: boolean;
  }
): ContextualLazyHint | null {
  return safeSubsystemRun<ContextualLazyHint | null>(null, () => {
    if (state.elapsedSeconds < 12) return null;

    const candidates: Array<{ when: boolean; hint: ContextualLazyHint }> = [
      {
        when: Boolean(flags.antennaCountdownActive),
        hint: {
          id: 'hint_antenna_4s',
          title: '📡 Antena en Cuenta Regresiva',
          text: 'Tienes 4 segundos para destruir la antena roja de la isla antes de que alerte a los refuerzos.',
        },
      },
      {
        when: Boolean(flags.nearMonolithWithoutRobina),
        hint: {
          id: 'hint_robina_monolith',
          title: '📜 Monolito Sellado',
          text: 'Solo Robina puede leer Monolitos Antiguos. Avanza hasta Bastión del Juicio (Acto VI) para reclutarla.',
        },
      },
      {
        when: Boolean(flags.hasAllianceOffer),
        hint: {
          id: 'hint_alliance_offer',
          title: '🏴‍☠️ Pacto Pirata',
          text: 'Un capitán Supernova o Emperador propone alianza. Puedes Aceptar o Rechazar sin pausar tu rumbo.',
        },
      },
      {
        when: Boolean(flags.hasCensoredNews) && (state.dayCount >= 2 || state.bounty > 0),
        hint: {
          id: 'hint_black_market_news',
          title: '🕵️ Censura en El Correo',
          text: 'La Marina ocultó datos en El Correo. Si tienes Oro, puedes comprar la filtración en el Mercado Negro.',
        },
      },
      {
        when: Boolean(flags.roomConnected),
        hint: {
          id: 'hint_room_sync',
          title: '🌐 Sala Activa',
          text: 'El mundo sigue en vivo al abrir paneles (Barrera de Bartolomé te protege). Las frutas raras se sincronizan con la sala.',
        },
      },
    ];

    for (const c of candidates) {
      if (!c.when) continue;
      if (milestoneHintCache.get(c.hint.id)) continue;
      milestoneHintCache.set(c.hint.id, true);
      return c.hint;
    }
    return null;
  });
}

export function resetOnboardingHintsCache(): void {
  milestoneHintCache.clear();
}
