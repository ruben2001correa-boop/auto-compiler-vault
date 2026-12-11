/**
 * MOTOR DE ENTRENAMIENTO LOCAL INCREMENTAL CON CUOTA ESTRICTA DE ESPACIO
 * (src/server/titanLocalTrainer.ts)
 *
 * Ejecuta ciclos asíncronos no bloqueantes sobre:
 *   - Conversaciones guardadas de TITÁN (excluyendo sesiones de ONE PICE)
 *   - Caché local de búsquedas de TITÁN
 *   - Historial de decisiones/reglas de TITÁN
 *
 * Construye un índice local compacto y pesos adaptativos en `<storageDir>/training/`
 * respetando de forma estricta:
 *   1) La cuota asignada en MB/GB (`quotaMb`).
 *   2) El espacio libre real en la unidad o almacenamiento externo (`freeDeviceBytes`).
 * Nunca bloquea el chat ni excede el tope configurado.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { TitanExternalStorageController } from './titanExternalStorage.ts';

export type TitanTrainingStateStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'quota-reached'
  | 'error';

export interface TitanLocalKnowledgeEntry {
  id: string;
  sourceKind: 'session' | 'cache' | 'decision';
  topic: string;
  summary: string;
  tokens: string[];
  weight: number;
  updatedAt: string;
}

export interface TitanLocalTrainingSnapshot {
  status: TitanTrainingStateStatus;
  progressPercent: number;
  processedItems: number;
  totalItems: number;
  indexedEntriesCount: number;
  vocabularySize: number;
  quotaMb: number;
  quotaBytes: number;
  effectiveCapBytes: number;
  usedTrainingBytes: number;
  usedTotalStorageBytes: number;
  freeDeviceBytes: number | null;
  storageDir: string;
  currentStage: string;
  startedAt?: string;
  finishedAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface TitanTrainingExtraSample {
  id: string;
  sourceKind: 'session' | 'cache' | 'decision';
  topic: string;
  text: string;
  weight?: number;
}

export interface TitanLocalTrainerOptions {
  storageController: TitanExternalStorageController;
  baseCwd?: string;
  safetyReserveBytes?: number;
  extraSamplesProvider?: () => TitanTrainingExtraSample[];
}

const DEFAULT_SAFETY_RESERVE_BYTES = 16 * 1024 * 1024; // 16 MB de resguardo mínimo en unidad
const STOPWORDS_ES = new Set([
  'para',
  'como',
  'sobre',
  'este',
  'esta',
  'estos',
  'estas',
  'donde',
  'cuando',
  'quien',
  'cual',
  'porque',
  'pero',
  'entre',
  'desde',
  'hasta',
  'tiene',
  'tener',
  'hacer',
  'puede',
  'solo',
  'muy',
  'todo',
  'toda',
  'algo',
  'nada',
  'aqui',
  'ahora',
  'bueno',
  'hola',
  'titan',
]);

function normalizeTokenText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractCompactTokens(raw: string, maxTokens = 14): string[] {
  const words = normalizeTokenText(raw)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS_ES.has(w));
  const counts = new Map<string, number>();
  for (const word of words) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTokens)
    .map(([word]) => word);
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

function measureDirSize(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
  } catch {
    return total;
  }
  return total;
}

export function createTitanLocalTrainer(options: TitanLocalTrainerOptions) {
  const storageController = options.storageController;
  const baseCwd = options.baseCwd ?? process.cwd();
  const safetyReserveBytes = options.safetyReserveBytes ?? DEFAULT_SAFETY_RESERVE_BYTES;

  let stopRequested = false;
  let activeRunPromise: Promise<TitanLocalTrainingSnapshot> | null = null;
  let inMemoryIndex: TitanLocalKnowledgeEntry[] = [];

  const initialCfg = storageController.getConfig();
  const initialQuotaBytes = initialCfg.trainingQuotaMb * 1024 * 1024;
  let statusSnapshot: TitanLocalTrainingSnapshot = {
    status: 'idle',
    progressPercent: 0,
    processedItems: 0,
    totalItems: 0,
    indexedEntriesCount: 0,
    vocabularySize: 0,
    quotaMb: initialCfg.trainingQuotaMb,
    quotaBytes: initialQuotaBytes,
    effectiveCapBytes: initialQuotaBytes,
    usedTrainingBytes: 0,
    usedTotalStorageBytes: 0,
    freeDeviceBytes: null,
    storageDir: initialCfg.resolvedStorageDir,
    currentStage: 'Listo para iniciar ciclo incremental',
    updatedAt: new Date().toISOString(),
  };

  function getIndexAndCheckpointPaths() {
    const { trainingDir } = storageController.getSubdirs();
    return {
      trainingDir,
      indexFile: path.join(trainingDir, 'titan-local-knowledge-index.json'),
      checkpointFile: path.join(trainingDir, 'titan-training-checkpoint.json'),
    };
  }

  function loadPersistedIndexIfAvailable() {
    const { indexFile, checkpointFile, trainingDir } = getIndexAndCheckpointPaths();
    try {
      if (fs.existsSync(indexFile)) {
        const parsed = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as {
          entries?: TitanLocalKnowledgeEntry[];
        };
        if (Array.isArray(parsed.entries)) {
          inMemoryIndex = parsed.entries;
        }
      }
      if (fs.existsSync(checkpointFile)) {
        const saved = JSON.parse(
          fs.readFileSync(checkpointFile, 'utf8')
        ) as Partial<TitanLocalTrainingSnapshot>;
        statusSnapshot = {
          ...statusSnapshot,
          ...saved,
          status: saved.status === 'running' ? 'paused' : (saved.status ?? 'idle'),
          usedTrainingBytes: measureDirSize(trainingDir),
        };
      }
    } catch {
      // Mantiene estado limpio si falla lectura
    }
  }

  loadPersistedIndexIfAvailable();

  function collectTrainingSamples(): TitanTrainingExtraSample[] {
    const samples: TitanTrainingExtraSample[] = [];
    const seenIds = new Set<string>();
    const pushSample = (sample: TitanTrainingExtraSample) => {
      if (!sample.text.trim() || seenIds.has(sample.id)) return;
      seenIds.add(sample.id);
      samples.push(sample);
    };

    // 1) Sesiones guardadas de TITÁN (estrictamente excluyendo One Pice)
    for (const sess of storageController.listTitanSavedSessions(40)) {
      if (/one[-_ ]?pice/i.test(sess.sessionId)) continue;
      for (let i = 0; i < sess.turns.length; i += 1) {
        const turn = sess.turns[i];
        if (!turn.text || turn.text.trim().length < 8) continue;
        pushSample({
          id: `sess:${sess.sessionId}:${i}`,
          sourceKind: 'session',
          topic: sess.sessionId,
          text: turn.text.trim().slice(0, 520),
          weight: turn.role === 'assistant' ? 0.9 : 1,
        });
      }
    }

    // 2) Caché local de búsquedas (solo entradas válidas con evidencia, nunca fallos offline)
    const { cacheDir, stateDir } = storageController.getSubdirs();
    const cacheCandidates = [
      path.join(cacheDir, 'search-cache.json'),
      path.resolve(baseCwd, '.titan-lab', 'search-cache.json'),
    ];
    for (const cachePath of cacheCandidates) {
      if (!fs.existsSync(cachePath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as {
          entries?: Array<{
            normalizedKey?: string;
            query?: string;
            summary?: string;
          }>;
        };
        if (Array.isArray(parsed.entries)) {
          for (const entry of parsed.entries.slice(0, 64)) {
            if (!entry.summary || entry.summary.trim().length < 12) continue;
            pushSample({
              id: `cache:${entry.normalizedKey || entry.query || samples.length}`,
              sourceKind: 'cache',
              topic: (entry.query || 'consulta').slice(0, 90),
              text: entry.summary.trim().slice(0, 520),
              weight: 1.25,
            });
          }
        }
      } catch {
        // Omite archivo ilegible
      }
    }

    // 3) Historial de decisiones/reglas de TITÁN
    const decisionCandidates = [
      path.join(stateDir, 'decisions.json'),
      path.resolve(baseCwd, '.titan-lab', 'decisions.json'),
    ];
    for (const decPath of decisionCandidates) {
      if (!fs.existsSync(decPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(decPath, 'utf8')) as {
          sessions?: Record<
            string,
            {
              decisions?: Array<{
                id?: string;
                topic?: string;
                decision?: string;
                reason?: string;
              }>;
            }
          >;
        };
        if (parsed.sessions && typeof parsed.sessions === 'object') {
          for (const [sessKey, rec] of Object.entries(parsed.sessions)) {
            if (/one[-_ ]?pice/i.test(sessKey) || !Array.isArray(rec.decisions)) continue;
            for (const dec of rec.decisions.slice(0, 30)) {
              const combined = `${dec.topic ?? ''}: ${dec.decision ?? ''} (${dec.reason ?? ''})`.trim();
              if (combined.length < 10) continue;
              pushSample({
                id: `dec:${sessKey}:${dec.id ?? samples.length}`,
                sourceKind: 'decision',
                topic: (dec.topic || 'criterio').slice(0, 80),
                text: combined.slice(0, 420),
                weight: 1.15,
              });
            }
          }
        }
      } catch {
        // Omite archivo ilegible
      }
    }

    if (typeof options.extraSamplesProvider === 'function') {
      for (const extra of options.extraSamplesProvider()) {
        pushSample(extra);
      }
    }

    return samples;
  }

  function refreshQuotaMetricsInSnapshot() {
    const cfg = storageController.getConfig();
    const inspection = storageController.inspectStorage(cfg.resolvedStorageDir);
    const quotaBytes = cfg.trainingQuotaMb * 1024 * 1024;
    const diskAllowance =
      inspection.freeDeviceBytes !== null
        ? Math.max(0, inspection.freeDeviceBytes - Math.min(safetyReserveBytes, Math.floor(inspection.freeDeviceBytes * 0.1)))
        : quotaBytes;
    const effectiveCapBytes = Math.min(quotaBytes, diskAllowance + inspection.usedTrainingBytes);

    statusSnapshot = {
      ...statusSnapshot,
      quotaMb: cfg.trainingQuotaMb,
      quotaBytes,
      effectiveCapBytes,
      usedTrainingBytes: inspection.usedTrainingBytes,
      usedTotalStorageBytes: inspection.usedByTitanBytes,
      freeDeviceBytes: inspection.freeDeviceBytes,
      storageDir: cfg.resolvedStorageDir,
    };
  }

  async function runTrainingCycle(overrideQuotaMb?: number): Promise<TitanLocalTrainingSnapshot> {
    if (typeof overrideQuotaMb === 'number' && overrideQuotaMb > 0) {
      storageController.updateConfig({ trainingQuotaMb: overrideQuotaMb });
    }

    stopRequested = false;
    const cfg = storageController.getConfig();
    const inspection = storageController.inspectStorage(cfg.resolvedStorageDir);

    if (!inspection.writable) {
      statusSnapshot = {
        ...statusSnapshot,
        status: 'error',
        lastError:
          inspection.validationError ||
          'El directorio configurado no tiene permisos de escritura.',
        currentStage: 'Error de escritura en almacenamiento',
        updatedAt: new Date().toISOString(),
      };
      return getStatus();
    }

    const quotaBytes = cfg.trainingQuotaMb * 1024 * 1024;
    const reserve =
      inspection.freeDeviceBytes !== null
        ? Math.min(safetyReserveBytes, Math.floor(inspection.freeDeviceBytes * 0.1))
        : 0;
    const freeAllowance =
      inspection.freeDeviceBytes !== null
        ? Math.max(0, inspection.freeDeviceBytes - reserve)
        : quotaBytes;
    const effectiveCapBytes = Math.min(quotaBytes, freeAllowance + inspection.usedTrainingBytes);

    const { trainingDir, indexFile, checkpointFile } = getIndexAndCheckpointPaths();
    fs.mkdirSync(trainingDir, { recursive: true });

    const samples = collectTrainingSamples();
    const startedAt = new Date().toISOString();

    statusSnapshot = {
      status: 'running',
      progressPercent: 0,
      processedItems: 0,
      totalItems: samples.length,
      indexedEntriesCount: inMemoryIndex.length,
      vocabularySize: 0,
      quotaMb: cfg.trainingQuotaMb,
      quotaBytes,
      effectiveCapBytes,
      usedTrainingBytes: measureDirSize(trainingDir),
      usedTotalStorageBytes: inspection.usedByTitanBytes,
      freeDeviceBytes: inspection.freeDeviceBytes,
      storageDir: cfg.resolvedStorageDir,
      currentStage: 'Recolectando sesiones, caché y criterios',
      startedAt,
      updatedAt: startedAt,
    };

    const nextEntriesById = new Map<string, TitanLocalKnowledgeEntry>();
    for (const existing of inMemoryIndex) {
      nextEntriesById.set(existing.id, existing);
    }
    const vocab = new Set<string>();
    for (const existing of inMemoryIndex) {
      for (const tok of existing.tokens) vocab.add(tok);
    }

    const checkpointReserveBytes = 2048; // Reserva para checkpoint JSON
    let quotaHit = false;

    for (let i = 0; i < samples.length; i += 1) {
      if (stopRequested) {
        break;
      }

      const sample = samples[i];
      const tokens = extractCompactTokens(`${sample.topic} ${sample.text}`);
      for (const tok of tokens) vocab.add(tok);

      const candidateEntry: TitanLocalKnowledgeEntry = {
        id: sample.id,
        sourceKind: sample.sourceKind,
        topic: sample.topic,
        summary: sample.text.slice(0, 360),
        tokens,
        weight: sample.weight ?? 1,
        updatedAt: new Date().toISOString(),
      };
      nextEntriesById.set(sample.id, candidateEntry);

      // Evalúa el tamaño serializado proyectado ANTES de escribir para nunca exceder cuota ni disco libre
      if (i % 4 === 0 || i === samples.length - 1) {
        const candidateList = Array.from(nextEntriesById.values());
        const serializedIndex = JSON.stringify({
          version: 1,
          updatedAt: new Date().toISOString(),
          entries: candidateList,
        });
        const projectedBytes = Buffer.byteLength(serializedIndex, 'utf8') + checkpointReserveBytes;

        if (projectedBytes > effectiveCapBytes) {
          // Elimina la entrada recién añadida si excedió el tope y recorta para caber
          nextEntriesById.delete(sample.id);
          while (nextEntriesById.size > 0) {
            const firstKey = nextEntriesById.keys().next().value;
            const trimmedList = Array.from(nextEntriesById.values());
            const trimmedSize =
              Buffer.byteLength(JSON.stringify({ version: 1, entries: trimmedList }), 'utf8') +
              checkpointReserveBytes;
            if (trimmedSize <= effectiveCapBytes) break;
            if (firstKey) nextEntriesById.delete(firstKey);
          }
          quotaHit = true;
          statusSnapshot.processedItems = i;
          statusSnapshot.progressPercent =
            samples.length > 0 ? Math.min(99, Math.round((i / samples.length) * 100)) : 100;
          statusSnapshot.currentStage = 'Cuota de almacenamiento alcanzada sin exceder límite';
          break;
        }

        statusSnapshot.processedItems = i + 1;
        statusSnapshot.indexedEntriesCount = candidateList.length;
        statusSnapshot.vocabularySize = vocab.size;
        statusSnapshot.progressPercent =
          samples.length > 0 ? Math.round(((i + 1) / samples.length) * 100) : 100;
        statusSnapshot.currentStage = `Indexando muestra ${i + 1} de ${samples.length}`;
        statusSnapshot.updatedAt = new Date().toISOString();
      }

      if (i % 3 === 2) {
        await yieldEventLoop();
      }
    }

    const finalEntries = Array.from(nextEntriesById.values());
    inMemoryIndex = finalEntries;

    const indexPayload = JSON.stringify(
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        entries: finalEntries,
      },
      null,
      2
    );
    const indexBytes = Buffer.byteLength(indexPayload, 'utf8');

    // Comprobación final de cuota antes de escribir en disco
    let finalList = finalEntries;
    let finalPayload = indexPayload;
    if (indexBytes + checkpointReserveBytes > effectiveCapBytes) {
      quotaHit = true;
      const mutable = [...finalEntries];
      while (mutable.length > 0) {
        const candidateJson = JSON.stringify({ version: 1, entries: mutable });
        if (Buffer.byteLength(candidateJson, 'utf8') + checkpointReserveBytes <= effectiveCapBytes) {
          finalPayload = candidateJson;
          break;
        }
        mutable.pop();
      }
      if (mutable.length === 0) {
        finalPayload = JSON.stringify({ version: 1, entries: [] });
      }
      finalList = mutable;
      inMemoryIndex = finalList;
    }

    try {
      const tmpIndex = `${indexFile}.tmp`;
      fs.writeFileSync(tmpIndex, finalPayload, 'utf8');
      fs.renameSync(tmpIndex, indexFile);
    } catch (err) {
      statusSnapshot = {
        ...statusSnapshot,
        status: 'error',
        lastError: err instanceof Error ? err.message : 'No se pudo escribir el índice entrenado.',
        updatedAt: new Date().toISOString(),
      };
      return getStatus();
    }

    const finishedAt = new Date().toISOString();
    const finalStatus: TitanTrainingStateStatus = stopRequested
      ? 'paused'
      : quotaHit
        ? 'quota-reached'
        : 'completed';

    const postWriteTrainingBytes = measureDirSize(trainingDir);
    const postInspection = storageController.inspectStorage(cfg.resolvedStorageDir);

    statusSnapshot = {
      status: finalStatus,
      progressPercent: finalStatus === 'completed' ? 100 : statusSnapshot.progressPercent,
      processedItems: stopRequested ? statusSnapshot.processedItems : quotaHit ? statusSnapshot.processedItems : samples.length,
      totalItems: samples.length,
      indexedEntriesCount: finalList.length,
      vocabularySize: vocab.size,
      quotaMb: cfg.trainingQuotaMb,
      quotaBytes,
      effectiveCapBytes,
      usedTrainingBytes: postWriteTrainingBytes,
      usedTotalStorageBytes: postInspection.usedByTitanBytes,
      freeDeviceBytes: postInspection.freeDeviceBytes,
      storageDir: cfg.resolvedStorageDir,
      currentStage:
        finalStatus === 'paused'
          ? 'Ciclo pausado por el usuario'
          : finalStatus === 'quota-reached'
            ? 'Detenido exactamente en el límite de cuota asignada'
            : samples.length === 0
              ? 'Completado (aún sin muestras nuevas en el almacenamiento)'
              : `Completado: ${finalList.length} registros indexados`,
      startedAt,
      finishedAt,
      updatedAt: finishedAt,
    };

    try {
      const checkpointJson = JSON.stringify(statusSnapshot, null, 2);
      if (postWriteTrainingBytes + Buffer.byteLength(checkpointJson, 'utf8') <= effectiveCapBytes + checkpointReserveBytes) {
        fs.writeFileSync(checkpointFile, checkpointJson, 'utf8');
        statusSnapshot.usedTrainingBytes = measureDirSize(trainingDir);
      }
    } catch {
      // Checkpoint opcional si alcanza justo el borde de la cuota
    }

    return getStatus();
  }

  function startTraining(overrideQuotaMb?: number): {
    started: boolean;
    alreadyRunning: boolean;
    status: TitanLocalTrainingSnapshot;
  } {
    if (activeRunPromise && statusSnapshot.status === 'running') {
      return { started: false, alreadyRunning: true, status: getStatus() };
    }
    activeRunPromise = runTrainingCycle(overrideQuotaMb).finally(() => {
      activeRunPromise = null;
    });
    return { started: true, alreadyRunning: false, status: getStatus() };
  }

  function stopTraining(): TitanLocalTrainingSnapshot {
    stopRequested = true;
    if (statusSnapshot.status === 'running') {
      statusSnapshot = {
        ...statusSnapshot,
        status: 'paused',
        currentStage: 'Deteniendo ciclo de entrenamiento...',
        updatedAt: new Date().toISOString(),
      };
    }
    return getStatus();
  }

  async function waitForCurrentRun(): Promise<TitanLocalTrainingSnapshot> {
    if (activeRunPromise) {
      return activeRunPromise;
    }
    return getStatus();
  }

  function getStatus(): TitanLocalTrainingSnapshot {
    if (statusSnapshot.status !== 'running') {
      refreshQuotaMetricsInSnapshot();
    }
    return { ...statusSnapshot };
  }

  function queryLocalTrainedHints(query: string, limit = 2): string[] {
    if (inMemoryIndex.length === 0) return [];
    const queryTokens = extractCompactTokens(query, 8);
    if (queryTokens.length === 0) return [];

    const scored: Array<{ entry: TitanLocalKnowledgeEntry; score: number }> = [];
    for (const entry of inMemoryIndex) {
      let overlap = 0;
      for (const qt of queryTokens) {
        if (entry.tokens.includes(qt)) overlap += 1;
      }
      if (overlap === 0) continue;
      const score = overlap * entry.weight;
      if (score >= 1.15) {
        scored.push({ entry, score });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => item.entry.summary);
  }

  return {
    startTraining,
    stopTraining,
    waitForCurrentRun,
    getStatus,
    queryLocalTrainedHints,
  };
}

export type TitanLocalTrainer = ReturnType<typeof createTitanLocalTrainer>;
