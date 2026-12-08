import type {
  LeaderboardEntry,
  NewsArticle,
  OnePieceChampionRecord,
  PersistentState,
} from './types';

export interface OnePieceEvaluationResult {
  newlyCrowned: OnePieceChampionRecord | null;
  playerProgressPct: number;
  headlineArticle?: NewsArticle;
  toastText?: string;
}

export function computePlayerOnePieceProgress(state: PersistentState): number {
  const missionDone = state.storyMissions.filter((m) => m.status === 'completed').length;
  const mysteries = (state.discoveredMysteries || []).length;
  const hakiSum =
    (state.haki?.observationLv || 0) +
    (state.haki?.armamentLv || 0) +
    (state.haki?.conquerorLv || 0);
  const raftScore = Math.min(18, state.raft.level * 1.8);
  const raw =
    Math.min(42, missionDone * 2.1) +
    Math.min(22, mysteries * 2.75) +
    Math.min(18, hakiSum * 1.2) +
    raftScore;
  return Math.max(1, Math.min(100, Math.round(raw)));
}

/**
 * Evaluates whether the player or an active Pirate Bot captain has claimed the One Piece
 * (reaching 100% progress + #1 active sea rank), recording historical victory while allowing
 * open-world sailing to continue seamlessly.
 */
export function evaluateOnePieceEndgame(
  state: PersistentState,
  leaderboard: LeaderboardEntry[]
): OnePieceEvaluationResult {
  const playerProgressPct = computePlayerOnePieceProgress(state);
  if (state.onePieceWinner) {
    return {
      newlyCrowned: null,
      playerProgressPct,
    };
  }

  const playerTopRank = leaderboard.length > 0 && leaderboard[0].id === state.playerProfile.id;
  const storyFinished = state.storyMissions.some(
    (m) => m.id === 'm7_alianza_revolucionaria' && m.status === 'completed'
  );

  // Player wins One Piece when reaching >= 95% progress + story finale + #1 rank (or 100% progress + 8 mysteries)
  if (
    (playerProgressPct >= 98 && (playerTopRank || storyFinished)) ||
    (playerProgressPct >= 100 && (state.discoveredMysteries || []).length >= 6)
  ) {
    const champion: OnePieceChampionRecord = {
      winnerId: state.playerProfile.id,
      winnerName: state.playerProfile.name || 'Lufro D. Marea',
      isBot: false,
      day: state.dayCount,
      bounty: state.bounty,
      score: state.playerProfile.maxScore,
      shipClass: state.ancientWeaponAwakened ? 'Navío Ancestral' : 'Buque Rey Pirata',
    };
    state.onePieceWinner = champion;
    state.fame += 1500;
    state.bounty = Math.max(state.bounty, 5_600_000_000);

    const headlineArticle: NewsArticle = {
      id: `onepiece_win_${state.dayCount}`,
      category: 'PORTADA',
      headline: `👑 ¡${champion.winnerName} CONQUISTA EL ONE PIECE Y SE CORONA REY PIRATA!`,
      body: `Tras descifrar los misterios antiguos y superar la memoria de Rogerio D. Oro, ${champion.winnerName} alcanzó la última isla en el Día ${state.dayCount} con ${champion.bounty.toLocaleString()} B. El mundo entra en una nueva era libre.`,
      day: state.dayCount,
      isPublic: true,
    };
    return {
      newlyCrowned: champion,
      playerProgressPct: 100,
      headlineArticle,
      toastText: `👑 ¡HISTÓRICO! ¡${champion.winnerName} alcanzó el ONE PIECE y es el nuevo REY PIRATA!`,
    };
  }

  // Check if an active non-Roger bot hits 100% One Piece progress first
  const botWinner = (state.factionDirector?.pirateBots || []).find(
    (b) => b.onePieceProgress >= 100
  );
  if (botWinner) {
    const champion: OnePieceChampionRecord = {
      winnerId: botWinner.id,
      winnerName: botWinner.name,
      isBot: true,
      day: state.dayCount,
      bounty: botWinner.bounty,
      score: Math.round(botWinner.power * 250),
      shipClass: 'Flota Emperador',
    };
    state.onePieceWinner = champion;
    const headlineArticle: NewsArticle = {
      id: `onepiece_bot_${botWinner.id}_${state.dayCount}`,
      category: 'PORTADA',
      headline: `⚡ ¡${botWinner.name} (BOT) reclama el One Piece en la carrera del horizonte!`,
      body: `En el Día ${state.dayCount}, ${botWinner.name} alcanzó el 100% de la ruta final. La aventura continúa abierta: aún puedes desafiar su reinado en los mares y superarlo en el ranking.`,
      day: state.dayCount,
      isPublic: true,
    };
    return {
      newlyCrowned: champion,
      playerProgressPct,
      headlineArticle,
      toastText: `⚡ ¡${botWinner.name} (BOT) alcanzó el One Piece! Aún puedes superarlo en el mundo abierto.`,
    };
  }

  return {
    newlyCrowned: null,
    playerProgressPct,
  };
}
