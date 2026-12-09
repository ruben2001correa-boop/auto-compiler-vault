import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import type { NewsArticle, PersistentState } from './types';

/**
 * Internal module identifier (`hemoNetwork`): covert shadow network whose
 * player-facing name is ALWAYS "Red de Información" (never expose internal code name).
 * Operates ruthlessly and calculatingly to destabilize the highest-ranked powers
 * of the sea (#1 Rey Pirata, #2–#5 Emperadores, and high-bounty captains).
 */
export interface HemoDirectiveResult {
  triggered: boolean;
  bountyIncrease: number;
  threatIncrease: number;
  newsArticle?: NewsArticle;
  toastText?: string;
}

const directiveCooldownCache = new TtlLruCache<string, number>(24, 180_000);

export function evaluateHemoNetwork(
  state: PersistentState,
  opts: {
    playerRank: number | null;
    inSafeZone: boolean;
  }
): HemoDirectiveResult {
  return safeSubsystemRun<HemoDirectiveResult>(
    { triggered: false, bountyIncrease: 0, threatIncrease: 0 },
    () => {
      if (!state.hemoDirective) {
        state.hemoDirective = {
          pressure: 0,
          lastDirectiveDay: 0,
          targetName: '',
        };
      }

      // Gentle onboarding protection: do not target rookies in Days 1–2
      if (state.dayCount <= 2 || state.elapsedSeconds < 160 || opts.inSafeZone) {
        return { triggered: false, bountyIncrease: 0, threatIncrease: 0 };
      }

      const lastDay = state.hemoDirective.lastDirectiveDay || 0;
      if (state.dayCount - lastDay < 2) {
        return { triggered: false, bountyIncrease: 0, threatIncrease: 0 };
      }

      const cooldownKey = `${state.playerProfile.id}_${state.dayCount}`;
      if (directiveCooldownCache.get(cooldownKey)) {
        return { triggered: false, bountyIncrease: 0, threatIncrease: 0 };
      }

      const isTopTierPlayer =
        (typeof opts.playerRank === 'number' && opts.playerRank >= 1 && opts.playerRank <= 5) ||
        state.bounty >= 60_000_000 ||
        state.level >= 18;

      const bots = state.factionDirector?.pirateBots || [];
      const topBot = [...bots]
        .filter((b) => b.tier === 'rey_pirata' || b.tier === 'emperador')
        .sort((a, b) => b.bounty - a.bounty)[0];

      if (!isTopTierPlayer && !topBot) {
        return { triggered: false, bountyIncrease: 0, threatIncrease: 0 };
      }

      directiveCooldownCache.set(cooldownKey, Date.now());
      state.hemoDirective.lastDirectiveDay = state.dayCount;

      if (isTopTierPlayer) {
        const bountySpike =
          typeof opts.playerRank === 'number' && opts.playerRank === 1
            ? 8_000_000
            : 4_000_000;
        state.hemoDirective.pressure = Math.min(100, (state.hemoDirective.pressure || 0) + 18);
        state.hemoDirective.targetName = state.playerProfile.name || 'Capitán';
        state.bounty = (state.bounty || 0) + bountySpike;
        state.marineThreat = Math.min(100, (state.marineThreat || 10) + 10);

        const rankTag =
          opts.playerRank === 1
            ? 'Rey Pirata'
            : typeof opts.playerRank === 'number' && opts.playerRank <= 5
              ? 'Emperador del Mar'
              : 'Potencia en Ascenso';

        const newsArticle: NewsArticle = {
          id: `red_info_${state.dayCount}_${Date.now().toString(36)}`,
          category: 'PELIGRO',
          headline: `🕶️ Red de Información fija objetivo sobre ${state.hemoDirective.targetName} (${rankTag})`,
          body: `Informantes encubiertos de la Red de Información filtraron rutas y coordenadas para quebrar la hegemonía de ${state.hemoDirective.targetName}, elevando su cartel en +${(
            bountySpike / 1_000_000
          ).toFixed(0)}M B.`,
          day: state.dayCount,
          isPublic: true,
        };

        return {
          triggered: true,
          bountyIncrease: bountySpike,
          threatIncrease: 10,
          newsArticle,
          toastText: `🕶️ Red de Información puso tu cabeza en la mira de los grandes poderes (+${(
            bountySpike / 1_000_000
          ).toFixed(0)}M B)`,
        };
      }

      // Target dominant Emperor / Pirate King NPC bot publicly via Red de Información
      if (topBot) {
        topBot.bounty += 65_000_000;
        topBot.onePieceProgress = Math.max(0, topBot.onePieceProgress - 2);
        topBot.statusLabel = 'Saboteado por Red de Información';
        state.hemoDirective.targetName = topBot.name;
        state.hemoDirective.pressure = Math.min(100, (state.hemoDirective.pressure || 0) + 10);

        const newsArticle: NewsArticle = {
          id: `red_info_bot_${state.dayCount}_${topBot.id}`,
          category: 'MUNDO',
          headline: `🕶️ Red de Información sabotea suministros de ${topBot.name}`,
          body: `Operadores anónimos de la Red de Información filtraron la ruta de ${topBot.name} buscando derribar a los pilares de la cima del mar.`,
          day: state.dayCount,
          isPublic: true,
        };

        return {
          triggered: true,
          bountyIncrease: 0,
          threatIncrease: 0,
          newsArticle,
        };
      }

      return { triggered: false, bountyIncrease: 0, threatIncrease: 0 };
    }
  );
}
