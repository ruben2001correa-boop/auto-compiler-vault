export type LoadingTransitionPhase = 'idle' | 'starting' | 'loading' | 'finalizing';

export type LoadingTransitionKind =
  | 'multiplayer_join'
  | 'enter_zone'
  | 'enter_interior'
  | 'exit_instance';

export interface LoadingTransitionState {
  active: boolean;
  seq: number;
  phase: LoadingTransitionPhase;
  kind: LoadingTransitionKind;
  title: string;
  subtitle: string;
  progress: number;
  startedAt: number;
}

export const INITIAL_LOADING_TRANSITION: LoadingTransitionState = {
  active: false,
  seq: 0,
  phase: 'idle',
  kind: 'enter_zone',
  title: '',
  subtitle: '',
  progress: 0,
  startedAt: 0,
};

export function getTransitionPhaseLabel(
  phase: LoadingTransitionPhase,
  kind: LoadingTransitionKind
): string {
  if (phase === 'starting') {
    return kind === 'multiplayer_join'
      ? 'Fase 1/3 · Enlazando sala multijugador...'
      : kind === 'exit_instance'
        ? 'Fase 1/3 · Preparando regreso al océano...'
        : 'Fase 1/3 · Preparando transición de zona...';
  }
  if (phase === 'loading') {
    return kind === 'multiplayer_join'
      ? 'Fase 2/3 · Sincronizando semilla, islas y flota...'
      : kind === 'enter_interior'
        ? 'Fase 2/3 · Cargando mobiliario e interior...'
        : kind === 'exit_instance'
          ? 'Fase 2/3 · Restaurando mapa base y entidades...'
          : 'Fase 2/3 · Montando distrito, puestos y habitantes...';
  }
  if (phase === 'finalizing') {
    return 'Fase 3/3 · Ajustando cámara y cerrando limpieza...';
  }
  return '';
}

export function waitNextAnimationFrame(signal?: { cancelled: boolean }): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || signal?.cancelled) {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => resolve());
  });
}

export async function waitDoubleAnimationFrame(signal?: { cancelled: boolean }): Promise<void> {
  await waitNextAnimationFrame(signal);
  if (!signal?.cancelled) {
    await waitNextAnimationFrame(signal);
  }
}
