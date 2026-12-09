import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import type {
  AntennaAlertSnapshot,
  EnemyEntity,
  IslandEntity,
  IslandNode,
  PersistentState,
  WeatherType,
} from './types';

export const ANTENNA_COUNTDOWN_SECONDS = 4.0;

export interface AntennaTickResult {
  snapshot: AntennaAlertSnapshot;
  cancelledCleanly?: {
    islandName: string;
    x: number;
    y: number;
  };
  dispatchReinforcements?: {
    islandName: string;
    x: number;
    y: number;
    triggeredByHacker: boolean;
    exposureScore: number;
  };
}

interface ActiveAntennaCountdown {
  islandId: string;
  islandName: string;
  nodeId: string;
  x: number;
  y: number;
  remaining: number;
  total: number;
  exposureScore: number;
  sourceLabel: string;
  triggeredByHacker: boolean;
}

const DEFAULT_SNAPSHOT: AntennaAlertSnapshot = {
  active: false,
  islandId: null,
  islandName: '',
  antennaX: 0,
  antennaY: 0,
  countdownRemaining: 0,
  countdownTotal: ANTENNA_COUNTDOWN_SECONDS,
  exposureScore: 0,
  sourceLabel: '',
  triggeredByHacker: false,
};

/**
 * Imu Hidden Strategist AI & 4-second Antenna Alert System.
 * Imu NEVER spawns as a physical combatant or visible boss avatar; it operates purely
 * through signal exposure scoring, hackers, public bounty notoriety, and island antennas.
 */
export class AntennaAlertDirector {
  private activeCountdown: ActiveAntennaCountdown | null = null;
  private cooldownByIsland = new TtlLruCache<string, number>(64, 65_000);
  private completedNoticeCache = new TtlLruCache<string, boolean>(64, 45_000);
  private lastUiSyncAt = 0;

  reset(): void {
    this.activeCountdown = null;
    this.cooldownByIsland.clear();
    this.completedNoticeCache.clear();
    this.lastUiSyncAt = 0;
  }

  getSnapshot(): AntennaAlertSnapshot {
    if (!this.activeCountdown) return DEFAULT_SNAPSHOT;
    return {
      active: true,
      islandId: this.activeCountdown.islandId,
      islandName: this.activeCountdown.islandName,
      antennaX: this.activeCountdown.x,
      antennaY: this.activeCountdown.y,
      countdownRemaining: Math.max(0, this.activeCountdown.remaining),
      countdownTotal: this.activeCountdown.total,
      exposureScore: this.activeCountdown.exposureScore,
      sourceLabel: this.activeCountdown.sourceLabel,
      triggeredByHacker: this.activeCountdown.triggeredByHacker,
    };
  }

  shouldEmitUi(nowMs: number): boolean {
    if (!this.activeCountdown) return false;
    if (nowMs - this.lastUiSyncAt >= 90) {
      this.lastUiSyncAt = nowMs;
      return true;
    }
    return false;
  }

  notifyAntennaDestroyed(islandId: string, islandName: string, x: number, y: number): boolean {
    if (this.activeCountdown && this.activeCountdown.islandId === islandId) {
      this.activeCountdown = null;
      this.cooldownByIsland.set(islandId, Date.now());
      this.completedNoticeCache.set(`${islandId}_clean`, true);
      return true;
    }
    // Destroyed preemptively before any countdown started
    this.cooldownByIsland.set(islandId, Date.now());
    this.completedNoticeCache.set(`${islandId}_pre_${Math.round(x)}_${Math.round(y)}`, true);
    return false;
  }

  tick(
    dt: number,
    player: { x: number; y: number; inSafeZone: boolean },
    state: PersistentState,
    islands: IslandEntity[],
    enemies: EnemyEntity[],
    weather: WeatherType
  ): AntennaTickResult {
    return safeSubsystemRun<AntennaTickResult>({ snapshot: this.getSnapshot() }, () => {
      if (player.inSafeZone) {
        if (this.activeCountdown) {
          this.activeCountdown = null;
        }
        return { snapshot: this.getSnapshot() };
      }

      // 1) Update existing countdown first
      if (this.activeCountdown) {
        const isl = islands.find((i) => i.id === this.activeCountdown!.islandId);
        const node = isl?.nodes.find((n) => n.id === this.activeCountdown!.nodeId);
        if (!isl || !node || node.depleted) {
          const cancelled = {
            islandName: this.activeCountdown.islandName,
            x: this.activeCountdown.x,
            y: this.activeCountdown.y,
          };
          this.cooldownByIsland.set(this.activeCountdown.islandId, Date.now());
          this.activeCountdown = null;
          return {
            snapshot: this.getSnapshot(),
            cancelledCleanly: cancelled,
          };
        }

        // Player escaped far outside island signal perimeter (> radius + 680)
        const distFromAntenna = Math.hypot(player.x - node.x, player.y - node.y);
        if (distFromAntenna > Math.max(1350, isl.radius + 760) && state.stealthTimer > 0) {
          this.activeCountdown = null;
          return { snapshot: this.getSnapshot() };
        }

        this.activeCountdown.remaining -= dt;
        if (this.activeCountdown.remaining <= 0) {
          const fired = {
            islandName: this.activeCountdown.islandName,
            x: this.activeCountdown.x,
            y: this.activeCountdown.y,
            triggeredByHacker: this.activeCountdown.triggeredByHacker,
            exposureScore: this.activeCountdown.exposureScore,
          };
          this.cooldownByIsland.set(this.activeCountdown.islandId, Date.now());
          this.activeCountdown = null;
          return {
            snapshot: this.getSnapshot(),
            dispatchReinforcements: fired,
          };
        }

        return { snapshot: this.getSnapshot() };
      }

      // 2) Evaluate if player is within an island containing an intact enemy antenna
      let nearestIsland: IslandEntity | null = null;
      let nearestAntenna: IslandNode | null = null;
      let nearestDist = Infinity;

      for (let i = 0; i < islands.length; i++) {
        const isl = islands[i];
        const dIsl = Math.hypot(player.x - isl.x, player.y - isl.y);
        if (dIsl > isl.radius + 320) continue;
        if (this.cooldownByIsland.get(isl.id)) continue;

        for (let j = 0; j < isl.nodes.length; j++) {
          const node = isl.nodes[j];
          if (node.depleted || node.kind !== 'radio_tower' || !node.isEnemyAntenna) continue;
          const dAnt = Math.hypot(player.x - node.x, player.y - node.y);
          if (dAnt < nearestDist) {
            nearestDist = dAnt;
            nearestIsland = isl;
            nearestAntenna = node;
          }
        }
      }

      if (!nearestIsland || !nearestAntenna) {
        return { snapshot: this.getSnapshot() };
      }

      // 3) Visual-first detection before radio/antenna relay:
      // At least one living hostile enemy near the island must visually spot the player inside their
      // observation circle before the 4s antenna countdown begins.
      const weatherStealthFactor = weather === 'niebla' ? 0.65 : weather === 'tormenta' ? 0.78 : 1.0;
      const playerStealthMult = state.stealthTimer > 0 ? 0.45 : 1.0;

      let spottedByEnemy = false;
      let triggeredByHacker = false;
      for (let i = 0; i < enemies.length; i++) {
        const en = enemies[i];
        if (en.hp <= 0 || en.isLeviathan) continue;
        if (en.kind === 'rev_raider' || en.kind === 'rev_commander') continue;
        const dPlayer = Math.hypot(en.x - player.x, en.y - player.y);
        const dAntenna = Math.hypot(en.x - nearestAntenna.x, en.y - nearestAntenna.y);
        if (dAntenna > nearestIsland.radius + 450) continue;

        const isHacker = Boolean(en.isHacker || en.kind.startsWith('hacker_'));
        const enemySight =
          (en.visionRadius || (isHacker ? 380 : 310)) * weatherStealthFactor * playerStealthMult;
        if (dPlayer <= enemySight || (en.provoked && dPlayer <= enemySight * 1.35)) {
          spottedByEnemy = true;
          if (isHacker) triggeredByHacker = true;
        }
      }

      if (!spottedByEnemy) {
        return { snapshot: this.getSnapshot() };
      }

      const publicFameFactor = Math.min(35, Math.round((state.wantedRankTier || 0) * 6 + (state.marineThreat || 0) * 0.18));
      const exposureScore = Math.min(
        100,
        Math.round(
          52 +
            (triggeredByHacker ? 26 : 0) +
            publicFameFactor +
            Math.max(0, 22 - Math.round(nearestDist / 25))
        )
      );

      this.activeCountdown = {
        islandId: nearestIsland.id,
        islandName: nearestIsland.name,
        nodeId: nearestAntenna.id,
        x: nearestAntenna.x,
        y: nearestAntenna.y,
        remaining: ANTENNA_COUNTDOWN_SECONDS,
        total: ANTENNA_COUNTDOWN_SECONDS,
        exposureScore,
        sourceLabel: triggeredByHacker
          ? 'Red de Información · Hacker enlazado'
          : 'Red de Información · Vigía reportando a Antena',
        triggeredByHacker,
      };

      return { snapshot: this.getSnapshot() };
    });
  }
}
