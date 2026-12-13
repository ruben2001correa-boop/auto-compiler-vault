import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createDialogueEngine } from './src/core/dialogueEngine.ts';
import type {
  BatchDialogueOptions,
  CrewRoundtableRequest,
  DialogueRequest,
  SceneCoordinationRequest,
  SubjectType,
  ToolOptionsInput,
} from './src/core/dialogueTypes.ts';
import { sanitizeSessionKey } from './src/core/memoryStore.ts';
import { createTitanSkillRegistry } from './src/core/toolRegistry.ts';
import {
  CHARACTER_PROFILES,
  CREW_MEMBER_IDS,
  ISLAND_NPC_ROLES,
  SHIP_BOT_PERSONALITIES,
} from './src/core/worldKnowledge.ts';
import { createGeminiAdapter, hasExternalModelConfigured } from './src/server/geminiAdapter.ts';
import { createLocalMemoryStore } from './src/server/localMemoryStore.ts';
import {
  createServerTitanMediaAdapters,
  runLocalLoopbackImageAdapter,
  runLocalLoopbackMusicAdapter,
} from './src/server/titanServerMediaAdapters.ts';
import {
  createTitanHttpRpcBridge,
  mountTitanHttpRpcBridge,
} from './src/server/titanHttpRpcBridge.ts';
import {
  runTitanGeneralChat,
  type TitanGeneralChatTurn,
} from './src/server/titanGeneralChat.ts';
import { createCloudflareAdapterFromEnv } from './src/server/titanCloudflareAdapter.ts';
import { createFreeToolCallingAdapterFromEnv } from './src/server/titanFreeToolCallingAdapter.ts';
import { createTitanExternalStorageController } from './src/server/titanExternalStorage.ts';
import { createTitanLocalTrainer } from './src/server/titanLocalTrainer.ts';
import { createTitanSearchService } from './src/server/titanSearchService.ts';
import { createTitanBoardBridge } from './src/titan/titanBoardBridge.ts';
import { createTitanCore } from './src/titan/titanCore.ts';
import {
  createTitanNeuronModerator,
  DEFAULT_FREE_DAILY_REQUEST_LIMIT,
  DEFAULT_FREE_DAILY_TOKEN_LIMIT,
  normalizeNeuronMode,
} from './src/titan/titanNeuronModerator.ts';
import { createTitanSkillPackageManager } from './src/titan/titanSkillPackageManager.ts';
import {
  createLocalMcpHub,
  normalizeMcpProviderId,
  sanitizeProviderErrorMessage,
  type McpLatencyProfile,
  type McpProviderKind,
} from './src/titan/localMcpHub.ts';
import {
  looksLikeApiKeySecret,
  looksLikeModelIdentifierInsteadOfKey,
} from './src/titan/titanFreeLlmModels.ts';
import {
  clearTitanLabRegistry,
  getTitanLabRegistrySnapshot,
  runTitanCoordinationRegressionProbe,
  runTitanLabFollowUp,
  runTitanLabSuite,
} from './src/titan/titanLab.ts';
import type {
  TitanChatAttachmentPayload,
  TitanChatImageAttachmentMetadata,
  TitanConsultOptions,
  TitanDecisionInput,
  TitanDepartmentPlanOptions,
  TitanFunctionId,
  TitanFunctionInputMap,
  TitanProjectCoordinationOptions,
  TitanRouteRequest,
  TitanWorkflowOptions,
} from './src/titan/titanTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

async function startServer() {
  const app = express();

  app.use('/api/titan/skills/import', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.header(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Titan-Client, X-Titan-Channel, X-Requested-With'
    );
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const memoryStore = createLocalMemoryStore(8);
  const dialogueEngine = createDialogueEngine({
    externalModel: createGeminiAdapter(),
    memoryStore,
    enableDefaultTools: true,
    maxHistoryTurns: 8,
    timeoutMs: 6500,
  });
  const serverMediaAdapters = createServerTitanMediaAdapters();
  const titanStorageController = createTitanExternalStorageController({ baseCwd: __dirname });
  const initialStorageCfg = titanStorageController.getConfig();
  const titanNeuronModerator = createTitanNeuronModerator({
    defaultMode: initialStorageCfg.neuronMode,
    dailyLimit: initialStorageCfg.dailyNeuronLimit,
    dailyRequestLimit: DEFAULT_FREE_DAILY_REQUEST_LIMIT,
    dailyTokenLimit: DEFAULT_FREE_DAILY_TOKEN_LIMIT,
    loadState: () => titanStorageController.loadNeuronState(),
    saveState: (nextState) => titanStorageController.saveNeuronState(nextState),
  });
  const titanCloudflareAdapter = createCloudflareAdapterFromEnv();
  const titanFreeToolAdapter = createFreeToolCallingAdapterFromEnv();
  const titanSearchService = createTitanSearchService({
    storageFilePath: path.join(titanStorageController.getSubdirs().cacheDir, 'search-cache.json'),
  });
  const titanLocalMcpHub = createLocalMcpHub({
    autoSyncEnv: true,
    webSearchProvider: async (q, opts) => {
      const res = await titanSearchService.search(q, {
        timeoutMs: Math.min(1650, opts?.timeoutMs ?? 1400),
        allowStaleOnFailure: true,
      });
      return {
        ok: !res.offlineFallback && res.sources.length > 0,
        summary: res.summary,
        sources: res.sources.map((s) => ({ title: s.title, uri: s.uri })),
        offlineFallback: res.offlineFallback,
      };
    },
    storageStatusProvider: () => {
      const cfg = titanStorageController.getConfig();
      const insp = titanStorageController.inspectStorage();
      const tr = titanLocalTrainer?.getStatus();
      return {
        runtimeMode: cfg.runtimeMode,
        writable: insp.writable,
        usedByTitanBytes: insp.usedByTitanBytes,
        usedSessionsBytes: insp.usedSessionsBytes,
        usedCacheBytes: insp.usedCacheBytes,
        usedTrainingBytes: insp.usedTrainingBytes,
        freeDeviceBytes: insp.freeDeviceBytes,
        ...(tr
          ? {
              trainingStatus: tr.status,
              indexedEntriesCount: tr.indexedEntriesCount,
            }
          : {}),
      };
    },
  });
  if (
    titanCloudflareAdapter.isConfigured() &&
    !titanLocalMcpHub.listProviders().some((p) => p.id === 'cloudflare' && p.configured)
  ) {
    const cfInfo = titanCloudflareAdapter.getStatusSummary();
    titanLocalMcpHub.registerProvider({
      id: 'cloudflare',
      name: 'Cloudflare Workers AI Free',
      kind: 'cloudflare',
      endpointUrl: 'https://workers.cloudflare.com/binding/env-ai',
      defaultModel: cfInfo.model,
      latencyProfile: 'fast',
      supportsToolCalling: false,
      preferredCores: ['charla-natural', 'programacion', 'soluciones-errores'],
      priorityOrder: 30,
      source: 'env-auto',
    });
  }
  const titanSkillPackageManager = createTitanSkillPackageManager({
    mcpHub: titanLocalMcpHub,
    loadState: () => titanStorageController.loadSkillPackagesState(),
    saveState: (nextState) => titanStorageController.saveSkillPackagesState(nextState),
    applySettingsCallback: (restored) => {
      titanStorageController.updateConfig({
        ...(restored.runtimeMode ? { runtimeMode: restored.runtimeMode } : {}),
        ...(restored.neuronMode ? { neuronMode: restored.neuronMode } : {}),
        ...(restored.trainingQuotaMb ? { trainingQuotaMb: restored.trainingQuotaMb } : {}),
      });
      if (restored.neuronMode) {
        titanNeuronModerator.setMode(restored.neuronMode);
      }
      if (restored.dailyNeuronLimit) {
        titanNeuronModerator.setDailyLimit(restored.dailyNeuronLimit);
      }
      if (restored.dailyRequestLimit || restored.dailyTokenLimit) {
        titanNeuronModerator.setFreeProviderLimits({
          dailyRequestLimit: restored.dailyRequestLimit,
          dailyTokenLimit: restored.dailyTokenLimit,
        });
      }
    },
  });
  const titanLocalTrainer = createTitanLocalTrainer({
    storageController: titanStorageController,
    baseCwd: __dirname,
  });
  const titanSkillRegistry = createTitanSkillRegistry({
    mcpHub: titanLocalMcpHub,
    usageSummaryProvider: () => titanNeuronModerator.getUsageSummary(),
    freeLlmRuntimeProvider: () => {
      const cfSummary = titanCloudflareAdapter.getStatusSummary();
      const usage = titanNeuronModerator.getUsageSummary();
      return {
        cloudflareConfigured: cfSummary.configured,
        activeCloudflareModel: cfSummary.model,
        neuronMode: usage.mode,
        remainingDailyNeurons: usage.remainingTodayNeurons,
      };
    },
  });
  const titanCore = createTitanCore({
    onePiceEngine: dialogueEngine,
    imageAdapter: serverMediaAdapters.imageAdapter,
    musicAdapter: serverMediaAdapters.musicAdapter,
    mediaTimeoutMs: serverMediaAdapters.timeoutMs,
    searchProvider: titanSearchService.asProvider,
  });
  const titanBoardBridge = createTitanBoardBridge(titanCore, {
    allowRemoteOffload: serverMediaAdapters.allowRemoteOffloadDefault,
  });
  titanCore.attachBoardBridge(titanBoardBridge);
  const titanBridge = createTitanHttpRpcBridge({
    titanCore,
    fallbackBoardSnapshot: () => titanBoardBridge.getSnapshot(),
    mediaAdaptersStatus: {
      imageConfigured: serverMediaAdapters.imageConfigured,
      musicConfigured: serverMediaAdapters.musicConfigured,
    },
  });
  titanCore.setBridgeStatusProvider(() => {
    const tx = titanBridge.getTransmissionSnapshot();
    const sync = titanBridge.getSyncStoreSummary();
    return {
      enabled: true,
      status: 'active',
      nodeId: titanBridge.nodeId,
      channel: titanBridge.channel,
      discoveryEndpoint: '/.well-known/titan-bridge',
      rpcEndpoint: titanBridge.rpcEndpoint,
      rpcRequestsTotal: tx.rpcRequestsTotal,
      rpcSuccessTotal: tx.rpcSuccessTotal,
      rpcErrorsTotal: tx.rpcErrorsTotal,
      externalRpcRequestsTotal: tx.externalRpcRequestsTotal,
      lastExternalClientId: tx.lastExternalClientId,
      lastExternalRpcAt: tx.lastExternalRpcAt,
      bridgeStoreRecordsCount: sync.totalRecords,
      lastSeq: sync.lastSeq,
      detail:
        tx.externalRpcRequestsTotal > 0
          ? `Puente HTTP-RPC activo (${tx.externalRpcRequestsTotal} llamadas externas de ${tx.lastExternalClientId ?? 'cliente ONE PICE'}).`
          : 'Puente HTTP-RPC operativo y listo para recibir llamadas de ONE PICE.',
    };
  });

  function sanitizeToolsOption(rawTools: unknown): ToolOptionsInput | undefined {
    if (!rawTools || typeof rawTools !== 'object') return undefined;
    const t = rawTools as Partial<ToolOptionsInput>;
    return {
      enabled: typeof t.enabled === 'boolean' ? t.enabled : undefined,
      allowedTools: Array.isArray(t.allowedTools)
        ? t.allowedTools.filter((item): item is string => typeof item === 'string').slice(0, 6)
        : undefined,
      note: typeof t.note === 'string' ? t.note : undefined,
    };
  }

  function parseChatRequest(raw: unknown): DialogueRequest {
    const body = (raw ?? {}) as Partial<DialogueRequest>;

    if (typeof body.message !== 'string' || body.message.trim().length === 0) {
      throw new Error('El campo "message" es obligatorio y debe ser un texto no vacío.');
    }

    const validSceneState =
      typeof body.sceneState === 'string' ||
      (body.sceneState !== null && typeof body.sceneState === 'object')
        ? body.sceneState
        : undefined;

    const validAffinity =
      typeof body.affinity === 'number' || typeof body.affinity === 'string'
        ? body.affinity
        : undefined;

    const validSubjectType: SubjectType | undefined =
      body.subjectType === 'crew' ||
      body.subjectType === 'island-npc' ||
      body.subjectType === 'ship-bot' ||
      body.subjectType === 'custom'
        ? body.subjectType
        : undefined;

    return {
      message: body.message,
      botId: typeof body.botId === 'string' ? body.botId : undefined,
      botName: typeof body.botName === 'string' ? body.botName : undefined,
      role: typeof body.role === 'string' ? body.role : undefined,
      tone: typeof body.tone === 'string' ? body.tone : undefined,
      mood: typeof body.mood === 'string' ? body.mood : undefined,
      affinity: validAffinity,
      subjectType: validSubjectType,
      npcRole: typeof body.npcRole === 'string' ? body.npcRole : undefined,
      botPersonality: typeof body.botPersonality === 'string' ? body.botPersonality : undefined,
      botRank: typeof body.botRank === 'string' ? body.botRank : undefined,
      botActivityState:
        typeof body.botActivityState === 'string' ? body.botActivityState : undefined,
      sceneState: validSceneState,
      history: Array.isArray(body.history) ? body.history : undefined,
      sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
      maxHistoryTurns:
        typeof body.maxHistoryTurns === 'number' ? body.maxHistoryTurns : undefined,
      source: typeof body.source === 'string' ? body.source : 'http-client',
      forceFallback: Boolean(body.forceFallback),
      tools: sanitizeToolsOption(body.tools),
    };
  }

  app.get('/api/health', (_req, res) => {
    const availableTools = dialogueEngine.getAvailableTools();
    const externalConfigured = hasExternalModelConfigured();
    const maturity = dialogueEngine.getMaturityReport(externalConfigured);

    res.json({
      ok: maturity.ready,
      floor: 11,
      contractVersion: '11.0',
      memoryEnabled: true,
      worldKnowledgeEnabled: true,
      dynamicStateEnabled: true,
      contextManagerEnabled: true,
      hallucinationGuardEnabled: true,
      multiAgentEnabled: true,
      toolsEnabled: availableTools.length > 0,
      reasoningChainEnabled: true,
      adaptiveLearningEnabled: true,
      systemMaturityEnabled: true,
      autonomousScoutEnabled: true,
      universalSubjectsSupported: ['crew', 'island-npc', 'ship-bot', 'custom'],
      islandNpcRoles: ISLAND_NPC_ROLES,
      shipBotPersonalities: SHIP_BOT_PERSONALITIES,
      availableTools: availableTools.map((t) => t.name),
      crewMembersCount: CREW_MEMBER_IDS.length,
      crewMembers: CREW_MEMBER_IDS,
      catalogCharactersCount: CHARACTER_PROFILES.length,
      externalModelConfigured: externalConfigured,
      mediaAdaptersConfigured: {
        image: serverMediaAdapters.imageConfigured,
        music: serverMediaAdapters.musicConfigured,
      },
      titanEnabled: true,
      departmentPlannerEnabled: true,
      titanFunctions: titanCore.listFunctions().map((fn) => fn.id),
      titanBridge: {
        enabled: true,
        discovery: '/.well-known/titan-bridge',
        rpcEndpoint: titanBridge.rpcEndpoint,
        nodeId: titanBridge.nodeId,
        channel: titanBridge.channel,
        authRequired: titanBridge.authRequired,
        transmission: titanBridge.getTransmissionSnapshot(),
        syncQueue: titanBridge.getSyncStoreSummary(),
      },
      maturity,
    });
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const sanitized = parseChatRequest(req.body);
      const result = await dialogueEngine.replyTo(sanitized);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error interno procesando la charla';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/chat/batch', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        requests?: unknown[];
        options?: BatchDialogueOptions;
      };

      if (!Array.isArray(body.requests) || body.requests.length === 0) {
        res.status(400).json({
          error: 'El campo "requests" debe ser un arreglo no vacío (máximo 8 tareas).',
        });
        return;
      }

      const sanitizedRequests = body.requests.slice(0, 8).map(parseChatRequest);
      const summary = await dialogueEngine.askMany(sanitizedRequests, body.options);
      res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error en lote multi-agente';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/chat/roundtable', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<CrewRoundtableRequest>;

      if (!Array.isArray(body.participants) || body.participants.length === 0) {
        res.status(400).json({
          error: 'El campo "participants" debe incluir al menos un personaje.',
        });
        return;
      }

      if (typeof body.message !== 'string' || body.message.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "message" es obligatorio y no puede estar vacío.',
        });
        return;
      }

      const validSceneState =
        typeof body.sceneState === 'string' ||
        (body.sceneState !== null && typeof body.sceneState === 'object')
          ? body.sceneState
          : undefined;

      const summary = await dialogueEngine.roundtable({
        participants: body.participants.slice(0, 8),
        message: body.message,
        sceneState: validSceneState,
        sessionPrefix: typeof body.sessionPrefix === 'string' ? body.sessionPrefix : undefined,
        source: typeof body.source === 'string' ? body.source : 'http-roundtable',
        forceFallback: Boolean(body.forceFallback),
        tools: sanitizeToolsOption(body.tools),
        concurrencyLimit:
          typeof body.concurrencyLimit === 'number' ? body.concurrencyLimit : undefined,
        taskTimeoutMs: typeof body.taskTimeoutMs === 'number' ? body.taskTimeoutMs : undefined,
      });

      res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error en mesa redonda';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/chat/coordinate', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<SceneCoordinationRequest>;
      if (typeof body.message !== 'string' || body.message.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "message" es obligatorio y no puede estar vacío.',
        });
        return;
      }

      const validSceneState =
        typeof body.sceneState === 'string' ||
        (body.sceneState !== null && typeof body.sceneState === 'object')
          ? body.sceneState
          : undefined;

      const coordinated = await dialogueEngine.coordinateScene({
        message: body.message,
        sceneState: validSceneState,
        candidates: Array.isArray(body.candidates) ? body.candidates.slice(0, 8) : undefined,
        sessionPrefix: typeof body.sessionPrefix === 'string' ? body.sessionPrefix : undefined,
        source: typeof body.source === 'string' ? body.source : 'http-coordinate',
        forceFallback: Boolean(body.forceFallback),
        allowSupport: typeof body.allowSupport === 'boolean' ? body.allowSupport : undefined,
        maxSupportAgents:
          typeof body.maxSupportAgents === 'number' ? body.maxSupportAgents : undefined,
        taskTimeoutMs: typeof body.taskTimeoutMs === 'number' ? body.taskTimeoutMs : undefined,
        tools: sanitizeToolsOption(body.tools),
      });

      res.json(coordinated);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error en coordinación dinámica de escena';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/sessions', async (_req, res) => {
    const sessions = await dialogueEngine.listActiveSessions();
    res.json({ sessions });
  });

  app.get('/api/sessions/:sessionKey', async (req, res) => {
    const cleanKey = sanitizeSessionKey(req.params.sessionKey ?? '');
    if (!cleanKey) {
      res.status(400).json({ error: 'El identificador de sesión no es válido.' });
      return;
    }

    const turns = await dialogueEngine.getSessionHistory(cleanKey);
    const adaptiveLearning = await dialogueEngine.getSessionAdaptiveSummary(cleanKey);
    res.json({
      sessionKey: cleanKey,
      turns,
      count: turns.length,
      ...(adaptiveLearning ? { adaptiveLearning } : {}),
    });
  });

  app.delete('/api/sessions/:sessionKey', async (req, res) => {
    const cleanKey = sanitizeSessionKey(req.params.sessionKey ?? '');
    if (!cleanKey) {
      res.status(400).json({ error: 'El identificador de sesión no es válido.' });
      return;
    }

    const cleared = await dialogueEngine.clearSessionHistory(cleanKey);
    res.json({
      sessionKey: cleanKey,
      cleared,
    });
  });

  // === RUTAS DEL NÚCLEO TITÁN (one_pice + crear_imagenes + crear_musica + canvas) ===
  app.get('/api/titan/functions', (_req, res) => {
    const boardSnap = titanCore.getBoardSnapshot() ?? titanBoardBridge.getSnapshot();
    res.json({
      system: 'TITÁN',
      functions: titanCore.listFunctions(),
      mediaAdapters: {
        imageConfigured: serverMediaAdapters.imageConfigured,
        musicConfigured: serverMediaAdapters.musicConfigured,
        activeProfile: boardSnap.activeProfile,
        allowRemoteOffload: boardSnap.allowRemoteOffload,
      },
    });
  });

  app.post('/api/titan/run', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        functionId?: TitanFunctionId;
        input?: TitanFunctionInputMap[TitanFunctionId];
      };
      const fnId = body.functionId;
      if (
        fnId !== 'one_pice' &&
        fnId !== 'crear_imagenes' &&
        fnId !== 'crear_musica' &&
        fnId !== 'canvas'
      ) {
        res.status(400).json({
          error:
            'El campo "functionId" debe ser uno de: one_pice, crear_imagenes, crear_musica, canvas.',
        });
        return;
      }

      const rawInput = (body.input ?? {}) as TitanFunctionInputMap[typeof fnId];
      const result = await titanCore.runTitanFunction(fnId, rawInput);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando función en TITÁN';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/chat', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        message?: unknown;
        history?: TitanGeneralChatTurn[];
        userName?: unknown;
        sessionId?: unknown;
        includeSources?: unknown;
        deepResearch?: unknown;
        personalityId?: unknown;
        customPersonality?: unknown;
        attachment?: unknown;
        neuronMode?: unknown;
        autoSelectFreeModel?: unknown;
        mcpPreferredProvider?: unknown;
      };

      let sanitizedAttachment: TitanChatAttachmentPayload | undefined;
      if (body.attachment && typeof body.attachment === 'object') {
        const rawAtt = body.attachment as Record<string, unknown>;
        const rawName = typeof rawAtt.name === 'string' ? rawAtt.name.trim().slice(0, 120) : '';
        if (rawName) {
          const rawSource = rawAtt.source;
          const source: TitanChatAttachmentPayload['source'] =
            rawSource === 'Fotos' || rawSource === 'Cámara' || rawSource === 'Archivos'
              ? rawSource
              : 'Archivos';
          const rawMeta =
            rawAtt.imageMetadata && typeof rawAtt.imageMetadata === 'object'
              ? (rawAtt.imageMetadata as Record<string, unknown>)
              : undefined;
          const validOrientation =
            rawMeta?.orientation === 'horizontal' ||
            rawMeta?.orientation === 'vertical' ||
            rawMeta?.orientation === 'cuadrada'
              ? rawMeta.orientation
              : undefined;
          const validBrightness =
            rawMeta?.brightnessLabel === 'oscura' ||
            rawMeta?.brightnessLabel === 'luminosidad media' ||
            rawMeta?.brightnessLabel === 'luminosa'
              ? rawMeta.brightnessLabel
              : undefined;
          const imageMetadata: TitanChatImageAttachmentMetadata | undefined = rawMeta
            ? {
                ...(typeof rawMeta.width === 'number' && Number.isFinite(rawMeta.width)
                  ? { width: Math.max(1, Math.round(rawMeta.width)) }
                  : {}),
                ...(typeof rawMeta.height === 'number' && Number.isFinite(rawMeta.height)
                  ? { height: Math.max(1, Math.round(rawMeta.height)) }
                  : {}),
                ...(typeof rawMeta.aspectRatioLabel === 'string'
                  ? { aspectRatioLabel: rawMeta.aspectRatioLabel.trim().slice(0, 24) }
                  : {}),
                ...(validOrientation ? { orientation: validOrientation } : {}),
                ...(validBrightness ? { brightnessLabel: validBrightness } : {}),
                ...(Array.isArray(rawMeta.dominantColors)
                  ? {
                      dominantColors: rawMeta.dominantColors
                        .filter((c): c is string => typeof c === 'string')
                        .map((c) => c.trim().slice(0, 32))
                        .filter(Boolean)
                        .slice(0, 4),
                    }
                  : {}),
                ...(typeof rawMeta.svgSummary === 'string'
                  ? { svgSummary: rawMeta.svgSummary.trim().slice(0, 200) }
                  : {}),
                ...(typeof rawMeta.isVectorSvg === 'boolean'
                  ? { isVectorSvg: rawMeta.isVectorSvg }
                  : {}),
              }
            : undefined;
          sanitizedAttachment = {
            source,
            name: rawName,
            ...(typeof rawAtt.mimeType === 'string'
              ? { mimeType: rawAtt.mimeType.trim().slice(0, 64) }
              : {}),
            ...(typeof rawAtt.sizeLabel === 'string'
              ? { sizeLabel: rawAtt.sizeLabel.trim().slice(0, 24) }
              : {}),
            ...(typeof rawAtt.previewText === 'string'
              ? { previewText: rawAtt.previewText.trim().slice(0, 800) }
              : {}),
            ...(imageMetadata ? { imageMetadata } : {}),
          };
        }
      }

      const rawMsg = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMsg && !sanitizedAttachment) {
        res.status(400).json({
          error: 'El campo "message" es obligatorio para conversar con TITÁN.',
        });
        return;
      }

      const cleanSessionId =
        typeof body.sessionId === 'string' && body.sessionId.trim()
          ? body.sessionId.trim()
          : undefined;
      const requestedNeuronMode =
        body.neuronMode !== undefined
          ? normalizeNeuronMode(body.neuronMode, titanNeuronModerator.getMode())
          : undefined;

      const result = await runTitanGeneralChat({
        message: rawMsg || '¿Qué puedes ver en este archivo adjunto?',
        history: Array.isArray(body.history) ? body.history : undefined,
        userName: typeof body.userName === 'string' ? body.userName : undefined,
        sessionId: cleanSessionId,
        includeSources:
          typeof body.includeSources === 'boolean' ? body.includeSources : undefined,
        deepResearch: typeof body.deepResearch === 'boolean' ? body.deepResearch : undefined,
        personalityId: typeof body.personalityId === 'string' ? body.personalityId : undefined,
        customPersonality:
          typeof body.customPersonality === 'string' ? body.customPersonality : undefined,
        ...(sanitizedAttachment ? { attachment: sanitizedAttachment } : {}),
        ...(requestedNeuronMode ? { neuronMode: requestedNeuronMode } : {}),
        ...(typeof body.autoSelectFreeModel === 'boolean'
          ? { autoSelectFreeModel: body.autoSelectFreeModel }
          : {}),
        cloudflareAdapter: titanCloudflareAdapter,
        freeToolAdapter: titanFreeToolAdapter,
        localMcpHub: titanLocalMcpHub,
        ...(typeof body.mcpPreferredProvider === 'string' && body.mcpPreferredProvider.trim()
          ? { mcpPreferredProvider: body.mcpPreferredProvider.trim() }
          : {}),
        skillPackageManager: titanSkillPackageManager,
        neuronModerator: titanNeuronModerator,
        trainedHintProvider: (q) => titanLocalTrainer.queryLocalTrainedHints(q, 2),
        consultRunner: (q, opts) => titanCore.consultWithTribunal(q, opts),
      });

      if (cleanSessionId) {
        titanStorageController.appendTitanChatSessionTurn(cleanSessionId, [
          { role: 'user', text: rawMsg || '[Adjunto local]' },
          { role: 'assistant', text: result.reply },
        ]);
      }

      res.json(result);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message =
        error instanceof Error
          ? sanitizeProviderErrorMessage(error.message)
          : 'Error procesando la conversación en TITÁN.';
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/titan/consult', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { query?: unknown } & TitanConsultOptions;
      if (typeof body.query !== 'string' || body.query.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "query" es obligatorio para ejecutar el flujo consolidado de consulta.',
        });
        return;
      }

      const result = await titanCore.consultWithTribunal(body.query, {
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
        forceOffline: Boolean(body.forceOffline),
        bypassCache: Boolean(body.bypassCache),
        ttlMs: typeof body.ttlMs === 'number' ? body.ttlMs : undefined,
        allowStaleOnFailure:
          typeof body.allowStaleOnFailure === 'boolean' ? body.allowStaleOnFailure : true,
        applyModerateLearning:
          typeof body.applyModerateLearning === 'boolean' ? body.applyModerateLearning : true,
        userContextNote:
          typeof body.userContextNote === 'string' ? body.userContextNote : undefined,
      });

      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando la consulta deliberativa de TITÁN.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/titan/search-cache', (_req, res) => {
    res.json({
      ok: true,
      stats: titanSearchService.getStats(),
      entries: titanSearchService.listEntries(),
    });
  });

  app.delete('/api/titan/search-cache', (_req, res) => {
    titanSearchService.clearCache();
    res.json({
      ok: true,
      cleared: true,
      stats: titanSearchService.getStats(),
    });
  });

  app.get('/api/titan/learning', (_req, res) => {
    res.json({
      ok: true,
      ...titanCore.getModerateLearningSnapshot(),
    });
  });

  app.get('/api/titan/runtime-config', async (req, res) => {
    const sessionId =
      typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : undefined;
    const config = titanStorageController.getConfig();
    const storage = titanStorageController.inspectStorage();
    const skillsSummary = await titanSkillPackageManager.getSummary();
    res.json({
      ok: true,
      config,
      storage,
      cloudflare: titanCloudflareAdapter.getStatusSummary(),
      freeLlmProvider: titanFreeToolAdapter.getStatusSummary(),
      mcp: titanLocalMcpHub.getSnapshot(),
      neuronUsage: titanNeuronModerator.getUsageSummary(sessionId),
      training: titanLocalTrainer.getStatus(),
      skillsSummary,
    });
  });

  app.post('/api/titan/runtime-config', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        runtimeMode?: unknown;
        neuronMode?: unknown;
        customStoragePath?: unknown;
        trainingQuotaMb?: unknown;
        dailyRequestLimit?: unknown;
        dailyTokenLimit?: unknown;
        sessionId?: unknown;
      };

      const updateRes = titanStorageController.updateConfig({
        runtimeMode: body.runtimeMode,
        neuronMode: body.neuronMode,
        customStoragePath: body.customStoragePath,
        trainingQuotaMb: body.trainingQuotaMb,
      });

      if (!updateRes.ok) {
        res.status(400).json({
          ok: false,
          error: updateRes.error || 'No se pudo actualizar la configuración de TITÁN.',
        });
        return;
      }

      if (body.neuronMode !== undefined) {
        titanNeuronModerator.setMode(updateRes.config.neuronMode);
      }

      if (body.dailyRequestLimit !== undefined || body.dailyTokenLimit !== undefined) {
        const nextReqLimit =
          typeof body.dailyRequestLimit === 'number' && Number.isFinite(body.dailyRequestLimit)
            ? body.dailyRequestLimit
            : undefined;
        const nextTokLimit =
          typeof body.dailyTokenLimit === 'number' && Number.isFinite(body.dailyTokenLimit)
            ? body.dailyTokenLimit
            : undefined;
        titanNeuronModerator.setFreeProviderLimits({
          ...(nextReqLimit !== undefined ? { dailyRequestLimit: nextReqLimit } : {}),
          ...(nextTokLimit !== undefined ? { dailyTokenLimit: nextTokLimit } : {}),
        });
      }

      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : undefined;
      const skillsSummary = await titanSkillPackageManager.getSummary();
      res.json({
        ok: true,
        config: updateRes.config,
        storage: titanStorageController.inspectStorage(),
        cloudflare: titanCloudflareAdapter.getStatusSummary(),
        freeLlmProvider: titanFreeToolAdapter.getStatusSummary(),
        mcp: titanLocalMcpHub.getSnapshot(),
        neuronUsage: titanNeuronModerator.getUsageSummary(sessionId),
        training: titanLocalTrainer.getStatus(),
        skillsSummary,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error actualizando configuración de TITÁN.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.get('/api/titan/training/status', (_req, res) => {
    res.json({
      ok: true,
      training: titanLocalTrainer.getStatus(),
      storage: titanStorageController.inspectStorage(),
    });
  });

  app.post('/api/titan/training/start', (req, res) => {
    const body = (req.body ?? {}) as { quotaMb?: unknown };
    const overrideQuota =
      typeof body.quotaMb === 'number' && Number.isFinite(body.quotaMb) && body.quotaMb > 0
        ? body.quotaMb
        : undefined;
    const outcome = titanLocalTrainer.startTraining(overrideQuota);
    res.json({
      ok: true,
      ...outcome,
      storage: titanStorageController.inspectStorage(),
    });
  });

  app.post('/api/titan/training/stop', (_req, res) => {
    const training = titanLocalTrainer.stopTraining();
    res.json({
      ok: true,
      training,
      storage: titanStorageController.inspectStorage(),
    });
  });

  // Consulta y recomendación bajo demanda del catálogo gratuito `free-llm-models`
  app.get('/api/titan/free-models', async (req, res) => {
    try {
      const mod = await import('./src/titan/titanFreeLlmModels.ts');
      const cfSummary = titanCloudflareAdapter.getStatusSummary();
      const usage = titanNeuronModerator.getUsageSummary(
        typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : undefined
      );
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
      const provider =
        typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : undefined;
      const capability =
        typeof req.query.capability === 'string'
          ? req.query.capability.trim().toLowerCase()
          : undefined;
      const activeOnly = req.query.activeOnly === 'true';
      const rawCore = typeof req.query.core === 'string' ? req.query.core.trim() : undefined;
      const activeCore =
        rawCore === 'one-piece-juego' ||
        rawCore === 'charla-natural' ||
        rawCore === 'programacion' ||
        rawCore === 'soluciones-errores'
          ? rawCore
          : 'charla-natural';
      const limit =
        typeof req.query.limit === 'string' && Number(req.query.limit) > 0
          ? Math.min(25, Math.round(Number(req.query.limit)))
          : 12;

      const runtimeCtx = {
        cloudflareConfigured: cfSummary.configured,
        activeCloudflareModel: cfSummary.model,
        neuronMode: usage.mode,
        remainingDailyNeurons: usage.remainingTodayNeurons,
      };

      const [meta, providers, rawFiltered, recommendation] = await Promise.all([
        mod.getFreeLlmCatalogMeta(),
        mod.listFreeLlmProviders(runtimeCtx),
        mod.filterFreeLlmModels(
          { query: q, provider, capability, activeOnly, limit: 24 },
          runtimeCtx
        ),
        mod.recommendFreeModelsForTitan({
          ...runtimeCtx,
          activeCore,
          query: q,
        }),
      ]);

      const hasQueryOrFilter = Boolean(q || provider || capability || activeOnly);
      let priority1Summary = recommendation.priority1Summary;
      let models = recommendation.priority1FilteredModels.slice(0, limit);
      let priority2TaskGroups = recommendation.priority2TaskGroups;

      if (hasQueryOrFilter) {
        const subPriority1 = mod.prioritizeEfficientFreeModels(rawFiltered, {
          neuronMode: runtimeCtx.neuronMode,
          remainingDailyNeurons: runtimeCtx.remainingDailyNeurons,
          activeCore,
          query: q,
          includeMediumFallback: true,
        });
        const orderedSub =
          subPriority1.filteredModels.length > 0 ? subPriority1.filteredModels : rawFiltered;
        models = orderedSub.slice(0, limit);
        priority1Summary = {
          maxAllowedBand: subPriority1.maxAllowedBand,
          totalFreeCandidates: rawFiltered.length,
          keptCount: orderedSub.length,
          excludedHeavyCount: subPriority1.excludedHeavyIds.length,
          excludedModelIds: subPriority1.excludedHeavyIds,
          criteriaOrder: recommendation.priority1Summary.criteriaOrder,
        };
        priority2TaskGroups = mod.groupFilteredModelsByTask(orderedSub);
      }

      res.json({
        ok: true,
        priorityOrder: recommendation.priorityOrder,
        freeLlmProvider: titanFreeToolAdapter.getStatusSummary(),
        meta,
        providers,
        priority1Summary,
        models,
        priority2TaskGroups,
        recommendation,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error consultando catálogo free-llm-models.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/skills/free-llm-models', async (req, res) => {
    try {
      const record = await titanSkillRegistry.runTool('free_llm_models', req.body ?? {}, {
        message: typeof req.body?.query === 'string' ? req.body.query : 'free_llm_models',
        characterId: 'titan',
        botName: 'TITÁN',
      });
      res.json({
        ok: record.ok,
        record,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando skill free_llm_models.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  // Gestor de Importar / Exportar Skills y Catálogos en `.zip` o `.json` para TITÁN
  app.get('/api/titan/skills', async (_req, res) => {
    try {
      const summary = await titanSkillPackageManager.getSummary();
      res.json({
        ok: true,
        summary,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error listando skills instaladas de TITÁN.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/skills/import', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        fileName?: unknown;
        contentBase64?: unknown;
        contentText?: unknown;
      };
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 140)
          : 'paquete.zip';

      let rawBytes: Uint8Array;
      if (typeof body.contentBase64 === 'string' && body.contentBase64.trim()) {
        const b64 = body.contentBase64.trim().replace(/^data:[^;]+;base64,/i, '');
        rawBytes = new Uint8Array(Buffer.from(b64, 'base64'));
      } else if (typeof body.contentText === 'string' && body.contentText.trim()) {
        rawBytes = new TextEncoder().encode(body.contentText);
      } else {
        res.status(400).json({
          ok: false,
          error: 'Debes adjuntar el contenido del archivo (.zip o .json) para importarlo.',
        });
        return;
      }

      const result = await titanSkillPackageManager.importFromBytes({
        fileName,
        bytes: rawBytes,
      });
      const summary = await titanSkillPackageManager.getSummary();
      res.json({
        ...result,
        summary,
        mcp: titanLocalMcpHub.getSnapshot(),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo validar o importar el paquete en TITÁN.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.get('/api/titan/skills/export', async (_req, res) => {
    try {
      const cfg = titanStorageController.getConfig();
      const usage = titanNeuronModerator.getUsageSummary();
      const bundle = await titanSkillPackageManager.exportBundleZip({
        runtimeMode: cfg.runtimeMode,
        neuronMode: usage.mode,
        trainingQuotaMb: cfg.trainingQuotaMb,
        dailyNeuronLimit: usage.dailyLimit,
        dailyRequestLimit: usage.dailyRequestLimit,
        dailyTokenLimit: usage.dailyTokenLimit,
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${bundle.fileName}"`);
      res.setHeader('X-Titan-Export-Entries', String(bundle.entriesCount));
      res.send(Buffer.from(bundle.bytes));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error generando el respaldo .zip de skills.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/skills/catalog/reset', async (_req, res) => {
    try {
      const meta = await titanSkillPackageManager.resetCatalogToBuiltIn();
      const summary = await titanSkillPackageManager.getSummary();
      res.json({ ok: true, meta, summary });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error restableciendo el catálogo de fábrica.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/skills/:skillId/toggle', async (req, res) => {
    const skillId = typeof req.params.skillId === 'string' ? req.params.skillId.trim() : '';
    const enabled = Boolean((req.body as { enabled?: unknown })?.enabled);
    const updated = titanSkillPackageManager.toggleSkillEnabled(skillId, enabled);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Skill instalada no encontrada.' });
      return;
    }
    const summary = await titanSkillPackageManager.getSummary();
    res.json({ ok: true, summary, mcp: titanLocalMcpHub.getSnapshot() });
  });

  app.delete('/api/titan/skills/:skillId', async (req, res) => {
    const skillId = typeof req.params.skillId === 'string' ? req.params.skillId.trim() : '';
    const removed = titanSkillPackageManager.removeSkill(skillId);
    if (!removed) {
      res.status(404).json({ ok: false, error: 'Skill instalada no encontrada.' });
      return;
    }
    const summary = await titanSkillPackageManager.getSummary();
    res.json({ ok: true, summary, mcp: titanLocalMcpHub.getSnapshot() });
  });

  // === MCP LOCAL HUB DE TITÁN ("APIs infinitas" extensibles + herramientas acotadas, $0, aislado de ONE PICE) ===
  app.get('/api/titan/mcp', (_req, res) => {
    res.json({
      ok: true,
      mcp: titanLocalMcpHub.getSnapshot(),
    });
  });

  app.post('/api/titan/mcp/providers', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const kind = body.kind === 'api' ? 'api' : 'provider';
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const rawId = typeof body.id === 'string' ? body.id.trim() : '';
      const derivedId = normalizeMcpProviderId(rawId || rawName);
      const endpointUrl = typeof body.endpointUrl === 'string' ? body.endpointUrl.trim() : '';

      if (!derivedId || derivedId.length < 2 || !endpointUrl) {
        res.status(400).json({
          ok: false,
          error:
            kind === 'api'
              ? 'Indica un nombre/ID válido y la URL del endpoint para registrar la API.'
              : 'Indica un nombre/ID válido y la URL base/endpoint para registrar el proveedor.',
        });
        return;
      }

      const rawApiKey =
        typeof body.apiKey === 'string'
          ? body.apiKey.trim()
          : typeof body.runtimeApiKey === 'string'
            ? body.runtimeApiKey.trim()
            : '';
      if (rawApiKey && looksLikeModelIdentifierInsteadOfKey(rawApiKey)) {
        res.status(400).json({
          ok: false,
          error:
            'El campo de API key parece un ID de modelo; coloca el modelo en su campo correspondiente y deja solo la clave secreta en API key.',
        });
        return;
      }

      const clearAuth = body.clearAuth === true;
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : true;

      if (kind === 'api') {
        const authEnvVar =
          typeof body.authEnvVar === 'string' && body.authEnvVar.trim()
            ? body.authEnvVar.trim()
            : undefined;
        const registeredApi = titanLocalMcpHub.registerDeclarativeApiEndpoint({
          id: derivedId,
          name: rawName || derivedId,
          toolName: typeof body.toolName === 'string' ? body.toolName.trim() : undefined,
          description:
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim()
              : `Consulta HTTP segura (${rawName || derivedId}).`,
          endpointUrl,
          method: body.method === 'POST' ? 'POST' : 'GET',
          queryParam: typeof body.queryParam === 'string' ? body.queryParam.trim() : undefined,
          ...(authEnvVar ? { authEnvVar } : {}),
          ...(rawApiKey ? { runtimeApiKey: rawApiKey } : {}),
          keepExistingAuth: !clearAuth,
          responsePath: typeof body.responsePath === 'string' ? body.responsePath.trim() : undefined,
          source: 'runtime-register',
          enabled,
        });
        res.json({
          ok: true,
          registeredApi,
          mcp: titanLocalMcpHub.getSnapshot(),
        });
        return;
      }

      const defaultModelRaw =
        typeof body.defaultModel === 'string' && body.defaultModel.trim()
          ? body.defaultModel.trim()
          : '';
      if (defaultModelRaw && looksLikeApiKeySecret(defaultModelRaw)) {
        res.status(400).json({
          ok: false,
          error:
            'El campo de modelo contiene una API key. Separa la clave en el campo de API key e indica un ID de modelo válido (ej. llama-3.1-8b-instant o openrouter/free).',
        });
        return;
      }

      const rawProvKind = body.providerKind;
      const inferredKind: McpProviderKind =
        rawProvKind === 'groq' ||
        rawProvKind === 'openrouter' ||
        rawProvKind === 'cloudflare' ||
        rawProvKind === 'openai-compatible'
          ? rawProvKind
          : endpointUrl.toLowerCase().includes('api.groq.com')
            ? 'groq'
            : endpointUrl.toLowerCase().includes('openrouter.ai')
              ? 'openrouter'
              : endpointUrl.toLowerCase().includes('workers.dev')
                ? 'cloudflare'
                : 'openai-compatible';
      const rawLatency = body.latencyProfile;
      const latencyProfile: McpLatencyProfile =
        rawLatency === 'ultra-fast' || rawLatency === 'fast' || rawLatency === 'balanced'
          ? rawLatency
          : inferredKind === 'groq'
            ? 'ultra-fast'
            : 'fast';

      const fallbackModel =
        inferredKind === 'groq'
          ? 'llama-3.1-8b-instant'
          : inferredKind === 'cloudflare'
            ? '@cf/meta/llama-3.1-8b-instruct-fast'
            : 'openrouter/free';

      const apiKeyEnvVar =
        typeof body.apiKeyEnvVar === 'string' && body.apiKeyEnvVar.trim()
          ? body.apiKeyEnvVar.trim()
          : undefined;

      const providerStatus = titanLocalMcpHub.registerProvider({
        id: derivedId,
        name: rawName || derivedId,
        kind: inferredKind,
        endpointUrl,
        defaultModel: defaultModelRaw || fallbackModel,
        ...(apiKeyEnvVar ? { apiKeyEnvVar } : {}),
        ...(rawApiKey ? { runtimeApiKey: rawApiKey } : {}),
        keepExistingAuth: !clearAuth,
        latencyProfile,
        supportsToolCalling:
          typeof body.supportsToolCalling === 'boolean'
            ? body.supportsToolCalling
            : inferredKind !== 'cloudflare',
        priorityOrder:
          typeof body.priorityOrder === 'number' && Number.isFinite(body.priorityOrder)
            ? body.priorityOrder
            : inferredKind === 'groq'
              ? 12
              : inferredKind === 'openrouter'
                ? 22
                : 35,
        enabled,
        source: 'runtime-register',
        costPerToken: 0,
      });

      res.json({
        ok: true,
        provider: providerStatus,
        mcp: titanLocalMcpHub.getSnapshot(),
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? sanitizeProviderErrorMessage(error.message)
          : 'No se pudo registrar el conector en MCP Local.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/mcp/providers/:id/toggle', (req, res) => {
    const cleanId = normalizeMcpProviderId(typeof req.params.id === 'string' ? req.params.id : '');
    const body = (req.body ?? {}) as { kind?: unknown; enabled?: unknown };
    const enabled = Boolean(body.enabled);
    if (!cleanId) {
      res.status(400).json({ ok: false, error: 'Identificador inválido.' });
      return;
    }

    if (body.kind === 'api') {
      const toggled = titanLocalMcpHub.toggleDeclarativeApi(cleanId, enabled);
      if (!toggled) {
        res.status(404).json({ ok: false, error: 'API MCP no encontrada.' });
        return;
      }
      res.json({ ok: true, mcp: titanLocalMcpHub.getSnapshot() });
      return;
    }

    const updated = titanLocalMcpHub.toggleProvider(cleanId, enabled);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Proveedor MCP no encontrado.' });
      return;
    }
    res.json({ ok: true, provider: updated, mcp: titanLocalMcpHub.getSnapshot() });
  });

  app.delete('/api/titan/mcp/providers/:id', (req, res) => {
    const cleanId = normalizeMcpProviderId(typeof req.params.id === 'string' ? req.params.id : '');
    const kind =
      req.query.kind === 'api' || (req.body as { kind?: unknown } | undefined)?.kind === 'api'
        ? 'api'
        : 'provider';

    if (!cleanId) {
      res.status(400).json({ ok: false, error: 'Identificador inválido.' });
      return;
    }

    if (kind === 'api') {
      const existingApi = titanLocalMcpHub
        .getSnapshot()
        .declarativeApis.find((a) => a.id === cleanId);
      if (!existingApi) {
        res.status(404).json({ ok: false, error: 'API MCP no encontrada.' });
        return;
      }
      if (existingApi.ownerSkillId) {
        res.status(400).json({
          ok: false,
          error:
            'Esta API pertenece a una skill instalada; elimínala o desactívala desde la lista de skills.',
        });
        return;
      }
      const removed = titanLocalMcpHub.unregisterDeclarativeApi(cleanId);
      res.json({ ok: removed, mcp: titanLocalMcpHub.getSnapshot() });
      return;
    }

    const existing = titanLocalMcpHub.listProviders().find((p) => p.id === cleanId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Proveedor MCP no encontrado.' });
      return;
    }
    if (existing.ownerSkillId) {
      res.status(400).json({
        ok: false,
        error:
          'Este proveedor pertenece a una skill instalada; elimínalo o desactívalo desde la lista de skills.',
      });
      return;
    }
    const removed = titanLocalMcpHub.unregisterProvider(cleanId);
    res.json({
      ok: removed,
      mcp: titanLocalMcpHub.getSnapshot(),
    });
  });

  app.post('/api/titan/mcp/tools/call', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        name?: unknown;
        args?: unknown;
        sessionId?: unknown;
        message?: unknown;
      };
      const toolName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!toolName) {
        res.status(400).json({ ok: false, error: 'El campo "name" es obligatorio.' });
        return;
      }
      const usage = titanNeuronModerator.getUsageSummary(
        typeof body.sessionId === 'string' ? body.sessionId.trim() : undefined
      );
      const outcome = await titanLocalMcpHub.callTool(
        toolName,
        body.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : {},
        {
          message: typeof body.message === 'string' ? body.message : toolName,
          sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
          activeCore: 'charla-natural',
          neuronMode: usage.mode,
          remainingDailyNeurons: usage.remainingTodayNeurons,
          remainingFreeRequests: usage.remainingFreeRequests,
          remainingFreeTokens: usage.remainingFreeTokens,
        }
      );
      res.json({
        ok: outcome.ok,
        result: outcome,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando herramienta en MCP Local.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/titan/route', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<TitanRouteRequest>;
      if (typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "prompt" es obligatorio para enrutar en TITÁN.',
        });
        return;
      }
      const result = await titanCore.routeAndRun(body as TitanRouteRequest);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error enrutando petición en TITÁN';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/titan/workspace/:sessionId', (req, res) => {
    const snapshot = titanCore.getWorkspaceSnapshot(req.params.sessionId);
    res.json(
      snapshot ?? {
        sessionId: req.params.sessionId,
        entriesCount: 0,
        areasTouched: [],
        recentEntries: [],
        decisionsCount: 0,
        contradictionsCount: 0,
        recentDecisions: [],
        decisionAlerts: [],
      }
    );
  });

  app.delete('/api/titan/workspace/:sessionId', (req, res) => {
    const cleared = titanCore.clearWorkspaceSession(req.params.sessionId);
    res.json({
      sessionId: req.params.sessionId,
      cleared,
    });
  });

  app.get('/api/titan/decisions/:sessionId', (req, res) => {
    const history = titanCore.getDecisionHistory(req.params.sessionId);
    res.json(
      history ?? {
        sessionId: req.params.sessionId,
        totalDecisions: 0,
        modificationsCount: 0,
        contradictionsCount: 0,
        decisions: [],
        alerts: [],
      }
    );
  });

  app.post('/api/titan/decisions', (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<TitanDecisionInput> & { sessionId?: string };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      const decision = typeof body.decision === 'string' ? body.decision.trim() : '';
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

      if (!sessionId || !topic || !decision) {
        res.status(400).json({
          error: 'Los campos "sessionId", "topic" y "decision" son obligatorios.',
        });
        return;
      }

      const validStages = ['Comprender', 'Planificar', 'Ejecutar', 'Verificar', 'Entregar'] as const;
      const stage = validStages.includes(body.stage as (typeof validStages)[number])
        ? body.stage
        : undefined;

      const outcome = titanCore.recordDecision(sessionId, {
        topic,
        decision,
        reason: reason || 'Decisión registrada desde API de TITÁN.',
        stage,
        source: typeof body.source === 'string' ? body.source : 'api-decisions',
        functionId: typeof body.functionId === 'string' ? body.functionId : undefined,
      });

      if (!outcome) {
        res.status(400).json({ error: 'Identificador de sesión inválido para registrar decisiones.' });
        return;
      }

      res.json({
        ok: true,
        ...outcome,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error registrando decisión en TITÁN';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/titan/metrics', (_req, res) => {
    res.json(titanCore.getPerformanceMetrics());
  });

  app.get('/api/titan/board', (_req, res) => {
    const snapshot = titanCore.getBoardSnapshot() ?? titanBoardBridge.getSnapshot();
    res.json(snapshot);
  });

  app.get('/api/titan/lab/findings', (_req, res) => {
    res.json(getTitanLabRegistrySnapshot());
  });

  app.delete('/api/titan/lab/findings', (_req, res) => {
    clearTitanLabRegistry();
    res.json({
      ok: true,
      cleared: true,
      ...getTitanLabRegistrySnapshot(),
    });
  });

  app.post('/api/titan/lab', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        functionFilter?: TitanFunctionId[];
        forceFallback?: boolean;
        timeoutMs?: number;
        recordFindings?: boolean;
      };
      const validIds: TitanFunctionId[] = [
        'one_pice',
        'crear_imagenes',
        'crear_musica',
        'canvas',
      ];
      const functionFilter = Array.isArray(body.functionFilter)
        ? body.functionFilter.filter((id): id is TitanFunctionId => validIds.includes(id))
        : undefined;

      const report = await runTitanLabSuite({
        titanCore,
        functionFilter,
        forceFallback: typeof body.forceFallback === 'boolean' ? body.forceFallback : true,
        timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : 2000,
        recordFindings:
          typeof body.recordFindings === 'boolean' ? body.recordFindings : true,
      });
      res.json(report);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando el laboratorio de TITÁN';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/lab/follow-up', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        findingId?: string;
        caseId?: string;
        functionId?: TitanFunctionId;
        probeGoal?: string;
        issueDescription?: string;
        forceFallback?: boolean;
        timeoutMs?: number;
      };
      const validIds: TitanFunctionId[] = [
        'one_pice',
        'crear_imagenes',
        'crear_musica',
        'canvas',
      ];
      const functionId =
        typeof body.functionId === 'string' && validIds.includes(body.functionId)
          ? body.functionId
          : undefined;

      const outcome =
        typeof body.probeGoal === 'string' && body.probeGoal.trim().length > 0
          ? await runTitanCoordinationRegressionProbe({
              goal: body.probeGoal.trim(),
              issueDescription:
                typeof body.issueDescription === 'string' ? body.issueDescription.trim() : undefined,
              functionId,
              titanCore,
              forceFallback: typeof body.forceFallback === 'boolean' ? body.forceFallback : true,
              timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : 2000,
            })
          : await runTitanLabFollowUp({
              findingId: typeof body.findingId === 'string' ? body.findingId.trim() : undefined,
              caseId: typeof body.caseId === 'string' ? body.caseId.trim() : undefined,
              functionId,
              titanCore,
              forceFallback: typeof body.forceFallback === 'boolean' ? body.forceFallback : true,
              timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : 2000,
            });

      res.json({
        ok: true,
        followUp: outcome.followUp,
        ...outcome.registrySnapshot,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error verificando seguimiento en laboratorio';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/plan', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { goal?: string } & TitanDepartmentPlanOptions;
      if (typeof body.goal !== 'string' || body.goal.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "goal" es obligatorio para planificar por departamentos.',
        });
        return;
      }

      const planResult = await titanCore.planByDepartments(body.goal, {
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
        atmosphere: body.atmosphere,
        autoResolveIncompatibilities:
          typeof body.autoResolveIncompatibilities === 'boolean'
            ? body.autoResolveIncompatibilities
            : undefined,
        concurrencyLimit:
          typeof body.concurrencyLimit === 'number' ? body.concurrencyLimit : undefined,
        forceFallback: Boolean(body.forceFallback),
        allowRemoteOffload:
          typeof body.allowRemoteOffload === 'boolean' ? body.allowRemoteOffload : undefined,
        timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined,
        customTasks: Array.isArray(body.customTasks) ? body.customTasks : undefined,
      });

      res.json(planResult);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error en planificación por departamentos';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/workflow', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<TitanWorkflowOptions>;
      if (typeof body.goal !== 'string' || body.goal.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "goal" es obligatorio para ejecutar un flujo coordinado.',
        });
        return;
      }

      const workflowResult = await titanCore.runWorkflow({
        goal: body.goal,
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
        steps: Array.isArray(body.steps) ? body.steps : undefined,
        forceFallback: Boolean(body.forceFallback),
        allowRemoteOffload:
          typeof body.allowRemoteOffload === 'boolean' ? body.allowRemoteOffload : undefined,
        timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined,
        useBoardPolicy:
          typeof body.useBoardPolicy === 'boolean' ? body.useBoardPolicy : true,
      });

      res.json(workflowResult);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error ejecutando flujo coordinado de TITÁN';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/coordinate', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { goal?: string } & TitanProjectCoordinationOptions;
      if (typeof body.goal !== 'string' || body.goal.trim().length === 0) {
        res.status(400).json({
          error: 'El campo "goal" es obligatorio para coordinar especialistas en TITÁN.',
        });
        return;
      }

      const coordinated = await titanCore.coordinateProject(body.goal, {
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
        atmosphere: body.atmosphere,
        autoResolveIncompatibilities:
          typeof body.autoResolveIncompatibilities === 'boolean'
            ? body.autoResolveIncompatibilities
            : undefined,
        enablePostRemediation:
          typeof body.enablePostRemediation === 'boolean'
            ? body.enablePostRemediation
            : undefined,
        maxRemediationPasses:
          typeof body.maxRemediationPasses === 'number' ? body.maxRemediationPasses : undefined,
        concurrencyLimit:
          typeof body.concurrencyLimit === 'number' ? body.concurrencyLimit : undefined,
        forceFallback: Boolean(body.forceFallback),
        allowRemoteOffload:
          typeof body.allowRemoteOffload === 'boolean' ? body.allowRemoteOffload : undefined,
        timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined,
        customTasks: Array.isArray(body.customTasks) ? body.customTasks : undefined,
      });

      res.json(coordinated);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error en coordinación de especialistas TITÁN';
      res.status(400).json({ error: message });
    }
  });

  // Endpoints internos loopback para probar y usar adaptadores HTTP reales sin servicios externos
  app.post('/api/titan/local-media-adapter/image', (req, res) => {
    try {
      const result = runLocalLoopbackImageAdapter(req.body);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Solicitud inválida para adaptador local de imagen.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/titan/local-media-adapter/music', (req, res) => {
    try {
      const result = runLocalLoopbackMusicAdapter(req.body);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Solicitud inválida para adaptador local de música.';
      res.status(400).json({ error: message });
    }
  });

  // Puerto/puente HTTP-RPC de TITÁN compatible con ONE PICE (`/.well-known/titan-bridge` + `POST /api/titan/bridge/rpc`)
  mountTitanHttpRpcBridge(app, titanBridge);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*path}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Piso 11] Coordinador dinámico de escena y cobertura universal activo en http://localhost:${PORT}`
    );
  });
}

startServer().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
