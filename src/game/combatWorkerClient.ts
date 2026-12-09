import { getEnemyFaction } from './entityAi';
import { getIslandFactionControl } from './worldGen';
import type { EnemyEntity, IslandEntity, IslandStructure, PersistentState, WorldBotShipEntity } from './types';
import { isBotFriendlyToPlayer } from './worldBotShips';
import type {
  WorkerBotInput,
  WorkerEnemyInput,
  WorkerSafeZoneInput,
  WorkerTacticsRequest,
  WorkerTacticsResponse,
} from './combatSimWorker';

function encodeFaction(e: EnemyEntity): number {
  const f = getEnemyFaction(e);
  if (f === 'pirate') return 1;
  if (f === 'marina_gov') return 2;
  if (f === 'revolutionary') return 3;
  if (f === 'cross_guild') return 4;
  if (f === 'bounty_hunter') return 5;
  if (f === 'monster') return 6;
  return 0;
}

export class CombatWorkerCoordinator {
  private worker: Worker | null = null;
  private workerFailed = false;
  private seq = 0;
  private inFlight = false;
  private lastDispatchAt = 0;
  private lastResultAt = 0;
  private latestResult: WorkerTacticsResponse | null = null;

  private ensureWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const w = new Worker(new URL('./combatSimWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<WorkerTacticsResponse>) => {
        this.inFlight = false;
        if (ev.data && ev.data.type === 'tactics_result') {
          this.latestResult = ev.data;
          this.lastResultAt = performance.now();
        }
      };
      w.onerror = () => {
        this.inFlight = false;
        this.workerFailed = true;
      };
      this.worker = w;
      return w;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  dispatchIfDue(params: {
    nowMs: number;
    intervalMs: number;
    enemies: EnemyEntity[];
    islands: IslandEntity[];
    friendlySafeDomes: IslandStructure[];
    botShips: WorldBotShipEntity[];
    state: PersistentState;
  }): void {
    const { nowMs, intervalMs, enemies, islands, friendlySafeDomes, botShips, state } = params;
    if (enemies.length < 4 && botShips.length === 0) return;
    if (this.inFlight || nowMs - this.lastDispatchAt < intervalMs) return;

    const w = this.ensureWorker();
    if (!w) return;

    const enemyInputs: WorkerEnemyInput[] = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0) continue;
      enemyInputs.push({
        id: e.id,
        x: e.x,
        y: e.y,
        radius: e.radius,
        factionCode: encodeFaction(e),
        provoked: Boolean(e.provoked),
        isLeviathan: Boolean(e.isLeviathan),
        isGroupAllyEligible: Boolean(e.isBandit || e.isZombie || e.isHacker),
        hasHome:
          typeof e.homeX === 'number' &&
          typeof e.homeY === 'number' &&
          typeof e.territoryRadius === 'number',
        homeX: e.homeX ?? 0,
        homeY: e.homeY ?? 0,
        territoryRadius: e.territoryRadius ?? 0,
      });
    }

    if (enemyInputs.length === 0) return;

    const safeZones: WorkerSafeZoneInput[] = [];
    for (let i = 0; i < islands.length; i++) {
      const isl = islands[i];
      if (getIslandFactionControl(isl) === 'neutral_safe') {
        safeZones.push({ x: isl.x, y: isl.y, radius: isl.radius });
      }
    }
    for (let i = 0; i < friendlySafeDomes.length; i++) {
      const st = friendlySafeDomes[i];
      if (st.hp !== undefined && st.hp <= 0) continue;
      safeZones.push({ x: st.x, y: st.y, radius: 92 });
    }

    const botInputs: WorkerBotInput[] = [];
    for (let i = 0; i < botShips.length; i++) {
      const b = botShips[i];
      if (b.garrisoned) continue;
      const bx = b.onLand && b.landAnchorX !== undefined ? b.landAnchorX : b.x;
      const by = b.onLand && b.landAnchorY !== undefined ? b.landAnchorY : b.y;
      botInputs.push({
        id: b.id,
        x: bx,
        y: by,
        maxRange: b.onLand ? 420 : 350,
        isRevolutionary: Boolean(b.isRevolutionary),
        isFriendly: isBotFriendlyToPlayer(b, state),
        isMerchant: b.personality === 'mercader',
      });
    }

    this.seq += 1;
    this.inFlight = true;
    this.lastDispatchAt = nowMs;

    const req: WorkerTacticsRequest = {
      type: 'compute_tactics',
      seq: this.seq,
      enemies: enemyInputs,
      safeZones,
      bots: botInputs,
      maxRangeMarina: 540,
      maxRangeDefault: 430,
    };
    w.postMessage(req);
  }

  hasFreshResult(nowMs: number, maxAgeMs = 650): boolean {
    return Boolean(this.latestResult && nowMs - this.lastResultAt <= maxAgeMs);
  }

  getRivalTargetId(enemyId: number): number | undefined {
    return this.latestResult?.rivalTargets[enemyId];
  }

  getNearbyAlliesCount(enemyId: number): number | undefined {
    return this.latestResult?.nearbyAllies[enemyId];
  }

  getSeparationDelta(enemyId: number): readonly [number, number] | undefined {
    return this.latestResult?.sepDeltas[enemyId];
  }

  getBotTargetEnemyId(botId: string): number | undefined {
    return this.latestResult?.botTargets[botId];
  }

  getBotTargetsMap(): Record<string, number> | undefined {
    return this.latestResult?.botTargets;
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.inFlight = false;
    this.latestResult = null;
  }
}
