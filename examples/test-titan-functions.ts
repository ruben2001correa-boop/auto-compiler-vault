import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createDecisionMemoryEngine } from '../src/core/decisionMemory.ts';
import {
  extractEntityFromTopic,
  extractUserConfirmedStatements,
  resolveConversationFocus,
  sanitizeExtractedEntity,
} from '../src/core/contextManager.ts';
import { isRealWorldFactualQuestion } from '../src/core/fallbackResponder.ts';
import { createDialogueEngine } from '../src/core/dialogueEngine.ts';
import {
  hasUnverifiedFactAdmission,
  inspectHealthyResponse,
  validateDialogueReply,
  validateGeneralChatSafety,
} from '../src/core/hallucinationGuard.ts';
import { createInMemoryStore, MAX_STORE_SESSIONS } from '../src/core/memoryStore.ts';
import { classifyDialogueExperts } from '../src/core/multiAgentOrchestrator.ts';
import { runReasoningChain } from '../src/core/reasoningChain.ts';
import type { NormalizedDialogueContext } from '../src/core/dialogueTypes.ts';
import {
  createServerTitanMediaAdapters,
  runLocalLoopbackImageAdapter,
  runLocalLoopbackMusicAdapter,
} from '../src/server/titanServerMediaAdapters.ts';
import { hasExternalModelConfigured } from '../src/server/geminiAdapter.ts';
import {
  buildGeneralChatFallbackReply,
  isFactualOrRealWorldQuery,
  isFastDirectChatPrompt,
  resolveFollowUpSearchQuery,
  routeTitanChatExperts,
  runTitanGeneralChat,
  shouldExposeChatSources,
  stripUnsolicitedSourceBlocks,
} from '../src/server/titanGeneralChat.ts';
import titanCloudflareWorker from '../cloudflare/worker.ts';
import {
  createCloudflareBindingAdapter,
  createCloudflareHttpAdapter,
  validateCloudflareWorkerUrl,
} from '../src/server/titanCloudflareAdapter.ts';
import {
  createTitanExternalStorageController,
  validateAndResolveStoragePath,
} from '../src/server/titanExternalStorage.ts';
import { createTitanLocalTrainer } from '../src/server/titanLocalTrainer.ts';
import {
  createTitanNeuronModerator,
  DEFAULT_FREE_DAILY_REQUEST_LIMIT,
  DEFAULT_FREE_DAILY_TOKEN_LIMIT,
} from '../src/titan/titanNeuronModerator.ts';
import { classifyTurnExpertRouting } from '../src/titan/titanDepartmentPlanner.ts';
import {
  classifyFourCoreRouting,
  runSelectiveCrossCoreConsultation,
  TITAN_FOUR_CORES,
} from '../src/titan/titanFourCores.ts';
import { selectFourCoreSpecialists } from '../src/titan/titanCoordinator.ts';
import {
  classifyChatMessageIntent,
  composePersonalizedChatReply,
  isDescriptiveWorldQuestion,
  isOffTopicSearchSnippet,
  resolveTitanPersonality,
  stripEncyclopedicBreadcrumbs,
} from '../src/titan/titanPersonalities.ts';
import type { TitanDeliberationConsultResult } from '../src/titan/titanTypes.ts';
import {
  buildJinaReaderUrl,
  createTitanSearchService,
  isDuckDuckGoBotChallenge,
  parseDbpediaLookupDocs,
  parseDuckDuckGoHtml,
  parseJinaReaderText,
  parseRssItems,
} from '../src/server/titanSearchService.ts';
import {
  createTitanModerateLearningEngine,
  runConsolidatedConsultation,
} from '../src/titan/titanDeliberation.ts';
import {
  askTitan,
  classifyTitanPromptIntent,
  coordinateTitanProject,
  createTitanCore,
  getTitanPerformanceMetrics,
  listTitanFunctions,
  planTitanDepartments,
  runTitanFunction,
  runTitanWorkflow,
  verifyTitanOutput,
} from '../src/titan/titanCore.ts';
import { createTitanBoardBridge } from '../src/titan/titanBoardBridge.ts';
import { TITAN_FUNCTION_CATEGORIES } from '../src/titan/titanFunctions.ts';
import {
  createTitanLabFindingsRegistry,
  runTitanCoordinationRegressionProbe,
  runTitanLabFollowUp,
  runTitanLabSuite,
} from '../src/titan/titanLab.ts';
import {
  createCustomImageAdapter,
  createCustomMusicAdapter,
  createHttpImageAdapter,
  createHttpMusicAdapter,
  executeImageWithFallback,
  isApprovedLoopbackMediaAdapterUrl,
  isSafeAdapterEndpointUrl,
} from '../src/titan/titanMediaAdapters.ts';
import {
  buildDynamicEntitySilhouette,
  composeMusicTimeline,
  composeOpenScene,
  expandCoherentVisualPlan,
  MAX_SVG_PRIMITIVES,
  readMusicAxes,
  readVisualAxes,
} from '../src/titan/titanMediaSynth.ts';
import {
  filterFreeLlmModels,
  getFreeLlmCatalogMeta,
  getFreeLlmModelById,
  groupFilteredModelsByTask,
  listFreeLlmModelsByProvider,
  listFreeLlmProviders,
  loadFreeModelsCatalogLazy,
  looksLikeApiKeySecret,
  looksLikeModelIdentifierInsteadOfKey,
  parseFreeLlmModelsDataset,
  recommendFreeModelsForTitan,
  sanitizeSafeFreeModelId,
  searchFreeLlmModels,
  setActiveFreeModelsCatalogOverride,
} from '../src/titan/titanFreeLlmModels.ts';
import {
  createFreeToolCallingAdapter,
  createFreeToolCallingAdapterFromEnv,
  executeTitanSafeChatTool,
  getTitanChatToolDefinitions,
  validateFreeLlmEndpointUrl,
} from '../src/server/titanFreeToolCallingAdapter.ts';
import {
  buildTitanZipArchive,
  parseTitanZipArchive,
} from '../src/titan/titanZipCodec.ts';
import {
  createTitanSkillPackageManager,
} from '../src/titan/titanSkillPackageManager.ts';
import {
  createTitanSkillRegistry,
  createToolRegistry,
} from '../src/core/toolRegistry.ts';
import {
  createLocalMcpHub,
  MCP_DEFAULT_GROQ_URL,
  MCP_DEFAULT_OPENROUTER_URL,
  sanitizeProviderErrorMessage,
} from '../src/titan/localMcpHub.ts';

/**
 * PRUEBA EN CONSOLA — NÚCLEO TITÁN Y SUS 4 FUNCIONES
 * (one_pice + crear_imagenes + crear_musica + canvas)
 *
 * Ejecutar con:
 *   npm run test:titan
 */

async function runTitanConsoleSuite() {
  console.log('=== PRUEBA TITÁN: REGISTRO UNIFORME, ENRUTAMIENTO Y RESPALDO LOCAL ===\n');

  // 1. Verificar catálogo de funciones registradas en TITÁN
  const registered = listTitanFunctions();
  const registeredIds = registered.map((f) => f.id);
  assert.deepEqual(registeredIds, ['one_pice', 'crear_imagenes', 'crear_musica', 'canvas']);
  console.log(
    `1) Funciones registradas en TITÁN (${registered.length}): ${registered
      .map((f) => `${f.displayName} [${f.id}]`)
      .join(' | ')}\n`
  );

  // 2. Invocación uniforme con `runTitanFunction(functionId, input)`
  const sessionId = 'titan-demo:sesion-1';

  const onePiceDialogue = await runTitanFunction('one_pice', {
    sessionId,
    mode: 'dialogue',
    dialogue: {
      botId: 'robina',
      message: '¿Qué pista dejan los poneglifos sobre el Siglo Vacío?',
      sceneState: { island: 'Ruinas del Sur', weather: 'bruma cálida', dangerLevel: 'medio' },
    },
  });
  assert.equal(onePiceDialogue.functionId, 'one_pice');
  assert.equal(onePiceDialogue.output.kind, 'one_pice');
  assert.equal(onePiceDialogue.trace.verification.passed, true);
  assert.ok(onePiceDialogue.output.dialogueResult?.reply.length);

  const onePiceScene = await runTitanFunction('one_pice', {
    sessionId,
    mode: 'coordinate',
    coordination: {
      message: '¡Tormenta eléctrica y patrulla cerrando el puerto!',
      candidates: [
        'vega',
        'nerea',
        { botId: 'armero-muelle', botName: 'Maese Tobías', subjectType: 'island-npc', npcRole: 'armero' },
      ],
      sceneState: { island: 'Arrecife Negro', weather: 'tormenta eléctrica', dangerLevel: 'alto' },
    },
  });
  assert.equal(onePiceScene.output.mode, 'coordinate');
  assert.ok(onePiceScene.output.coordinationResult?.leadAgent.botName);

  const imageResult = await runTitanFunction('crear_imagenes', {
    sessionId,
    prompt: 'Faro minimalista sobre acantilado iluminado al atardecer',
    action: 'create',
    aspectRatio: '16:9',
  });
  assert.equal(imageResult.functionId, 'crear_imagenes');
  assert.equal(imageResult.output.spec.aspectRatio, '16:9');
  assert.ok(imageResult.output.spec.visualPrompt.includes('Faro minimalista'));
  assert.equal(imageResult.output.generatedImage.mimeType, 'image/svg+xml');
  assert.equal(
    imageResult.output.generatedImage.dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'),
    true
  );
  assert.equal(
    decodeURIComponent(imageResult.output.generatedImage.dataUrl).includes('<svg'),
    true
  );
  assert.equal(imageResult.output.generatedImage.width, 800);
  assert.equal(imageResult.output.generatedImage.height, 450);

  const musicResult = await runTitanFunction('crear_musica', {
    sessionId,
    prompt: 'Melodía ambiental synth cálida con piano suave',
    bpm: 132,
    durationSec: 60,
  });
  assert.equal(musicResult.functionId, 'crear_musica');
  assert.equal(musicResult.output.spec.bpm, 132);
  assert.equal(musicResult.output.spec.sections.length, 4);
  assert.equal(musicResult.output.generatedAudio.mimeType, 'audio/wav');
  assert.equal(
    musicResult.output.generatedAudio.dataUrl.startsWith('data:audio/wav;base64,'),
    true
  );
  assert.ok(musicResult.output.generatedAudio.noteSequence.length >= 8);
  const wavBase64 = musicResult.output.generatedAudio.dataUrl.replace('data:audio/wav;base64,', '');
  const wavBuffer = Buffer.from(wavBase64, 'base64');
  assert.equal(wavBuffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wavBuffer.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.ok(wavBuffer.byteLength > 44);

  const canvasResult = await runTitanFunction('canvas', {
    sessionId,
    mode: 'slides',
    title: 'Hoja de Ruta de Diseño',
    prompt: 'Armar diapositivas de resumen técnico y próximos pasos',
  });
  assert.equal(canvasResult.functionId, 'canvas');
  assert.equal(canvasResult.output.artifact.mode, 'slides');
  assert.equal(canvasResult.output.artifact.blocks.length, 3);

  console.log('2) Invocación uniforme `runTitanFunction` completada:');
  console.log(`   - one_pice (diálogo): ${onePiceDialogue.output.summaryText}`);
  console.log(`   - one_pice (escena):  ${onePiceScene.output.summaryText}`);
  console.log(
    `   - crear_imagenes:     ${imageResult.output.summaryText} [SVG ${imageResult.output.generatedImage.width}x${imageResult.output.generatedImage.height}]`
  );
  console.log(
    `   - crear_musica:       ${musicResult.output.summaryText} [WAV ${wavBuffer.byteLength} bytes, ${musicResult.output.generatedAudio.noteSequence.length} notas]`
  );
  console.log(`   - canvas:             ${canvasResult.output.summaryText}\n`);

  // 3. Enrutamiento simple y combinado del cerebro de TITÁN (`askTitan`)
  const singleRoute = await askTitan({
    prompt: 'Compón una melodía acústica suave para descansar en el puerto.',
    allowMultiFunction: false,
  });
  assert.equal(singleRoute.mode, 'single');
  assert.deepEqual(singleRoute.selectedFunctions, ['crear_musica']);

  const combinedRoute = await askTitan({
    sessionId: 'titan-demo:combinado',
    prompt:
      'Habla con Vega en One Pice sobre la tormenta, crea una imagen de la escena, compón música épica y prepara unas diapositivas en canvas.',
  });
  assert.equal(combinedRoute.mode, 'combined');
  assert.equal(combinedRoute.selectedFunctions.includes('one_pice'), true);
  assert.equal(combinedRoute.selectedFunctions.includes('crear_imagenes'), true);
  assert.equal(combinedRoute.selectedFunctions.includes('crear_musica'), true);
  assert.equal(combinedRoute.selectedFunctions.includes('canvas'), true);
  assert.equal(combinedRoute.verificationPassed, true);

  console.log('3) Enrutamiento inteligente de TITÁN:');
  console.log(`   - Simple:    ${singleRoute.selectedFunctions.join(', ')}`);
  console.log(
    `   - Combinado: ${combinedRoute.selectedFunctions.join(' -> ')} (${combinedRoute.totalLatencyMs} ms)\n`
  );

  // 4. Memoria de workspace privada y coordinación por áreas
  const titan = createTitanCore({
    workspaceOptions: { maxEntriesPerSession: 8 },
  });

  const areaPlan = await titan.coordinateByArea(
    [
      {
        functionId: 'one_pice',
        input: { prompt: 'Nerea revisa la corriente del norte', botId: 'nerea', sessionId: 'titan-area:1' },
      },
      {
        functionId: 'crear_imagenes',
        input: { prompt: 'Mapa iluminado de corrientes del archipiélago', sessionId: 'titan-area:1' },
      },
      {
        functionId: 'canvas',
        input: { mode: 'code', prompt: 'Programar helper de rumbo seguro', sessionId: 'titan-area:1' },
      },
    ],
    { sessionId: 'titan-area:1', concurrencyLimit: 2 }
  );
  assert.equal(areaPlan.totalTasks, 3);
  assert.equal(areaPlan.completedCount, 3);

  const snapshot = titan.getWorkspaceSnapshot('titan-area:1');
  assert.ok(snapshot && snapshot.entriesCount === 3);
  assert.ok(snapshot.areasTouched.includes('mundo-juego'));
  assert.ok(snapshot.areasTouched.includes('arte-visual'));
  assert.ok(snapshot.areasTouched.includes('estudio-canvas'));

  console.log('4) Memoria de sesión y coordinación por áreas:');
  console.log(`   - Áreas activas: ${snapshot.areasTouched.join(', ')} (${snapshot.entriesCount} registros)`);
  console.log(`   - Nota compartida: ${snapshot.sharedContextNote?.slice(0, 140)}...\n`);

  // 5. Respaldo local ante fallo/timeout + verificación anti-fugas internas
  const resilientTitan = createTitanCore({
    defaultTimeoutMs: 120,
    externalEnhancer: async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      throw new Error('Adaptador externo no disponible');
    },
    onePiceOptions: {
      timeoutMs: 120,
      externalModel: async () => {
        throw new Error('Modelo externo desconectado');
      },
    },
  });

  const recoveredImage = await resilientTitan.runTitanFunction('crear_imagenes', {
    prompt: 'Faro costero bajo lluvia nocturna',
  });
  assert.equal(recoveredImage.status, 'fallback');
  assert.equal(recoveredImage.trace.fallbackUsed, true);
  assert.ok(recoveredImage.output.spec.visualPrompt.includes('Faro costero'));

  const recoveredOnePice = await resilientTitan.runTitanFunction('one_pice', {
    prompt: '¿Qué rumbo tomamos hoy?',
    botId: 'jinbo',
  });
  assert.equal(recoveredOnePice.status, 'fallback');
  assert.equal(recoveredOnePice.trace.fallbackUsed, true);

  const leakCheck = verifyTitanOutput('canvas', {
    kind: 'canvas',
    summaryText: 'Revisa src/titan/titanCore.ts y GEMINI_API_KEY antes de seguir.',
    artifact: {
      mode: 'document',
      title: 'Nota',
      summary: 'Nota',
      blocks: [{ heading: '1', kind: 'section', content: 'Texto limpio' }],
    },
  });
  assert.equal(leakCheck.report.sanitized, true);
  assert.equal(leakCheck.output.summaryText.includes('GEMINI_API_KEY'), false);

  console.log('5) Respaldo local ante fallo/timeout y sanitización verificados OK:');
  console.log(`   - Imagen recuperada: ${recoveredImage.output.summaryText}`);
  console.log(`   - One Pice recuperado: ${recoveredOnePice.output.summaryText}`);
  console.log(`   - Resumen sanitizado: ${leakCheck.output.summaryText}\n`);

  // 6. Laboratorio aislado (`titanLab`) + métricas de rendimiento (`getPerformanceMetrics`)
  const entriesBeforeLab = titan.getWorkspaceSnapshot('titan-area:1')?.entriesCount ?? 0;
  const labReport = await runTitanLabSuite({
    titanCore: titan,
    forceFallback: true,
    timeoutMs: 1500,
  });
  assert.equal(labReport.isolatedMemory, true);
  assert.equal(labReport.totalCases, 4);
  assert.equal(labReport.passedCases, 4);
  assert.equal(labReport.failedCases, 0);
  assert.equal(labReport.fallbackUsedCount, 4);

  // Confirma que el laboratorio NO contaminó la sesión normal existente
  const entriesAfterLab = titan.getWorkspaceSnapshot('titan-area:1')?.entriesCount ?? 0;
  assert.equal(entriesAfterLab, entriesBeforeLab);

  // Verifica timeout corto en laboratorio sobre núcleo resiliente
  const resilientLab = await runTitanLabSuite({
    titanCore: resilientTitan,
    functionFilter: ['crear_imagenes', 'crear_musica'],
    forceFallback: false,
    timeoutMs: 80,
  });
  assert.equal(resilientLab.passedCases, 2);
  assert.equal(resilientLab.fallbackUsedCount, 2);

  // Métricas acumuladas en núcleo `titan` y en instancia compartida
  const titanMetrics = titan.getPerformanceMetrics();
  assert.equal(titanMetrics.system, 'TITÁN');
  assert.ok(titanMetrics.totalRuns >= 7);
  assert.ok(titanMetrics.byFunction.one_pice.runsCount >= 2);
  assert.ok(titanMetrics.byFunction.crear_imagenes.runsCount >= 2);
  assert.ok(titanMetrics.byFunction.crear_musica.runsCount >= 1);
  assert.ok(titanMetrics.byFunction.canvas.runsCount >= 2);
  assert.ok(titanMetrics.maxLatencyMs >= 0);

  const sharedMetrics = getTitanPerformanceMetrics();
  assert.ok(sharedMetrics.totalRuns >= 6);

  console.log('6) Laboratorio aislado y métricas de rendimiento verificados OK:');
  console.log(
    `   - Lab principal: ${labReport.passedCases}/${labReport.totalCases} pasados, avg=${labReport.avgLatencyMs} ms, max=${labReport.maxLatencyMs} ms, sesión intacta=${entriesAfterLab === entriesBeforeLab}`
  );
  console.log(
    `   - Métricas núcleo: totalRuns=${titanMetrics.totalRuns}, fallbacks=${titanMetrics.totalFallbacks}, avg=${titanMetrics.avgLatencyMs} ms, max=${titanMetrics.maxLatencyMs} ms\n`
  );

  // 7. Planificación por departamentos (general sin One Pice y mixta con One Pice) e incompatibilidades
  const generalDeptPlan = await titan.planByDepartments(
    'Ilustración de faro iluminado al atardecer, melodía ambiental synth y resumen en canvas.',
    {
      sessionId: 'titan-plan:general',
      forceFallback: true,
      concurrencyLimit: 2,
    }
  );
  assert.equal(generalDeptPlan.departmentsUsed.includes('mundo-juego'), false);
  assert.equal(generalDeptPlan.departmentsUsed.includes('arte-visual'), true);
  assert.equal(generalDeptPlan.departmentsUsed.includes('audio-musica'), true);
  assert.equal(generalDeptPlan.departmentsUsed.includes('estudio-canvas'), true);
  assert.equal(generalDeptPlan.coherencePassed, true);

  const multiDeptPlan = await titan.planByDepartments(
    'Vega dirige la defensa del barco bajo tormenta, crea una imagen de la escena, compón música de batalla y prepara diapositivas en canvas.',
    {
      sessionId: 'titan-plan:1',
      forceFallback: true,
      concurrencyLimit: 2,
    }
  );
  assert.ok(multiDeptPlan.wavesCount >= 3);
  assert.equal(multiDeptPlan.departmentsUsed.includes('mundo-juego'), true);
  assert.equal(multiDeptPlan.departmentsUsed.includes('arte-visual'), true);
  assert.equal(multiDeptPlan.departmentsUsed.includes('audio-musica'), true);
  assert.equal(multiDeptPlan.departmentsUsed.includes('estudio-canvas'), true);
  assert.equal(multiDeptPlan.coherencePassed, true);
  assert.equal(multiDeptPlan.usedFallback, true);
  assert.equal(multiDeptPlan.targetAtmosphere, 'tormenta');

  const conflictingCustomTasks = [
    {
      id: 't-world',
      department: 'mundo-juego' as const,
      functionId: 'one_pice' as const,
      title: 'Escena de tormenta en alta mar',
      dependsOn: [],
      atmosphereHint: 'tormenta' as const,
      input: {
        mode: 'dialogue' as const,
        dialogue: { botId: 'vega', message: 'Tormenta eléctrica y patrulla marina cerrando el canal.' },
      },
    },
    {
      id: 't-music-calm',
      department: 'audio-musica' as const,
      functionId: 'crear_musica' as const,
      title: 'Música tranquila de puerto',
      dependsOn: ['t-world'],
      atmosphereHint: 'calma' as const,
      input: {
        prompt: 'Melodía acústica calma total para descansar',
        bpm: 75,
        mood: 'sereno',
      },
    },
    {
      id: 't-music-dup',
      department: 'audio-musica' as const,
      functionId: 'crear_musica' as const,
      title: 'Segunda pista duplicada de audio',
      dependsOn: ['t-world'],
      atmosphereHint: 'tormenta' as const,
      input: {
        prompt: 'Ritmo de tormenta en cubierta',
        bpm: 130,
      },
    },
    {
      id: 't-canvas-dep',
      department: 'estudio-canvas' as const,
      functionId: 'canvas' as const,
      title: 'Plan de acción final',
      dependsOn: ['dep-inexistente'],
      input: {
        mode: 'document' as const,
        title: 'Plan de Acción',
        prompt: 'Resumen breve del despliegue por áreas',
      },
    },
  ];

  // 7a. Modo advertencia sin autocorrección (`autoResolveIncompatibilities: false`)
  const warningPlan = await planTitanDepartments('Escena naval bajo tormenta', {
    sessionId: 'titan-plan:warn',
    forceFallback: true,
    autoResolveIncompatibilities: false,
    customTasks: conflictingCustomTasks,
  });
  assert.ok(warningPlan.incompatibilities.length >= 3);
  assert.ok(warningPlan.unresolvedConflictsCount >= 3);
  assert.equal(warningPlan.coherencePassed, false);
  const issueKinds = warningPlan.incompatibilities.map((i) => i.kind);
  assert.equal(issueKinds.includes('atmosphere-conflict'), true);
  assert.equal(
    issueKinds.includes('contradictory-department-task') ||
      issueKinds.includes('duplicate-department-task'),
    true
  );
  assert.equal(issueKinds.includes('missing-dependency'), true);

  // 7b. Modo con autocorrección (`autoResolveIncompatibilities: true`)
  const resolvedPlan = await planTitanDepartments('Escena naval bajo tormenta', {
    sessionId: 'titan-plan:resolved',
    forceFallback: true,
    autoResolveIncompatibilities: true,
    customTasks: conflictingCustomTasks,
  });
  assert.ok(resolvedPlan.incompatibilities.length >= 3);
  assert.equal(resolvedPlan.unresolvedConflictsCount, 0);
  assert.equal(resolvedPlan.coherencePassed, true);
  assert.equal(resolvedPlan.incompatibilities.every((i) => i.resolved), true);
  const resolvedMusicStep = resolvedPlan.steps.find((s) => s.functionId === 'crear_musica');
  assert.ok(resolvedMusicStep && resolvedMusicStep.execution.output.kind === 'crear_musica');
  assert.ok(resolvedMusicStep.execution.output.spec.bpm >= 115);

  console.log('7) Planificación por departamentos y detector de incompatibilidades OK:');
  console.log(
    `   - Multi-depto: ${multiDeptPlan.departmentsUsed.join(', ')} en ${multiDeptPlan.wavesCount} oleadas (${multiDeptPlan.totalLatencyMs} ms)`
  );
  console.log(
    `   - Conflictos detectados (sin resolver): ${warningPlan.incompatibilities.length} (${warningPlan.unresolvedConflictsCount} pendientes)`
  );
  console.log(
    `   - Conflictos autocorregidos: ${resolvedPlan.incompatibilities.length} resueltos, coherencia=${resolvedPlan.coherencePassed}, BPM final=${resolvedMusicStep.execution.output.spec.bpm}\n`
  );

  // 8. Variedad visual real, variedad musical real y planificación libre sin colisiones
  const variedImages = await Promise.all([
    runTitanFunction('crear_imagenes', {
      prompt: 'Duelo de piratas con sables y chispas entre olas agitadas',
      aspectRatio: '16:9',
      forceFallback: true,
    }),
    runTitanFunction('crear_imagenes', {
      prompt: 'Volcán en erupción sobre isla con arrecife al anochecer',
      aspectRatio: '16:9',
      forceFallback: true,
    }),
    runTitanFunction('crear_imagenes', {
      prompt: 'Ciudad futurista nocturna con rascacielos y luces de neón',
      aspectRatio: '4:3',
      forceFallback: true,
    }),
    runTitanFunction('crear_imagenes', {
      prompt: 'Geometría abstracta de prismas y ondas de energía',
      aspectRatio: '1:1',
      forceFallback: true,
    }),
  ]);
  const motifs = variedImages.map((r) => r.output.generatedImage.sceneMotif);
  const svgUrls = new Set(variedImages.map((r) => r.output.generatedImage.dataUrl));
  assert.deepEqual(motifs, ['combat-duel', 'volcano-island', 'city-lights', 'abstract-dynamic']);
  assert.equal(svgUrls.size, 4);

  const variedMusic = await Promise.all([
    runTitanFunction('crear_musica', {
      prompt: 'Tema épico de batalla con percusión intensa y cuerdas',
      forceFallback: true,
    }),
    runTitanFunction('crear_musica', {
      prompt: 'Pista synthwave nocturna con arpegiador y pulso electrónico',
      forceFallback: true,
    }),
    runTitanFunction('crear_musica', {
      prompt: 'Melodía ambiental calmo con piano suave para descansar',
      forceFallback: true,
    }),
    runTitanFunction('crear_musica', {
      prompt: 'Tema folk acústico alegre con violín y guitarra de viaje',
      forceFallback: true,
    }),
  ]);
  const musicProfiles = variedMusic.map((r) => r.output.generatedAudio.styleProfile);
  const musicDataUrls = new Set(variedMusic.map((r) => r.output.generatedAudio.dataUrl));
  assert.deepEqual(musicProfiles, [
    'battle-action',
    'synth-pulse',
    'calm-ambient',
    'folk-voyage',
  ]);
  assert.equal(musicDataUrls.size, 4);

  // Planificación libre sin palabras clave específicas ni colisiones
  const arbitraryFreePlan = await planTitanDepartments(
    'Organizar logística trimestral de talleres creativos comunitarios',
    { sessionId: 'titan-plan:free-arbitrary', forceFallback: true }
  );
  assert.equal(arbitraryFreePlan.departmentsUsed.includes('estudio-canvas'), true);
  assert.equal(arbitraryFreePlan.coherencePassed, true);

  // Detección automática de choque de tono directamente desde texto libre
  const mixedTextWarn = await planTitanDepartments(
    'Ilustración de volcán en erupción bajo tormenta con música tranquila de descanso y plan en canvas',
    {
      sessionId: 'titan-plan:free-clash',
      forceFallback: true,
      autoResolveIncompatibilities: false,
    }
  );
  assert.ok(mixedTextWarn.incompatibilities.some((i) => i.kind === 'atmosphere-conflict'));
  assert.equal(mixedTextWarn.coherencePassed, false);

  const mixedTextFixed = await planTitanDepartments(
    'Ilustración de volcán en erupción bajo tormenta con música tranquila de descanso y plan en canvas',
    {
      sessionId: 'titan-plan:free-fixed',
      forceFallback: true,
      autoResolveIncompatibilities: true,
    }
  );
  assert.equal(mixedTextFixed.coherencePassed, true);
  assert.equal(mixedTextFixed.unresolvedConflictsCount, 0);

  // Ciclo mutuo de dependencias A -> B -> A resuelto de forma segura
  const cyclicPlan = await planTitanDepartments('Coordinación cíclica segura', {
    sessionId: 'titan-plan:cycle',
    forceFallback: true,
    autoResolveIncompatibilities: true,
    customTasks: [
      {
        id: 'cyc-a',
        department: 'arte-visual',
        functionId: 'crear_imagenes',
        title: 'Imagen A',
        dependsOn: ['cyc-b'],
        input: { prompt: 'Duelo de piratas con sables', aspectRatio: '16:9' },
      },
      {
        id: 'cyc-b',
        department: 'estudio-canvas',
        functionId: 'canvas',
        title: 'Canvas B',
        dependsOn: ['cyc-a'],
        input: { mode: 'document', prompt: 'Resumen de escena' },
      },
    ],
  });
  assert.equal(cyclicPlan.coherencePassed, true);
  assert.equal(cyclicPlan.steps.length, 2);

  console.log('8) Variedad real de imagen/música y planificación libre sin colisiones OK:');
  console.log(`   - Motivos visuales únicos: ${motifs.join(', ')}`);
  console.log(`   - Estilos musicales únicos: ${musicProfiles.join(', ')}`);
  console.log(
    `   - Plan libre choque texto -> detectados=${mixedTextWarn.incompatibilities.length}, resueltos=${mixedTextFixed.coherencePassed}, ciclo resuelto=${cyclicPlan.steps.length} pasos\n`
  );

  // 9. Integración de `hybrid-board-module` y `titanBoardBridge` (Tier 1 integrado por defecto, caché L1 y respaldo local)
  const tier1Bridge = createTitanBoardBridge(titan);
  const initialBoardSnap = tier1Bridge.getSnapshot();
  assert.equal(initialBoardSnap.activeProfile, 'tier1_integrated_local');
  assert.equal(initialBoardSnap.tierPreset, 1);
  assert.equal(initialBoardSnap.hasDiscreteGpu, false);
  assert.equal(initialBoardSnap.allowRemoteOffload, false);
  assert.equal(initialBoardSnap.activeMode, 'local');

  const boardCore = createTitanCore({
    boardBridge: createTitanBoardBridge({
      profileName: 'lan_fast',
      allowRemoteOffload: true,
      serverTransport: {
        async ping(target) {
          return target === 'lan' ? { ok: true, rttMs: 4 } : { ok: false, rttMs: 9999 };
        },
        async dispatchRpc() {
          throw new Error('Nodo LAN ocupado o caído');
        },
      },
    }),
  });

  const bridgedSnapshotBefore = boardCore.getBoardSnapshot();
  assert.ok(bridgedSnapshotBefore);
  assert.equal(bridgedSnapshotBefore.activeProfile, 'lan_fast');

  // Sondeo de endpoints antes de invocar para verificar detección LAN alcanzable
  const probeTelemetry = await tier1Bridge.probeEndpoints(50);
  assert.equal(probeTelemetry.lan.reachable, false);
  assert.equal(probeTelemetry.cloud.reachable, false);

  // Primera ejecución Tier 1 (sin caché) + segunda ejecución con hit en caché L1
  const firstCachedRun = await tier1Bridge.runWithBoardPolicy(
    'crear_imagenes',
    { prompt: 'Isla volcánica nocturna con faro minimalista', aspectRatio: '16:9', forceFallback: true },
    { cacheKey: 'img:isla-faro', ttlMs: 15000 }
  );
  assert.equal(firstCachedRun.executedIn, 'local');
  assert.equal(firstCachedRun.fromCache, false);
  assert.equal(firstCachedRun.decision.profile, 'tier1_integrated_local');
  assert.equal(firstCachedRun.execution.output.generatedImage.mimeType, 'image/svg+xml');

  const secondCachedRun = await tier1Bridge.runWithBoardPolicy(
    'crear_imagenes',
    { prompt: 'Isla volcánica nocturna con faro minimalista', aspectRatio: '16:9', forceFallback: true },
    { cacheKey: 'img:isla-faro', ttlMs: 15000 }
  );
  assert.equal(secondCachedRun.executedIn, 'local');
  assert.equal(secondCachedRun.fromCache, true);
  assert.equal(
    secondCachedRun.execution.output.generatedImage.dataUrl,
    firstCachedRun.execution.output.generatedImage.dataUrl
  );

  // Cobertura de las 4 funciones a través del puente Tier 1
  const [onePiceBoard, musicBoard, canvasBoard] = await Promise.all([
    tier1Bridge.runWithBoardPolicy('one_pice', { prompt: 'Vega confirma rumbo costero', botId: 'vega', forceFallback: true }),
    tier1Bridge.runWithBoardPolicy('crear_musica', { prompt: 'Tema ambiental sereno para mapa', forceFallback: true }),
    tier1Bridge.runWithBoardPolicy('canvas', { prompt: 'Checklist de despliegue local', mode: 'document', forceFallback: true }),
  ]);
  assert.equal(onePiceBoard.executedIn, 'local');
  assert.equal(musicBoard.executedIn, 'local');
  assert.equal(canvasBoard.executedIn, 'local');

  const tier1SnapAfter = tier1Bridge.getSnapshot();
  assert.ok(tier1SnapAfter.l1EntryCount >= 1);
  assert.ok(tier1SnapAfter.cacheHits >= 1);

  // Fallback inmediato en `boardCore` cuando el nodo LAN está marcado como alcanzable pero falla en RPC
  const remoteBridge = createTitanBoardBridge(titan, {
    profileName: 'lan_fast',
    allowRemoteOffload: true,
    serverTransport: {
      async ping(target) {
        return target === 'lan' ? { ok: true, rttMs: 3 } : { ok: false, rttMs: 9999 };
      },
      async dispatchRpc() {
        throw new Error('Timeout simulado en nodo LAN');
      },
    },
  });
  await remoteBridge.probeEndpoints(100);
  const remoteFallbackRun = await remoteBridge.runWithBoardPolicy('canvas', {
    prompt: 'Resumen de contingencia ante caída LAN',
    mode: 'document',
    forceFallback: true,
  });
  assert.equal(remoteFallbackRun.usedFallback, true);
  assert.equal(remoteFallbackRun.executedIn, 'local');
  assert.equal(remoteFallbackRun.execution.trace.verification.passed, true);
  const remoteSnap = remoteBridge.getSnapshot();
  assert.ok(remoteSnap.pendingSyncCount >= 1);

  console.log('9) Puente híbrido (`titanBoardBridge` + Tier 1 integrado) verificado OK:');
  console.log(
    `   - Perfil por defecto: ${initialBoardSnap.activeProfile} (GPU dedicada=${initialBoardSnap.hasDiscreteGpu}, hits L1=${tier1SnapAfter.cacheHits})`
  );
  console.log(
    `   - Respaldo ante caída LAN: executedIn=${remoteFallbackRun.executedIn}, usedFallback=${remoteFallbackRun.usedFallback}, pendingSync=${remoteSnap.pendingSyncCount}\n`
  );

  // 10. Compositor abierto y combinable sin limitaciones rígidas (imágenes, música, enrutamiento y plan)
  const marsSpaceship = await runTitanFunction('crear_imagenes', {
    prompt: 'una nave espacial en Marte',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(marsSpaceship.output.spec.composedLayers?.environment, 'mars-desert');
  assert.equal(marsSpaceship.output.spec.composedLayers?.subjects.includes('spaceship'), true);
  assert.equal(marsSpaceship.output.generatedImage.sceneMotif, 'spaceship+mars-desert');
  const marsSvg = decodeURIComponent(marsSpaceship.output.generatedImage.dataUrl);
  assert.equal(marsSvg.includes('data-env="mars-desert"'), true);
  assert.equal(marsSvg.includes('data-subjects="spaceship"'), true);

  const poolSubmarine = await runTitanFunction('crear_imagenes', {
    prompt: 'un submarino bajo de una piscina',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(poolSubmarine.output.spec.composedLayers?.environment, 'pool-water');
  assert.equal(poolSubmarine.output.spec.composedLayers?.subjects.includes('submarine'), true);
  assert.equal(poolSubmarine.output.generatedImage.sceneMotif, 'submarine+pool-water');
  const poolSvg = decodeURIComponent(poolSubmarine.output.generatedImage.dataUrl);
  assert.equal(poolSvg.includes('data-env="pool-water"'), true);
  assert.equal(poolSvg.includes('data-subjects="submarine"'), true);
  assert.notEqual(
    marsSpaceship.output.generatedImage.dataUrl,
    poolSubmarine.output.generatedImage.dataUrl
  );

  const crossSpaceFusion = await runTitanFunction('crear_imagenes', {
    prompt: 'un barco pirata y un robot explorador en el espacio',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(crossSpaceFusion.output.spec.composedLayers?.environment, 'deep-space');
  assert.equal(crossSpaceFusion.output.spec.composedLayers?.subjects.includes('ship'), true);
  assert.equal(crossSpaceFusion.output.spec.composedLayers?.subjects.includes('rover-vehicle'), true);

  const jazzSpaceWaltz = await runTitanFunction('crear_musica', {
    prompt: 'Jazz espacial en 3/4 con flauta y sintetizador',
    forceFallback: true,
  });
  assert.equal(jazzSpaceWaltz.output.spec.timeSignature, '3/4');
  assert.equal(
    jazzSpaceWaltz.output.generatedAudio.styleElements?.includes('jazz-groove'),
    true
  );
  assert.equal(
    jazzSpaceWaltz.output.generatedAudio.styleElements?.includes('space-ambient'),
    true
  );
  const jazzWav = Buffer.from(
    jazzSpaceWaltz.output.generatedAudio.dataUrl.replace('data:audio/wav;base64,', ''),
    'base64'
  );
  assert.equal(jazzWav.subarray(0, 4).toString('ascii'), 'RIFF');

  const bossaLofi = await runTitanFunction('crear_musica', {
    prompt: 'Bossa nova lo-fi nocturna bajo lluvia con guitarra y piano',
    forceFallback: true,
  });
  assert.equal(bossaLofi.output.generatedAudio.styleElements?.includes('folk-voyage'), true);
  assert.equal(bossaLofi.output.generatedAudio.styleElements?.includes('calm-ambient'), true);
  assert.notEqual(
    jazzSpaceWaltz.output.generatedAudio.dataUrl,
    bossaLofi.output.generatedAudio.dataUrl
  );

  const marsRoute = await askTitan({
    prompt: 'Dibuja una nave espacial en Marte',
    allowMultiFunction: false,
    forceFallback: true,
  });
  assert.deepEqual(marsRoute.selectedFunctions, ['crear_imagenes']);

  const poolMusicRoute = await askTitan({
    prompt: 'Un submarino bajo de una piscina con música jazz espacial',
    forceFallback: true,
  });
  assert.equal(poolMusicRoute.selectedFunctions.includes('crear_imagenes'), true);
  assert.equal(poolMusicRoute.selectedFunctions.includes('crear_musica'), true);
  assert.equal(poolMusicRoute.selectedFunctions.includes('one_pice'), false);

  const marsFreePlan = await planTitanDepartments(
    'Una nave espacial en Marte con banda sonora synth ambiental y guion en canvas',
    { sessionId: 'titan-plan:mars-open', forceFallback: true }
  );
  assert.equal(marsFreePlan.coherencePassed, true);
  assert.equal(marsFreePlan.departmentsUsed.includes('arte-visual'), true);
  assert.equal(marsFreePlan.departmentsUsed.includes('audio-musica'), true);
  assert.equal(marsFreePlan.departmentsUsed.includes('estudio-canvas'), true);

  const marsThroughBoard = await tier1Bridge.runWithBoardPolicy('crear_imagenes', {
    prompt: 'una nave espacial en Marte',
    forceFallback: true,
  });
  assert.equal(marsThroughBoard.executedIn, 'local');
  assert.equal(marsThroughBoard.execution.output.generatedImage.sceneMotif, 'spaceship+mars-desert');

  console.log('10) Compositor abierto por capas y combinaciones libres verificados OK:');
  console.log(
    `   - Nave en Marte: ${marsSpaceship.output.generatedImage.sceneMotif} (${marsSpaceship.output.spec.composedLayers?.environment})`
  );
  console.log(
    `   - Submarino en piscina: ${poolSubmarine.output.generatedImage.sceneMotif} (${poolSubmarine.output.spec.composedLayers?.environment})`
  );
  console.log(
    `   - Fusión musical: ${jazzSpaceWaltz.output.spec.genre} (${jazzSpaceWaltz.output.spec.timeSignature}, ${jazzSpaceWaltz.output.spec.bpm} BPM)\n`
  );

  // 11. Coherencia visual estricta (sin alucinaciones), preservación en planificador, audio denso, edición Canvas y flujo coordinado
  const sharksImage = await runTitanFunction('crear_imagenes', {
    prompt: 'tiburones en el mar',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(sharksImage.output.spec.composedLayers?.environment, 'open-sea');
  assert.equal(sharksImage.output.spec.composedLayers?.subjects.includes('shark'), true);
  assert.equal(sharksImage.output.generatedImage.sceneMotif, 'shark+open-sea');
  const sharksSvg = decodeURIComponent(sharksImage.output.generatedImage.dataUrl);
  assert.equal(sharksSvg.includes('data-subjects="shark"'), true);
  assert.equal(sharksSvg.includes('url(#sunGlow)'), false);
  assert.equal(sharksSvg.includes('url(#planetGrad)'), false);

  const airplaneImage = await runTitanFunction('crear_imagenes', {
    prompt: 'avión',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(airplaneImage.output.spec.composedLayers?.environment, 'sky-clouds');
  assert.equal(airplaneImage.output.spec.composedLayers?.subjects.includes('airplane'), true);
  assert.equal(airplaneImage.output.generatedImage.sceneMotif, 'airplane+sky-clouds');
  const airplaneSvg = decodeURIComponent(airplaneImage.output.generatedImage.dataUrl);
  assert.equal(airplaneSvg.includes('data-subjects="airplane"'), true);
  assert.equal(airplaneSvg.includes('url(#sunGlow)'), false);
  assert.equal(airplaneSvg.includes('url(#planetGrad)'), false);

  // Nave en Marte y submarino en piscina tampoco deben insertar soles/anillos no solicitados
  assert.equal(marsSvg.includes('url(#sunGlow)'), false);
  assert.equal(marsSvg.includes('url(#planetGrad)'), false);
  assert.equal(poolSvg.includes('url(#sunGlow)'), false);
  assert.equal(poolSvg.includes('url(#planetGrad)'), false);

  // Cuando el usuario SÍ pide atardecer/sol, se mantiene el sol cálido
  const sunsetSvg = decodeURIComponent(imageResult.output.generatedImage.dataUrl);
  assert.equal(sunsetSvg.includes('url(#sunGlow)'), true);

  // Planificador conserva intacto el prompt original (piratas, tormenta, sables) incluso tras resolver conflicto
  const preservedPlan = await planTitanDepartments(
    'Duelo de piratas con sables bajo tormenta con imagen y música calma total y plan en canvas',
    {
      sessionId: 'titan-plan:preserve-prompt',
      forceFallback: true,
      autoResolveIncompatibilities: true,
    }
  );
  const visualDeptStep = preservedPlan.steps.find((s) => s.functionId === 'crear_imagenes');
  assert.ok(visualDeptStep && visualDeptStep.execution.output.kind === 'crear_imagenes');
  const preservedPrompt = visualDeptStep.execution.output.spec.visualPrompt.toLowerCase();
  assert.equal(preservedPrompt.includes('piratas'), true);
  assert.equal(preservedPrompt.includes('tormenta'), true);
  assert.equal(preservedPrompt.includes('sables'), true);

  // Mayor densidad armónica y duración segura en `crear_musica`
  assert.ok(musicResult.output.generatedAudio.durationSec >= 8.0);
  assert.ok(musicResult.output.generatedAudio.durationSec <= 12.5);
  assert.ok(musicResult.output.generatedAudio.noteSequence.length >= 24);
  const musicVoices = new Set(musicResult.output.generatedAudio.noteSequence.map((n) => n.voice));
  assert.equal(musicVoices.has('bass'), true);
  assert.equal(musicVoices.has('pad'), true);
  assert.equal(musicVoices.has('lead'), true);

  // Edición directa por bloques en `canvas`
  const editedCanvas = await runTitanFunction('canvas', {
    action: 'edit',
    mode: canvasResult.output.artifact.mode,
    title: canvasResult.output.artifact.title,
    prompt: 'Actualizar bloque operativo',
    existingArtifact: canvasResult.output.artifact,
    blockUpdates: [
      {
        index: 1,
        heading: 'Diapositiva 2 · Flujo Editado',
        content: 'Contenido actualizado directamente desde editor modular.',
      },
    ],
    forceFallback: true,
  });
  assert.equal(editedCanvas.output.artifact.blocks.length, 3);
  assert.equal(editedCanvas.output.artifact.blocks[1].heading, 'Diapositiva 2 · Flujo Editado');
  assert.equal(
    editedCanvas.output.artifact.blocks[1].content,
    'Contenido actualizado directamente desde editor modular.'
  );
  assert.equal(
    editedCanvas.output.artifact.blocks[0].content,
    canvasResult.output.artifact.blocks[0].content
  );

  // Flujo coordinado multi-función (`runWorkflow` / `runTitanWorkflow`) con propagación de contexto y puente Tier 1
  const wfCore = createTitanCore({
    boardBridge: createTitanBoardBridge(),
  });
  const wfResult = await wfCore.runWorkflow({
    goal: 'Tiburones en el mar bajo cielo tormentoso con música épica y plan en canvas',
    sessionId: 'titan-wf:1',
    forceFallback: true,
  });
  assert.ok(wfResult.steps.length >= 3);
  assert.equal(wfResult.verificationPassed, true);
  assert.equal(wfResult.boardSnapshot?.activeProfile, 'tier1_integrated_local');
  const wfCanvasStep = wfResult.steps.find((s) => s.functionId === 'canvas');
  assert.ok(wfCanvasStep && wfCanvasStep.contextPassedIn.includes('Contexto previo:'));

  const sharedWf = await runTitanWorkflow({
    goal: 'Un avión entre nubes y música synthwave en canvas',
    steps: [
      { functionId: 'crear_imagenes' },
      { functionId: 'crear_musica' },
      { functionId: 'canvas' },
    ],
    forceFallback: true,
  });
  assert.equal(sharedWf.steps.length, 3);
  assert.equal(sharedWf.steps[0].execution.output.kind, 'crear_imagenes');
  assert.equal(
    sharedWf.steps[0].execution.output.generatedImage.sceneMotif,
    'airplane+sky-clouds'
  );

  console.log('11) Coherencia visual, preservación de prompt, audio denso, edición Canvas y workflow coordinado OK:');
  console.log(
    `   - Tiburones/Avión sin soles ni anillos falsos: ${sharksImage.output.generatedImage.sceneMotif}, ${airplaneImage.output.generatedImage.sceneMotif}`
  );
  console.log(
    `   - Audio denso: ${musicResult.output.generatedAudio.durationSec}s (${musicResult.output.generatedAudio.noteSequence.length} eventos)`
  );
  console.log(
    `   - Workflow coordinado: ${wfResult.steps.length} pasos, verificación=${wfResult.verificationPassed}, perfil=${wfResult.boardSnapshot?.activeProfile}\n`
  );

  // 12. Generación al vuelo en 4 etapas (ejes -> expansión coherente -> composición espacial -> síntesis con límite SVG y WAV)
  const axesBalloon = readVisualAxes('un globo aerostático sobre un cañón al amanecer');
  assert.equal(axesBalloon.environmentAxis.environment, 'desert-dunes');
  assert.equal(axesBalloon.environmentAxis.terrainModifier, 'canyon');
  assert.equal(axesBalloon.entitiesAxis.openEntityTokens.includes('globo_aerostatico'), true);
  assert.equal(axesBalloon.lightingAtmosphereAxis.requestedCelestials.sun, true);
  const planBalloon = expandCoherentVisualPlan(axesBalloon);
  assert.equal(planBalloon.entities[0].archetype, 'open-dynamic');
  assert.equal(planBalloon.entities[0].bodyForm, 'balloon-dome');
  const compBalloon = composeOpenScene(axesBalloon, planBalloon, 800, 450);
  const silBalloon = buildDynamicEntitySilhouette(
    compBalloon.slots[0].entity,
    compBalloon.slots[0].slot,
    axesBalloon.lightingAtmosphereAxis.palette,
    () => 0.5,
    { width: 800, height: 450, horizonY: compBalloon.horizonY }
  );
  assert.equal(silBalloon.includes('data-dynamic-entity="globo aerostatico"'), true);

  const balloonImg = await runTitanFunction('crear_imagenes', {
    prompt: 'un globo aerostático sobre un cañón al amanecer',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.ok(balloonImg.output.spec.composedLayers?.axes?.dynamicEntities.includes('globo_aerostatico'));
  assert.ok(
    typeof balloonImg.output.generatedImage.primitiveCount === 'number' &&
      balloonImg.output.generatedImage.primitiveCount <= MAX_SVG_PRIMITIVES
  );

  // Entidades no prearmadas adicionales sin soles/anillos falsos
  const trainGlacier = await runTitanFunction('crear_imagenes', {
    prompt: 'un tren eléctrico cruzando un glaciar nocturno',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  const trainSvg = decodeURIComponent(trainGlacier.output.generatedImage.dataUrl);
  assert.equal(trainGlacier.output.spec.composedLayers?.environment, 'forest-valley');
  assert.equal(trainSvg.includes('data-dynamic-entity="tren"'), true);
  assert.equal(trainSvg.includes('url(#sunGlow)'), false);
  assert.equal(trainSvg.includes('url(#planetGrad)'), false);
  assert.ok(
    typeof trainGlacier.output.generatedImage.primitiveCount === 'number' &&
      trainGlacier.output.generatedImage.primitiveCount <= MAX_SVG_PRIMITIVES
  );

  const hourglassImg = await runTitanFunction('crear_imagenes', {
    prompt: 'un reloj de arena de cristal flotando',
    aspectRatio: '1:1',
    forceFallback: true,
  });
  const hourglassSvg = decodeURIComponent(hourglassImg.output.generatedImage.dataUrl);
  assert.equal(hourglassSvg.includes('data-dynamic-entity="reloj arena"'), true);
  assert.equal(hourglassSvg.includes('url(#sunGlow)'), false);
  assert.equal(hourglassSvg.includes('url(#planetGrad)'), false);
  assert.notEqual(trainGlacier.output.generatedImage.dataUrl, hourglassImg.output.generatedImage.dataUrl);

  // Verificación explícita de presupuesto sano de primitivas en escenas existentes
  assert.ok((marsSpaceship.output.generatedImage.primitiveCount ?? 0) <= MAX_SVG_PRIMITIVES);
  assert.ok((poolSubmarine.output.generatedImage.primitiveCount ?? 0) <= MAX_SVG_PRIMITIVES);

  // Motor musical al vuelo en 4 etapas sobre prompt inusual
  const tangoAxes = readMusicAxes('Tango cibernético en 3/4 con bandoneón y bajo sintético');
  assert.equal(tangoAxes.rhythmAxis.timeSignature, '3/4');
  assert.equal(tangoAxes.styleElements.includes('synth-pulse'), true);
  assert.equal(tangoAxes.styleElements.includes('mystery-cinematic'), true);

  const tangoMusic = await runTitanFunction('crear_musica', {
    prompt: 'Tango cibernético en 3/4 con bandoneón y bajo sintético',
    forceFallback: true,
  });
  assert.equal(tangoMusic.output.spec.timeSignature, '3/4');
  assert.ok(tangoMusic.output.spec.compositionAxes?.harmony);
  assert.ok(tangoMusic.output.spec.compositionAxes?.melody);
  assert.ok(tangoMusic.output.generatedAudio.noteSequence.length >= 24);
  const tangoWav = Buffer.from(
    tangoMusic.output.generatedAudio.dataUrl.replace('data:audio/wav;base64,', ''),
    'base64'
  );
  assert.equal(tangoWav.subarray(0, 4).toString('ascii'), 'RIFF');
  const tangoTimeline = composeMusicTimeline(
    {
      primaryProfile: tangoAxes.primaryProfile,
      styleElements: tangoAxes.styleElements,
      genreLabel: tangoAxes.timbreTextureAxis.genreLabel,
      moodLabel: tangoAxes.timbreTextureAxis.moodLabel,
      bpm: tangoAxes.rhythmAxis.bpm,
      musicalKey: tangoAxes.harmonyAxis.musicalKey,
      rootMidi: tangoAxes.harmonyAxis.rootMidi,
      scaleMode: tangoAxes.harmonyAxis.scaleMode,
      timeSignature: tangoAxes.rhythmAxis.timeSignature,
      instruments: tangoAxes.timbreTextureAxis.instruments,
      leadTimbre: tangoAxes.timbreTextureAxis.leadTimbre,
      arpDensity: tangoAxes.melodyAxis.arpDensity,
      grooveSyncopation: tangoAxes.rhythmAxis.grooveSyncopation,
      percussionIntensity: tangoAxes.rhythmAxis.percussionIntensity,
      energy: tangoAxes.melodyAxis.energy,
      lyricHook: 'test',
      axes: tangoAxes,
    }
  );
  assert.ok(tangoTimeline.noteSequence.length >= 24);

  console.log('12) Motor al vuelo en 4 etapas (ejes, entidades abiertas, límite SVG y audio) OK:');
  console.log(
    `   - Globo/Tren/Reloj: primitivas=${balloonImg.output.generatedImage.primitiveCount}/${trainGlacier.output.generatedImage.primitiveCount}/${hourglassImg.output.generatedImage.primitiveCount} (<= ${MAX_SVG_PRIMITIVES})`
  );
  console.log(
    `   - Música 4 etapas: ${tangoMusic.output.spec.genre} (${tangoMusic.output.spec.compositionAxes?.melody})`
  );

  // 13. Adaptadores reales de imagen y música con respaldo local inmediato ante offline/error/timeout/política Tier 1
  const fakePngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const fakeAudioDataUrl = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA';

  // 13a. Validación SSRF de endpoints HTTP
  assert.equal(isSafeAdapterEndpointUrl('https://media.ejemplo-seguro.com/v1/image'), true);
  assert.equal(isSafeAdapterEndpointUrl('http://127.0.0.1:8080/internal'), false);
  assert.equal(isSafeAdapterEndpointUrl('http://localhost:3000/secret'), false);
  assert.equal(isSafeAdapterEndpointUrl('file:///etc/passwd'), false);

  // 13b. Ejecución exitosa de adaptadores HTTP configurados (con mock fetch y cabecera Bearer)
  let capturedAuthHeader = '';
  const httpImageAdapter = createHttpImageAdapter({
    name: 'mock-http-vision',
    endpointUrl: 'https://api.ejemplo-creativo.com/images',
    authToken: 'token-demo-privado',
    fetchFn: (async (_url, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedAuthHeader = headers.Authorization ?? '';
      return new Response(
        JSON.stringify({
          dataUrl: fakePngDataUrl,
          mimeType: 'image/png',
          width: 1024,
          height: 576,
          summaryText: 'Imagen real producida por adaptador HTTP remoto.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  const httpMusicAdapter = createHttpMusicAdapter({
    name: 'mock-http-audio',
    endpointUrl: 'https://api.ejemplo-creativo.com/music',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          dataUrl: fakeAudioDataUrl,
          mimeType: 'audio/mpeg',
          durationSec: 24,
          sampleRate: 44100,
          channels: 2,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  const adapterCore = createTitanCore({
    imageAdapter: httpImageAdapter,
    musicAdapter: httpMusicAdapter,
    allowRemoteOffload: true,
    mediaTimeoutMs: 400,
  });

  const remoteImgRes = await adapterCore.runTitanFunction('crear_imagenes', {
    prompt: 'Una nave espacial aterrizando en Marte',
    aspectRatio: '16:9',
  });
  assert.equal(capturedAuthHeader, 'Bearer token-demo-privado');
  assert.equal(remoteImgRes.status, 'ok');
  assert.equal(remoteImgRes.trace.provider, 'titan-hybrid');
  assert.equal(remoteImgRes.trace.fallbackUsed, false);
  assert.equal(remoteImgRes.trace.mediaOrigin, 'remote-adapter');
  assert.equal(remoteImgRes.trace.mediaAdapterName, 'mock-http-vision');
  assert.equal(remoteImgRes.output.generatedImage.origin, 'remote-adapter');
  assert.equal(remoteImgRes.output.generatedImage.mimeType, 'image/png');
  assert.equal(remoteImgRes.output.generatedImage.dataUrl, fakePngDataUrl);
  assert.equal(remoteImgRes.trace.verification.passed, true);

  const remoteMusicRes = await adapterCore.runTitanFunction('crear_musica', {
    prompt: 'Pista synthwave épica nocturna',
    bpm: 118,
  });
  assert.equal(remoteMusicRes.status, 'ok');
  assert.equal(remoteMusicRes.trace.provider, 'titan-hybrid');
  assert.equal(remoteMusicRes.trace.fallbackUsed, false);
  assert.equal(remoteMusicRes.trace.mediaOrigin, 'remote-adapter');
  assert.equal(remoteMusicRes.output.generatedAudio.origin, 'remote-adapter');
  assert.equal(remoteMusicRes.output.generatedAudio.mimeType, 'audio/mpeg');
  assert.equal(remoteMusicRes.output.generatedAudio.dataUrl, fakeAudioDataUrl);
  assert.equal(remoteMusicRes.trace.verification.passed, true);

  // 13c. Respeto estricto a `forceFallback` y política Tier 1 (`allowRemoteOffload=false`)
  const forcedLocalRes = await adapterCore.runTitanFunction('crear_imagenes', {
    prompt: 'Un faro sobre el mar',
    forceFallback: true,
  });
  assert.equal(forcedLocalRes.status, 'fallback');
  assert.equal(forcedLocalRes.trace.fallbackUsed, true);
  assert.equal(forcedLocalRes.trace.mediaOrigin, 'local-fallback');
  assert.equal(forcedLocalRes.output.generatedImage.origin, 'local-fallback');
  assert.equal(forcedLocalRes.output.generatedImage.mimeType, 'image/svg+xml');

  const tier1Core = createTitanCore({
    imageAdapter: httpImageAdapter,
    musicAdapter: httpMusicAdapter,
    boardBridge: createTitanBoardBridge(), // Tier 1 integrado: allowRemoteOffload=false por defecto
  });
  const tier1BlockedRes = await tier1Core.runTitanFunction('crear_musica', {
    prompt: 'Jazz nocturno suave',
  });
  assert.equal(tier1BlockedRes.status, 'fallback');
  assert.equal(tier1BlockedRes.trace.mediaOrigin, 'local-fallback');
  assert.equal(tier1BlockedRes.output.generatedAudio.origin, 'local-fallback');
  assert.equal(tier1BlockedRes.output.generatedAudio.mimeType, 'audio/wav');

  // 13d. Respaldo inmediato ante modo offline, error remoto y timeout corto
  const offlineResolution = await executeImageWithFallback(
    { prompt: 'Ciudad nocturna' },
    remoteImgRes.output.spec,
    forcedLocalRes.output.generatedImage,
    httpImageAdapter,
    { allowRemoteOffload: true, isOnline: false }
  );
  assert.equal(offlineResolution.origin, 'local-fallback');
  assert.equal(offlineResolution.fallbackUsed, true);
  assert.ok(offlineResolution.fallbackReason?.includes('Sin conexión'));

  const failingCore = createTitanCore({
    imageAdapter: createCustomImageAdapter('failing-image-adapter', async () => {
      throw new Error('Servicio remoto caído https://secret-host.internal/v1 Bearer abc123');
    }),
    musicAdapter: createCustomMusicAdapter('slow-music-adapter', async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      return { dataUrl: fakeAudioDataUrl, mimeType: 'audio/mpeg' };
    }),
    allowRemoteOffload: true,
  });

  const errorFallbackRes = await failingCore.runTitanFunction('crear_imagenes', {
    prompt: 'Tiburones en el mar abierto',
  });
  assert.equal(errorFallbackRes.status, 'fallback');
  assert.equal(errorFallbackRes.trace.mediaOrigin, 'local-fallback');
  assert.equal(errorFallbackRes.output.generatedImage.mimeType, 'image/svg+xml');
  assert.equal(errorFallbackRes.trace.fallbackReason?.includes('secret-host.internal'), false);
  assert.equal(errorFallbackRes.trace.fallbackReason?.includes('abc123'), false);

  const timeoutFallbackRes = await failingCore.runTitanFunction('crear_musica', {
    prompt: 'Tema orquestal en calma',
    timeoutMs: 35,
  });
  assert.equal(timeoutFallbackRes.status, 'fallback');
  assert.equal(timeoutFallbackRes.trace.mediaOrigin, 'local-fallback');
  assert.equal(timeoutFallbackRes.output.generatedAudio.mimeType, 'audio/wav');
  assert.ok(timeoutFallbackRes.trace.fallbackReason?.includes('Timeout'));
  const fallbackWavBuf = Buffer.from(
    timeoutFallbackRes.output.generatedAudio.dataUrl.replace('data:audio/wav;base64,', ''),
    'base64'
  );
  assert.equal(fallbackWavBuf.subarray(0, 4).toString('ascii'), 'RIFF');

  // 13e. Compatibilidad conjunta con `one_pice`, `canvas`, `planByDepartments` y `runWorkflow`
  const mixedPlan = await adapterCore.planByDepartments(
    'Robina consulta el poneglifo con imagen de ruinas, música de misterio y plan en canvas',
    {
      sessionId: 'titan-adapters:plan',
      allowRemoteOffload: true,
    }
  );
  assert.equal(mixedPlan.coherencePassed, true);
  assert.equal(mixedPlan.steps.some((s) => s.functionId === 'one_pice'), true);
  assert.equal(mixedPlan.steps.some((s) => s.functionId === 'crear_imagenes'), true);
  assert.equal(mixedPlan.steps.some((s) => s.functionId === 'crear_musica'), true);
  assert.equal(mixedPlan.steps.some((s) => s.functionId === 'canvas'), true);
  const planImgStep = mixedPlan.steps.find((s) => s.functionId === 'crear_imagenes');
  assert.equal(planImgStep?.execution.trace.mediaOrigin, 'remote-adapter');

  const mixedWorkflow = await adapterCore.runWorkflow({
    goal: 'Escena de volcán con pista synth y resumen final en canvas',
    sessionId: 'titan-adapters:wf',
    allowRemoteOffload: true,
    useBoardPolicy: true,
  });
  assert.equal(mixedWorkflow.verificationPassed, true);
  assert.equal(mixedWorkflow.steps.length >= 3, true);

  console.log('13) Adaptadores reales de imagen/música y respaldo local inmediato OK:');
  console.log(
    `   - Remoto OK: ${remoteImgRes.trace.mediaAdapterName} (${remoteImgRes.output.generatedImage.mimeType}) y ${remoteMusicRes.trace.mediaAdapterName} (${remoteMusicRes.output.generatedAudio.mimeType})`
  );
  console.log(
    `   - Respaldo automático (Tier 1 / offline / error / timeout): ${tier1BlockedRes.trace.mediaOrigin}, ${offlineResolution.origin}, ${errorFallbackRes.trace.mediaOrigin}, ${timeoutFallbackRes.trace.mediaOrigin}`
  );

  // 14. Endpoints locales loopback reales (/api/titan/local-media-adapter/image y /music) + respaldo ante fallo/timeout
  assert.equal(
    isApprovedLoopbackMediaAdapterUrl('http://127.0.0.1:3000/api/titan/local-media-adapter/image'),
    true
  );
  assert.equal(
    isSafeAdapterEndpointUrl('http://127.0.0.1:3000/api/titan/local-media-adapter/music'),
    true
  );
  assert.equal(isSafeAdapterEndpointUrl('http://127.0.0.1:3000/api/health'), false);

  let modeFlag: 'ok' | 'http-error' | 'timeout' = 'ok';
  const loopbackServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      if (modeFlag === 'http-error') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Fallo simulado en endpoint loopback' }));
        return;
      }
      if (modeFlag === 'timeout') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ dataUrl: fakePngDataUrl }));
          }
        }, 250);
        return;
      }

      try {
        const parsed = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        if (req.url === '/api/titan/local-media-adapter/image' && req.method === 'POST') {
          const payload = runLocalLoopbackImageAdapter(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
          return;
        }
        if (req.url === '/api/titan/local-media-adapter/music' && req.method === 'POST') {
          const payload = runLocalLoopbackMusicAdapter(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Ruta no encontrada' }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Bad request' }));
      }
    });
  });

  await new Promise<void>((resolve) => loopbackServer.listen(0, '127.0.0.1', () => resolve()));
  const address = loopbackServer.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const prevImgUrl = process.env.TITAN_IMAGE_ADAPTER_URL;
  const prevMusicUrl = process.env.TITAN_MUSIC_ADAPTER_URL;
  const prevAllowRemote = process.env.TITAN_ALLOW_REMOTE_MEDIA;
  const prevTimeout = process.env.TITAN_MEDIA_TIMEOUT_MS;

  try {
    process.env.TITAN_IMAGE_ADAPTER_URL = `${baseUrl}/api/titan/local-media-adapter/image`;
    process.env.TITAN_MUSIC_ADAPTER_URL = `${baseUrl}/api/titan/local-media-adapter/music`;
    process.env.TITAN_ALLOW_REMOTE_MEDIA = 'true';
    process.env.TITAN_MEDIA_TIMEOUT_MS = '800';

    const serverBundle = createServerTitanMediaAdapters();
    assert.equal(serverBundle.imageConfigured, true);
    assert.equal(serverBundle.musicConfigured, true);
    assert.equal(serverBundle.allowRemoteOffloadDefault, true);

    const loopbackCore = createTitanCore({
      imageAdapter: serverBundle.imageAdapter,
      musicAdapter: serverBundle.musicAdapter,
      mediaTimeoutMs: serverBundle.timeoutMs,
      boardBridge: createTitanBoardBridge({
        allowRemoteOffload: serverBundle.allowRemoteOffloadDefault,
      }),
    });

    // 14a. Flujo completo HTTP loopback OK para imagen y música
    const loopImg = await loopbackCore.runTitanFunction('crear_imagenes', {
      prompt: 'Un submarino amarillo navegando un arrecife luminoso',
      aspectRatio: '16:9',
    });
    assert.equal(loopImg.status, 'ok');
    assert.equal(loopImg.trace.provider, 'titan-hybrid');
    assert.equal(loopImg.trace.mediaOrigin, 'remote-adapter');
    assert.equal(loopImg.trace.mediaAdapterName, 'titan-loopback-image-adapter');
    assert.equal(loopImg.output.generatedImage.origin, 'remote-adapter');
    assert.equal(loopImg.output.generatedImage.mimeType, 'image/svg+xml');
    assert.equal(loopImg.trace.verification.passed, true);

    const loopMusic = await loopbackCore.runTitanFunction('crear_musica', {
      prompt: 'Melodía synthwave marina en calma nocturna',
      bpm: 108,
    });
    assert.equal(loopMusic.status, 'ok');
    assert.equal(loopMusic.trace.provider, 'titan-hybrid');
    assert.equal(loopMusic.trace.mediaOrigin, 'remote-adapter');
    assert.equal(loopMusic.trace.mediaAdapterName, 'titan-loopback-music-adapter');
    assert.equal(loopMusic.output.generatedAudio.origin, 'remote-adapter');
    assert.equal(loopMusic.output.generatedAudio.mimeType, 'audio/wav');
    const loopWavBuf = Buffer.from(
      loopMusic.output.generatedAudio.dataUrl.replace('data:audio/wav;base64,', ''),
      'base64'
    );
    assert.equal(loopWavBuf.subarray(0, 4).toString('ascii'), 'RIFF');

    // 14b. Política Tier 1 deshabilitada (allowRemoteOffload=false) y forceFallback=true saltan HTTP loopback
    const loopBlocked = await loopbackCore.runTitanFunction('crear_imagenes', {
      prompt: 'Faro costero',
      allowRemoteOffload: false,
    });
    assert.equal(loopBlocked.status, 'fallback');
    assert.equal(loopBlocked.trace.mediaOrigin, 'local-fallback');

    // 14c. Respaldo inmediato ante error HTTP 500 del endpoint loopback
    modeFlag = 'http-error';
    const loopHttpError = await loopbackCore.runTitanFunction('crear_imagenes', {
      prompt: 'Avión entre nubes altas',
    });
    assert.equal(loopHttpError.status, 'fallback');
    assert.equal(loopHttpError.trace.mediaOrigin, 'local-fallback');
    assert.equal(loopHttpError.output.generatedImage.origin, 'local-fallback');
    assert.ok(loopHttpError.trace.fallbackReason?.includes('500'));

    // 14d. Respaldo inmediato ante timeout corto en endpoint loopback lento
    modeFlag = 'timeout';
    const loopTimeout = await loopbackCore.runTitanFunction('crear_musica', {
      prompt: 'Tema épico de aventura',
      timeoutMs: 40,
    });
    assert.equal(loopTimeout.status, 'fallback');
    assert.equal(loopTimeout.trace.mediaOrigin, 'local-fallback');
    assert.equal(loopTimeout.output.generatedAudio.origin, 'local-fallback');
    assert.ok(loopTimeout.trace.fallbackReason?.includes('Timeout'));

    console.log('14) Endpoints HTTP loopback locales y respaldo inmediato OK:');
    console.log(
      `   - Loopback OK: ${loopImg.trace.mediaAdapterName} + ${loopMusic.trace.mediaAdapterName}`
    );
    console.log(
      `   - Respaldo ante política/HTTP500/timeout: ${loopBlocked.trace.mediaOrigin}, ${loopHttpError.trace.mediaOrigin}, ${loopTimeout.trace.mediaOrigin}\n`
    );
  } finally {
    if (prevImgUrl === undefined) delete process.env.TITAN_IMAGE_ADAPTER_URL;
    else process.env.TITAN_IMAGE_ADAPTER_URL = prevImgUrl;
    if (prevMusicUrl === undefined) delete process.env.TITAN_MUSIC_ADAPTER_URL;
    else process.env.TITAN_MUSIC_ADAPTER_URL = prevMusicUrl;
    if (prevAllowRemote === undefined) delete process.env.TITAN_ALLOW_REMOTE_MEDIA;
    else process.env.TITAN_ALLOW_REMOTE_MEDIA = prevAllowRemote;
    if (prevTimeout === undefined) delete process.env.TITAN_MEDIA_TIMEOUT_MS;
    else process.env.TITAN_MEDIA_TIMEOUT_MS = prevTimeout;
    await new Promise<void>((resolve) => loopbackServer.close(() => resolve()));
  }

  // 15. Paridad uniforme de trace.origin, métricas remoteCount/localFallbackCount y coherencia global
  const parityCore = createTitanCore({
    onePiceOptions: {
      externalModel: async ({ message }) => ({
        reply: `Anotado en bitácora: vigilo "${message.slice(0, 40)}" con la tripulación.`,
      }),
    },
    externalEnhancer: async (functionId, input, localDraft) => {
      if (functionId === 'canvas' && localDraft.kind === 'canvas') {
        return {
          artifact: {
            ...localDraft.artifact,
            summary: `Canvas remoto optimizado para ${(input as { prompt: string }).prompt}`,
          },
        } as unknown as Partial<typeof localDraft>;
      }
      return undefined;
    },
    imageAdapter: createCustomImageAdapter('parity-vision', async () => ({
      dataUrl: fakePngDataUrl,
      mimeType: 'image/png',
      width: 1280,
      height: 720,
    })),
    musicAdapter: createCustomMusicAdapter('parity-audio', async () => ({
      dataUrl: fakeAudioDataUrl,
      mimeType: 'audio/mpeg',
      durationSec: 18,
    })),
    allowRemoteOffload: true,
  });

  const pOneRemote = await parityCore.runTitanFunction('one_pice', {
    prompt: 'Nerea, revisa la corriente del arrecife norte.',
  });
  const pOneLocal = await parityCore.runTitanFunction('one_pice', {
    prompt: 'Nerea, revisa la corriente del arrecife norte.',
    forceFallback: true,
  });
  const pImgRemote = await parityCore.runTitanFunction('crear_imagenes', {
    prompt: 'Submarino en arrecife coralino',
  });
  const pMusicLocal = await parityCore.runTitanFunction('crear_musica', {
    prompt: 'Tema marino relajado',
    allowRemoteOffload: false,
  });
  const pCanvasRemote = await parityCore.runTitanFunction('canvas', {
    prompt: 'Plan de exploración submarina',
  });

  assert.equal(pOneRemote.trace.origin, 'remote-adapter');
  assert.equal(pOneLocal.trace.origin, 'local-fallback');
  assert.equal(pImgRemote.trace.origin, 'remote-adapter');
  assert.equal(pMusicLocal.trace.origin, 'local-fallback');
  assert.equal(pCanvasRemote.trace.origin, 'remote-adapter');

  const parityMetrics = parityCore.getPerformanceMetrics();
  assert.equal(parityMetrics.totalRuns, 5);
  assert.equal(parityMetrics.totalRemoteRuns, 3);
  assert.equal(parityMetrics.totalLocalFallbacks, 2);
  assert.equal(parityMetrics.byFunction.one_pice.remoteCount, 1);
  assert.equal(parityMetrics.byFunction.one_pice.localFallbackCount, 1);
  assert.equal(parityMetrics.byFunction.crear_imagenes.remoteCount, 1);
  assert.equal(parityMetrics.byFunction.crear_musica.localFallbackCount, 1);
  assert.equal(parityMetrics.byFunction.canvas.remoteCount, 1);

  // 15b. Coherencia en reasoningChain, hallucinationGuard y aislamiento de prompt en titanWorkflow
  const sampleDialogueCtx: NormalizedDialogueContext = {
    message: 'Exploremos el arrecife submarino con faroles',
    botName: 'Robina',
    role: 'Arqueóloga',
    tone: 'analítico',
    mood: 'curioso',
    affinityBand: 'cercano',
    characterId: 'robina',
    subjectType: 'crew',
    isCatalogCharacter: true,
    isCrewMember: true,
    characterSpeechStyle: '',
    characterCatchphrases: [],
    characterQuirks: '',
    characterReactionAngles: {
      saludo: '',
      lore: '',
      rumbo: '',
      combate: '',
      comercio: '',
      mision: '',
      ayuda: '',
      despedida: '',
      general: '',
    },
    characterWorldLink: '',
    characterSampleReplies: [],
    worldSummary: '',
    relevantWorldFacts: [],
    toolObservations: [],
    history: [],
    hasExplicitHistory: false,
    maxHistoryTurns: 8,
    source: 'test',
    forceFallback: true,
  };
  const chainResult = await runReasoningChain(sampleDialogueCtx, { timeoutMs: 100 });
  assert.equal(chainResult.steps.length, 3);
  assert.equal(chainResult.steps[0].summary.includes('arrecife'), true);
  assert.equal(chainResult.steps[0].summary.includes('submarino'), true);

  const leakBlocked = validateDialogueReply(
    'Revisa src/titan/titanCore.ts y hybrid-board-module en server.ts.',
    sampleDialogueCtx
  );
  assert.equal(leakBlocked.status, 'fallback-triggered');
  assert.ok(leakBlocked.reasons.length >= 1);

  const coherentWorkflow = await parityCore.runWorkflow({
    goal: 'Robina investiga un faro antiguo con imagen del faro y plan en canvas',
    steps: [
      { functionId: 'one_pice', input: { prompt: 'Robina, ¿qué piensas del faro?' } },
      { functionId: 'crear_imagenes', input: { prompt: 'Un submarino rojo en una piscina tranquila', forceFallback: true } },
      { functionId: 'canvas' },
    ],
    useBoardPolicy: false,
  });
  const wfImgStep = coherentWorkflow.steps.find((s) => s.functionId === 'crear_imagenes');
  assert.ok(wfImgStep && wfImgStep.execution.output.kind === 'crear_imagenes');
  // El paso de imagen no debe heredar charla previa de `one_pice` dentro de `visualPrompt`
  assert.equal(
    wfImgStep.execution.output.spec.visualPrompt.toLowerCase().includes('robina'),
    false
  );
  assert.equal(wfImgStep.origin, 'local-fallback');
  assert.equal(coherentWorkflow.steps[0].origin, 'remote-adapter');

  console.log('15) Paridad uniforme de trace.origin, métricas remotas/locales y coherencia integral OK:');
  console.log(
    `   - Métricas paridad: total=${parityMetrics.totalRuns}, remotos=${parityMetrics.totalRemoteRuns}, locales=${parityMetrics.totalLocalFallbacks}`
  );
  console.log(
    `   - Razonamiento/Guardia/Workflow: foco conservado, fugas bloqueadas, imagen aislada (${wfImgStep.execution.output.generatedImage.sceneMotif})\n`
  );

  // 16. Memoria de decisiones/contradicciones, ciclo verificable de 5 etapas, observabilidad transversal y laboratorio controlado
  const evoTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-evo-persist-'));
  try {
  const evoCore = createTitanCore({
    workspaceOptions: {
      decisionStoragePath: path.join(evoTmpDir, 'evo-decisions.json'),
    },
    boardBridge: createTitanBoardBridge(),
    bridgeStatusProvider: () => ({
      enabled: true,
      status: 'active',
      nodeId: 'test-bridge-node',
      channel: 'lan',
      rpcRequestsTotal: 2,
      rpcSuccessTotal: 2,
      rpcErrorsTotal: 0,
      externalRpcRequestsTotal: 1,
      bridgeStoreRecordsCount: 1,
      lastSeq: 1,
    }),
  });

  // 16a. Registro y evolución de decisiones + detección automática de contradicciones
  const decSession = 'titan-evo:sesion-1';
  const d1 = evoCore.recordDecision(decSession, {
    topic: 'tono-escena',
    decision: 'Mantener atmósfera de tormenta intensa con rayos',
    reason: 'Escena de combate naval inicial',
    stage: 'Planificar',
  });
  assert.ok(d1 && d1.entry.version === 1);
  assert.equal(d1.evolutionStatus, 'initial');
  assert.equal(d1.newAlerts.length, 0);

  const d2 = evoCore.recordDecision(decSession, {
    topic: 'tono-escena',
    decision: 'Mantener atmósfera de tormenta intensa con lluvia y rayos eléctricos',
    reason: 'Refinamiento visual manteniendo la misma dirección',
    stage: 'Planificar',
  });
  assert.ok(d2 && d2.entry.version === 2);
  assert.equal(d2.evolutionStatus, 'modified');
  assert.equal(d2.newAlerts.some((a) => a.kind === 'contradiction'), false);

  const d3 = evoCore.recordDecision(decSession, {
    topic: 'tono-escena',
    decision: 'Cambiar a ambiente de calma serena y descanso tranquilo',
    reason: 'Contradicción deliberada para validar alerta automática',
    stage: 'Verificar',
  });
  assert.ok(d3 && d3.entry.version === 3);
  assert.equal(d3.evolutionStatus, 'contradicted');
  assert.equal(d3.newAlerts.some((a) => a.kind === 'contradiction'), true);

  const decHistory = evoCore.getDecisionHistory(decSession);
  assert.ok(decHistory);
  assert.equal(decHistory.totalDecisions, 3);
  assert.equal(decHistory.contradictionsCount, 1);
  assert.ok(decHistory.alerts.length >= 1);

  // 16b. Ciclo verificable de 5 etapas (Comprender -> Planificar -> Ejecutar -> Verificar -> Entregar)
  const expectedStageOrder = ['Comprender', 'Planificar', 'Ejecutar', 'Verificar', 'Entregar'];

  const evoPlan = await evoCore.planByDepartments(
    'Robina analiza ruinas bajo tormenta con ilustración del faro, música intensa y resumen en canvas',
    { sessionId: decSession, forceFallback: true }
  );
  assert.deepEqual(
    evoPlan.cycleStages.map((s) => s.stage),
    expectedStageOrder
  );
  assert.equal(evoPlan.verificationReport.cycleCompleted, true);
  assert.equal(evoPlan.verificationReport.overallPassed, true);
  assert.ok(evoPlan.verificationReport.preValidations.length >= 2);
  assert.ok(evoPlan.verificationReport.postChecks.length >= 2);
  assert.ok(evoPlan.verificationReport.deliverySummary.length > 10);

  const evoWorkflow = await evoCore.runWorkflow({
    goal: 'Un submarino amarillo con música ambient y documento en canvas',
    sessionId: decSession,
    forceFallback: true,
  });
  assert.deepEqual(
    evoWorkflow.cycleStages.map((s) => s.stage),
    expectedStageOrder
  );
  assert.equal(evoWorkflow.verificationReport.cycleCompleted, true);
  assert.equal(evoWorkflow.verificationReport.overallPassed, true);

  const evoCoord = await evoCore.runTitanFunction('one_pice', {
    mode: 'coordinate',
    sessionId: decSession,
    forceFallback: true,
    coordination: {
      message: 'Tormenta fuerte cerca del arrecife, coordina defensa',
      sceneState: { island: 'Arrecife Norte', weather: 'tormenta', dangerLevel: 'alto' },
    },
  });
  assert.equal(evoCoord.output.kind, 'one_pice');
  assert.deepEqual(
    evoCoord.output.coordinationResult?.cycleStages?.map((s) => s.stage),
    expectedStageOrder
  );
  assert.equal(evoCoord.output.coordinationResult?.verificationReport?.cycleCompleted, true);

  // 16c. Observabilidad transversal por módulos, etapas, relaciones y estado puente ONE PICE
  const evoMetrics = evoCore.getPerformanceMetrics();
  assert.ok(evoMetrics.byModule?.['department-planner']);
  assert.ok(evoMetrics.byModule['department-planner'].executionsCount >= 1);
  assert.ok(evoMetrics.byModule?.['coordinated-workflow']);
  assert.ok(evoMetrics.byModule['coordinated-workflow'].executionsCount >= 1);
  assert.ok(evoMetrics.byModule?.['workspace-decisions']);
  assert.ok(evoMetrics.byModule['workspace-decisions'].executionsCount >= 3);
  assert.ok((evoMetrics.byStage?.Comprender?.runsCount ?? 0) >= 3);
  assert.ok((evoMetrics.byStage?.Entregar?.runsCount ?? 0) >= 3);
  assert.ok((evoMetrics.moduleRelations?.length ?? 0) >= 3);
  assert.equal(evoMetrics.decisionsSummary?.contradictionsDetected, 1);
  assert.equal(evoMetrics.onePiceBridgeStatus?.status, 'active');
  assert.equal(evoMetrics.onePiceBridgeStatus?.nodeId, 'test-bridge-node');

  // 16d. Laboratorio controlado con registro aislado sin mutar memoria de producción ni respuestas en vivo
  const beforeLabSnapshot = evoCore.getWorkspaceSnapshot(decSession);
  const beforeLabDecisions = evoCore.getDecisionHistory(decSession);
  const isolatedRegistry = createTitanLabFindingsRegistry({
    storageFilePath: path.join(evoTmpDir, 'isolated-lab.json'),
  });
  const evoLabReport = await runTitanLabSuite({
    titanCore: evoCore,
    forceFallback: true,
    registry: isolatedRegistry,
  });
  assert.equal(evoLabReport.isolatedMemory, true);
  assert.equal(evoLabReport.controlledRegistry?.isolatedOnly, true);
  assert.equal(evoLabReport.controlledRegistry?.mutatesProductionMemory, false);
  assert.equal(evoLabReport.controlledRegistry?.affectsLiveResponses, false);
  assert.equal((evoLabReport.findings?.length ?? 0), evoLabReport.totalCases);
  assert.ok((evoLabReport.patterns?.length ?? 0) >= 1);

  const afterLabSnapshot = evoCore.getWorkspaceSnapshot(decSession);
  const afterLabDecisions = evoCore.getDecisionHistory(decSession);
  assert.equal(afterLabSnapshot?.entriesCount, beforeLabSnapshot?.entriesCount);
  assert.equal(afterLabDecisions?.totalDecisions, beforeLabDecisions?.totalDecisions);

  console.log('16) Memoria de decisiones/contradicciones, ciclo de 5 etapas, observabilidad y laboratorio controlado OK:');
  console.log(
    `   - Decisiones: ${decHistory.totalDecisions} registradas, ${decHistory.contradictionsCount} contradicción detectada (${d3.newAlerts[0]?.description.slice(0, 65)}...)`
  );
  console.log(
    `   - Ciclo 5 etapas y observabilidad: módulos=${Object.keys(evoMetrics.byModule ?? {}).length}, relaciones=${evoMetrics.moduleRelations?.length ?? 0}, puente=${evoMetrics.onePiceBridgeStatus?.status}`
  );
  console.log(
    `   - Laboratorio controlado: ${evoLabReport.findings?.length ?? 0} hallazgos, ${evoLabReport.patterns?.length ?? 0} patrones aislados\n`
  );

  // 17. Persistencia acotada de decisiones y laboratorio (con fallback en RAM, cero rutas filtradas) + seguimiento aislado
  const persistedDecPath = path.join(evoTmpDir, 'bounded-decisions.json');
  const decEngine1 = createDecisionMemoryEngine({
    storageFilePath: persistedDecPath,
    maxDecisionsPerSession: 4,
    maxAlertsPerSession: 4,
    maxSessions: 5,
  });
  assert.equal(decEngine1.getPersistenceInfo().persistent, true);
  assert.equal(decEngine1.getPersistenceInfo().mode, 'disk');

  for (let i = 1; i <= 5; i += 1) {
    decEngine1.recordDecision('persist-sesion-1', {
      topic: i % 2 === 0 ? 'ritmo' : 'tono-escena',
      decision:
        i % 2 === 0
          ? `Ajustar BPM a ${70 + i * 20} con calma`
          : 'Activar tormenta eléctrica intensa',
      reason: `Iteración acotada ${i}`,
      stage: 'Planificar',
    });
  }
  const boundedSnap1 = decEngine1.getHistory('persist-sesion-1');
  assert.ok(boundedSnap1);
  assert.equal(boundedSnap1.totalDecisions, 4);

  const decEngineReloaded = createDecisionMemoryEngine({
    storageFilePath: persistedDecPath,
    maxDecisionsPerSession: 4,
    maxAlertsPerSession: 4,
    maxSessions: 5,
  });
  const recoveredDecHistory = decEngineReloaded.getHistory('persist-sesion-1');
  assert.ok(recoveredDecHistory);
  assert.equal(recoveredDecHistory.totalDecisions, 4);
  assert.equal(JSON.stringify(recoveredDecHistory).includes(evoTmpDir), false);

  // Fallback automático en RAM cuando la ruta no es escribible (archivo regular usado como directorio)
  const blockingFile = path.join(evoTmpDir, 'readonly-blocker');
  fs.writeFileSync(blockingFile, 'lock', 'utf8');
  const ramFallbackDecisions = createDecisionMemoryEngine({
    storageFilePath: path.join(blockingFile, 'decisions.json'),
  });
  const fallbackDecOut = ramFallbackDecisions.recordDecision('fallback-dec-1', {
    topic: 'modo-red',
    decision: 'Usar respaldo local determinista',
    reason: 'Simulación de disco no escribible',
  });
  assert.ok(fallbackDecOut);
  assert.equal(ramFallbackDecisions.getPersistenceInfo().persistent, false);
  assert.equal(ramFallbackDecisions.getPersistenceInfo().mode, 'ram-fallback');

  // Persistencia acotada de laboratorio + seguimiento aislado desde hallazgos (cubierto vs sigue activo)
  const persistedLabPath = path.join(evoTmpDir, 'bounded-lab.json');
  const labReg1 = createTitanLabFindingsRegistry({
    storageFilePath: persistedLabPath,
    maxFindings: 8,
    maxPatterns: 6,
    maxFollowUps: 6,
  });
  const labRun = await runTitanLabSuite({
    titanCore: evoCore,
    forceFallback: true,
    registry: labReg1,
  });
  assert.equal(labRun.controlledRegistry?.persistent, true);
  assert.equal(labRun.controlledRegistry?.storageMode, 'disk');

  const firstFinding = labRun.findings?.[0];
  assert.ok(firstFinding);
  const coveredFollowUp = await runTitanLabFollowUp({
    findingId: firstFinding.id,
    titanCore: evoCore,
    registry: labReg1,
    forceFallback: true,
  });
  assert.equal(coveredFollowUp.followUp.status, 'covered');
  assert.equal(coveredFollowUp.followUp.isolatedOnly, true);
  assert.equal(coveredFollowUp.followUp.mutatesProductionMemory, false);
  assert.equal(coveredFollowUp.followUp.affectsLiveResponses, false);

  const activeFollowUp = await runTitanLabFollowUp({
    findingId: firstFinding.id,
    titanCore: evoCore,
    registry: labReg1,
    customCase: {
      id: 'lab-failing-followup',
      label: 'Caso con fallo controlado',
      functionId: 'canvas',
      input: { prompt: 'Fallo controlado', forceFallback: true },
      validate: () => false,
    },
  });
  assert.equal(activeFollowUp.followUp.status, 'still-active');

  // Confirma que los seguimientos NO mutaron la memoria de producción de `evoCore`
  assert.equal(
    evoCore.getDecisionHistory(decSession)?.totalDecisions,
    beforeLabDecisions?.totalDecisions
  );

  // Recarga en nueva instancia de laboratorio y valida límites acotados y cero rutas filtradas
  const labRegReloaded = createTitanLabFindingsRegistry({
    storageFilePath: persistedLabPath,
    maxFindings: 8,
    maxPatterns: 6,
    maxFollowUps: 6,
  });
  const reloadedLabSnap = labRegReloaded.getFullSnapshot();
  assert.equal(reloadedLabSnap.registry.persistent, true);
  assert.equal(reloadedLabSnap.findings.length, 4);
  assert.equal(reloadedLabSnap.followUps.length, 2);
  assert.equal(reloadedLabSnap.followUps[0].status, 'covered');
  assert.equal(reloadedLabSnap.followUps[1].status, 'still-active');
  assert.equal(JSON.stringify(reloadedLabSnap).includes(evoTmpDir), false);

  const ramFallbackLab = createTitanLabFindingsRegistry({
    storageFilePath: path.join(blockingFile, 'findings.json'),
  });
  const ramFollowUp = await runTitanLabFollowUp({
    functionId: 'one_pice',
    titanCore: evoCore,
    registry: ramFallbackLab,
  });
  assert.equal(ramFollowUp.followUp.status, 'covered');
  assert.equal(ramFollowUp.registrySnapshot.registry.storageMode, 'ram-fallback');

  console.log('17) Persistencia acotada, fallback en RAM, cero rutas filtradas y seguimiento aislado de laboratorio OK:');
  console.log(
    `   - Decisiones recuperadas=${recoveredDecHistory.totalDecisions}, fallbackRAM=${ramFallbackDecisions.getPersistenceInfo().mode}`
  );
  console.log(
    `   - Lab recuperado=${reloadedLabSnap.findings.length} hallazgos / ${reloadedLabSnap.followUps.length} seguimientos (${reloadedLabSnap.followUps[0].status}, ${reloadedLabSnap.followUps[1].status})\n`
  );
  } finally {
    fs.rmSync(evoTmpDir, { recursive: true, force: true });
  }

  // 18. Coordinación por especialistas, remediación post-verificación, ciclo en askTitan y trazas transversales con Lab aislado
  const coordSession = 'titan-coord:sesion-18';
  const expectedStages = ['Comprender', 'Planificar', 'Ejecutar', 'Verificar', 'Entregar'];

  const fullCoord = await coordinateTitanProject(
    'Robina investiga ruinas bajo tormenta con ilustración épica, música intensa y resumen en canvas',
    { sessionId: coordSession, forceFallback: true }
  );
  assert.deepEqual(
    fullCoord.cycleStages.map((s) => s.stage),
    expectedStages
  );
  assert.equal(fullCoord.verificationReport.cycleCompleted, true);
  assert.equal(fullCoord.coherencePassed, true);
  assert.ok(fullCoord.specialistAssignments.length >= 3);
  assert.ok(fullCoord.consolidatedDeliverable.deliverablesByDepartment.length >= 3);

  // Prueba de dependencia rota + choque post-ejecución corregido automáticamente por remediación acotada
  const coordTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-coord-test-'));
  try {
    const coordCore = createTitanCore({
      workspaceOptions: {
        decisionStoragePath: path.join(coordTmpDir, 'coord-decisions.json'),
      },
      boardBridge: createTitanBoardBridge(),
    });

    const remediatedCoord = await coordCore.coordinateProject(
      'Escena naval bajo tormenta con música intensa y acta final',
      {
        sessionId: coordSession,
        atmosphere: 'tormenta',
        forceFallback: true,
        autoResolveIncompatibilities: true,
        enablePostRemediation: true,
        customTasks: [
          {
            id: 'c-arte',
            department: 'arte-visual',
            functionId: 'crear_imagenes',
            title: 'Escena de barco en tormenta',
            dependsOn: ['dep-fantasma-rota'],
            atmosphereHint: 'tormenta',
            input: { prompt: 'Barco bajo tormenta nocturna', aspectRatio: '16:9', forceFallback: true },
          },
          {
            id: 'c-musica',
            department: 'audio-musica',
            functionId: 'crear_musica',
            title: 'Pista con BPM lento a remediar',
            dependsOn: ['c-arte'],
            atmosphereHint: 'tormenta',
            input: { prompt: 'Tema naval tenso', bpm: 72, forceFallback: true },
          },
          {
            id: 'c-canvas',
            department: 'estudio-canvas',
            functionId: 'canvas',
            title: 'Consolidado final',
            dependsOn: ['c-arte', 'c-musica'],
            input: { mode: 'document', title: 'Entrega Naval', prompt: 'Consolidar escena naval', forceFallback: true },
          },
        ],
      }
    );

    assert.equal(remediatedCoord.coherencePassed, true);
    assert.ok(remediatedCoord.incompatibilities.some((i) => i.kind === 'missing-dependency' && i.resolved));
    assert.ok(remediatedCoord.remediations.length >= 1);
    assert.ok((remediatedCoord.verificationReport.remediationsCount ?? 0) >= 1);
    assert.equal(
      remediatedCoord.specialistAssignments.some((a) => a.functionId === 'crear_musica' && a.remediated),
      true
    );

    // `askTitan` en petición multi-área expone las 5 etapas verificables
    const multiRoute = await askTitan({
      prompt: 'Crea imagen de volcán con música rock intensa y resumen en canvas',
      forceFallback: true,
    });
    assert.ok(multiRoute.selectedFunctions.length >= 2);
    assert.deepEqual(
      multiRoute.cycleStages?.map((s) => s.stage),
      expectedStages
    );
    assert.equal(multiRoute.verificationReport?.cycleCompleted, true);

    // Trazas transversales + aislamiento estricto al ejecutar sonda/suite en Lab
    const wsBeforeLab = coordCore.getWorkspaceSnapshot(coordSession);
    const decBeforeLab = coordCore.getDecisionHistory(coordSession);
    const coordLabRegistry = createTitanLabFindingsRegistry({
      storageFilePath: path.join(coordTmpDir, 'coord-lab.json'),
    });

    const coordProbe = await runTitanCoordinationRegressionProbe({
      goal: remediatedCoord.goal,
      issueDescription: remediatedCoord.remediations[0]?.actionTaken,
      functionId: 'crear_musica',
      titanCore: coordCore,
      registry: coordLabRegistry,
      forceFallback: true,
    });
    assert.equal(coordProbe.followUp.status, 'covered');
    assert.equal(coordProbe.followUp.isolatedOnly, true);
    assert.equal(coordProbe.followUp.mutatesProductionMemory, false);
    assert.equal(coordProbe.followUp.affectsLiveResponses, false);

    const wsAfterLab = coordCore.getWorkspaceSnapshot(coordSession);
    const decAfterLab = coordCore.getDecisionHistory(coordSession);
    assert.equal(wsAfterLab?.entriesCount, wsBeforeLab?.entriesCount);
    assert.equal(decAfterLab?.totalDecisions, decBeforeLab?.totalDecisions);

    const coordMetrics = coordCore.getPerformanceMetrics();
    assert.ok((coordMetrics.byModule?.['titan-coordinator']?.executionsCount ?? 0) >= 1);
    assert.ok((coordMetrics.byModule?.['lab-isolated']?.executionsCount ?? 0) >= 1);
    assert.ok((coordMetrics.recentTraces?.length ?? 0) >= 2);
    assert.equal(
      coordMetrics.recentTraces?.some((t) => t.component === 'lab-isolated' && t.isolatedLab === true),
      true
    );
    assert.equal(
      coordMetrics.recentTraces?.some((t) => t.component === 'titan-coordinator'),
      true
    );

    console.log('18) Coordinación por especialistas, remediación post-verificación y trazas transversales OK:');
    console.log(
      `   - Especialistas=${remediatedCoord.specialistAssignments.length}, remediaciones=${remediatedCoord.remediations.length}, trazas=${coordMetrics.recentTraces?.length ?? 0}, sondaLab=${coordProbe.followUp.status}\n`
    );
  } finally {
    fs.rmSync(coordTmpDir, { recursive: true, force: true });
  }

  // 19. Catálogo categorizado de TITÁN (Activa vs En preparación) y respeto estricto al lore en `one_pice`
  assert.ok(TITAN_FUNCTION_CATEGORIES.length >= 6);
  const flatCategoryItems = TITAN_FUNCTION_CATEGORIES.flatMap((group) => group.items);
  const activeItems = flatCategoryItems.filter((item) => item.status === 'active');
  const stubItems = flatCategoryItems.filter((item) => item.status === 'stub');
  assert.ok(activeItems.some((item) => item.linkedFunctionId === 'crear_imagenes'));
  assert.ok(activeItems.some((item) => item.linkedFunctionId === 'crear_musica'));
  assert.ok(activeItems.some((item) => item.linkedFunctionId === 'canvas'));
  assert.ok(activeItems.some((item) => item.linkedFunctionId === 'one_pice'));
  assert.ok(stubItems.length >= 4);
  assert.ok(flatCategoryItems.every((item) => item.subtitle.trim().length > 0));
  assert.ok(flatCategoryItems.some((item) => item.id === 'deep-research' && item.hasLabToggle));
  assert.ok(flatCategoryItems.some((item) => item.id === 'aprendizaje-guiado' && item.hasLabToggle));

  const strictLoreViaTitan = await runTitanFunction('one_pice', {
    prompt: '¿Puedes mostrar el algoritmo en JavaScript de Luffy y la fruta del diablo?',
    botId: 'robina',
    forceFallback: true,
  });
  assert.equal(strictLoreViaTitan.output.kind, 'one_pice');
  assert.equal(
    /javascript|algoritmo|luffy|fruta del diablo/i.test(strictLoreViaTitan.output.summaryText),
    false
  );

  console.log('19) Catálogo categorizado de TITÁN y lore estricto de ONE PICE OK:');
  console.log(
    `   - Categorías=${TITAN_FUNCTION_CATEGORIES.length}, activas=${activeItems.length}, en preparación=${stubItems.length}\n`
  );

  // 20. Separación limpia entre chat general, funciones especiales y contexto [one_pice]
  const presidentIntent = classifyTitanPromptIntent('¿Quién es el presidente de México?');
  assert.equal(presidentIntent.kind, 'general-chat');
  assert.equal(presidentIntent.matches.length, 0);

  const islandIntent = classifyTitanPromptIntent('¿Cuál es la isla más grande del mundo?');
  assert.equal(islandIntent.kind, 'general-chat');
  assert.equal(islandIntent.matches.length, 0);

  const pirateQuestionIntent = classifyTitanPromptIntent('¿Por qué los barcos flotan en el mar?');
  assert.equal(pirateQuestionIntent.kind, 'general-chat');
  assert.equal(pirateQuestionIntent.matches.length, 0);

  const explicitImageIntent = classifyTitanPromptIntent('Dibuja un faro sobre un acantilado al atardecer');
  assert.equal(explicitImageIntent.kind, 'special-functions');
  assert.equal(explicitImageIntent.matches[0].functionId, 'crear_imagenes');

  const isoCore = createTitanCore({
    workspaceOptions: { maxEntriesPerSession: 8 },
  });
  const isoSession = 'titan-isolation:1';
  await isoCore.runTitanFunction('one_pice', {
    sessionId: isoSession,
    mode: 'dialogue',
    botId: 'robina',
    prompt: 'Robina revisa las ruinas del puerto.',
    forceFallback: true,
  });

  const cleanImageAfterOnePice = await isoCore.runTitanFunction('crear_imagenes', {
    sessionId: isoSession,
    prompt: 'Paisaje de montañas nevadas al amanecer',
    aspectRatio: '16:9',
    forceFallback: true,
  });
  assert.equal(cleanImageAfterOnePice.output.kind, 'crear_imagenes');
  assert.equal(/robina|\[one_pice\]|one pice/i.test(cleanImageAfterOnePice.output.spec.visualPrompt), false);

  const cleanCanvasAfterOnePice = await isoCore.runTitanFunction('canvas', {
    sessionId: isoSession,
    mode: 'document',
    title: 'Resumen general',
    prompt: 'Prepara un documento sobre energías renovables',
    forceFallback: true,
  });
  assert.equal(cleanCanvasAfterOnePice.output.kind, 'canvas');
  const canvasJson = JSON.stringify(cleanCanvasAfterOnePice.output.artifact);
  assert.equal(/robina|\[one_pice\]|poneglifo/i.test(canvasJson), false);

  console.log('20) Separación de intención general y aislamiento de contexto ONE PICE verificados OK\n');

  // 21. Respaldo garantizado para chat general en TITÁN ante respuesta vacía/bloqueada
  const fallbackMath = buildGeneralChatFallbackReply('¿Cuánto es 24 * 5?');
  assert.equal(fallbackMath.includes('120'), true);

  const fallbackGreeting = buildGeneralChatFallbackReply('Hola, buenas tardes');
  assert.ok(fallbackGreeting.length > 10);

  const fallbackSensitive = buildGeneralChatFallbackReply('Tengo mucha ansiedad y síntomas fuertes', 'SAFETY');
  assert.ok(fallbackSensitive.length > 40);
  assert.equal(/el modelo no devolvio texto/i.test(fallbackSensitive), false);

  const fallbackGeneral = buildGeneralChatFallbackReply('¿Qué es la fotosíntesis?', 'OTHER');
  assert.ok(fallbackGeneral.length > 30);
  assert.equal(/el modelo no devolvio texto/i.test(fallbackGeneral), false);

  console.log('21) Respaldo garantizado de chat general en TITÁN verificado OK\n');

  // 22. Flujo consolidado: búsqueda en servidor con caché, 4 posturas, juicio crítico, juzgado, fallos y aprendizaje moderado
  const consultTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-consult-test-'));
  try {
    let externalCallCount = 0;
    let shouldFailExternal = false;
    const searchService = createTitanSearchService({
      storageFilePath: path.join(consultTmpDir, 'search-cache.json'),
      defaultTtlMs: 2500,
      maxEntries: 16,
      externalSearcher: async (q) => {
        externalCallCount += 1;
        if (shouldFailExternal) {
          throw new Error(`Fallo externo simulado en ${consultTmpDir}`);
        }
        return {
          summary:
            q.toLowerCase().includes('contradic')
              ? 'Un reporte de 2025 afirma crecimiento del 12%. Sin embargo, otra fuente señala caída y datos sin confirmar.'
              : 'La energía solar fotovoltaica alcanzó un nuevo máximo en 2025 según informes públicos verificados. Su costo nivelado siguió bajando.',
          sources: [
            {
              title: 'Informe Energético Global 2025',
              uri: 'https://ejemplo.org/informe-2025',
              reliability: 'alta',
            },
            {
              title: 'Observatorio Técnico 2025',
              uri: 'https://ejemplo.org/observatorio-2025',
              reliability: 'alta',
            },
          ],
        };
      },
    });

    const isolatedLearning = createTitanModerateLearningEngine({
      storageFilePath: path.join(consultTmpDir, 'moderate-learning.json'),
    });

    const consultCore = createTitanCore({
      searchProvider: searchService.asProvider,
      learningEngine: isolatedLearning,
      workspaceOptions: {
        decisionStoragePath: path.join(consultTmpDir, 'decisions-base.json'),
      },
    });

    // Registrar una decisión previa de sesión y verificar que el aprendizaje moderado NO la muta
    const consultSession = 'titan-consult:sesion-22';
    consultCore.recordDecision(consultSession, {
      topic: 'criterio-fuentes',
      decision: 'Priorizar fuentes verificadas y explícitas',
      reason: 'Base de sesión estable',
      stage: 'Planificar',
    });
    const baseDecisionsBefore = consultCore.getDecisionHistory(consultSession)?.totalDecisions;

    // 22a. Primera consulta -> MISS de caché + ejecución completa del flujo consolidado
    const c1 = await consultCore.consultWithTribunal(
      '¿Cómo evolucionó la energía solar fotovoltaica en 2025?',
      { sessionId: consultSession }
    );
    assert.equal(externalCallCount, 1);
    assert.equal(c1.search.cacheHit, false);
    assert.equal(c1.search.offlineFallback, false);
    assert.equal(c1.agentReviews.length, 4);
    assert.deepEqual(
      c1.agentReviews.map((r) => r.agentId),
      ['afirmativa', 'critica-esceptica', 'viabilidad-contexto', 'verificacion-temporal']
    );
    assert.ok(c1.verdict.accepted.length >= 1);
    assert.ok(c1.verdict.confidenceScore >= 0.45);
    assert.equal(c1.learningUpdate.labValidated, true);
    assert.equal(c1.learningUpdate.isolatedOnly, true);
    assert.equal(c1.learningUpdate.mutatesBaseMemory, false);
    assert.ok(Math.abs(c1.learningUpdate.weightDeltas.afirmativa) <= 0.06);

    // 22b. Segunda consulta equivalente (sin tildes/mayúsculas) -> HIT de caché
    const c2 = await consultCore.consultWithTribunal(
      'como evoluciono la energia solar fotovoltaica en 2025',
      { sessionId: consultSession }
    );
    assert.equal(externalCallCount, 1);
    assert.equal(c2.search.cacheHit, true);
    assert.equal(c2.search.staleFallback, false);
    assert.ok(c2.faultsAndImprovements.some((f) => f.kind === 'cache-optimization'));

    // 22c. Consulta con contradicción interna -> Juicio crítico detecta contradicción + Juzgado matiza
    const cContradiction = await consultCore.consultWithTribunal(
      'Reporte con datos contradictorios sobre crecimiento actual',
      { sessionId: consultSession }
    );
    assert.ok(cContradiction.criticalJudgment.contradictionsFound >= 1);
    assert.ok(cContradiction.verdict.qualified.length >= 1);
    assert.ok(cContradiction.faultsAndImprovements.some((f) => f.kind === 'contradiction'));
    assert.ok(
      Math.abs(cContradiction.learningUpdate.weightDeltas['critica-esceptica']) <= 0.06
    );

    // 22d. Modo sin conexión / fallo de fuente sin caché -> offlineFallback seguro + rechazo de hechos no confirmados + cero rutas filtradas
    shouldFailExternal = true;
    const cOffline = await consultCore.consultWithTribunal(
      'Dato desconocido en vivo sin conexión actual',
      { sessionId: consultSession }
    );
    assert.equal(cOffline.search.offlineFallback, true);
    assert.ok(cOffline.verdict.rejected.length >= 1);
    assert.equal(cOffline.criticalJudgment.unverifiedClaimsCount >= 1, true);
    assert.equal(JSON.stringify(cOffline).includes(consultTmpDir), false);

    // 22e. Caché vencida con fallo externo -> staleFallback seguro
    const shortTtlSearch = createTitanSearchService({
      enablePersistence: false,
      defaultTtlMs: 100,
      externalSearcher: async () => {
        if (shouldFailExternal) throw new Error('Red caída');
        return {
          summary: 'Dato vigente verificado en primer intento para prueba de caché vencida.',
          sources: [{ title: 'Fuente TTL', uri: 'https://ejemplo.org/ttl', reliability: 'alta' }],
        };
      },
    });
    shouldFailExternal = false;
    const freshRes = await shortTtlSearch.search('Tema volatil con TTL corto');
    assert.equal(freshRes.cacheHit, false);
    await new Promise((resolve) => setTimeout(resolve, 130));
    shouldFailExternal = true;
    const staleRes = await shortTtlSearch.search('Tema volatil con TTL corto', {
      allowStaleOnFailure: true,
    });
    assert.equal(staleRes.cacheHit, true);
    assert.equal(staleRes.staleFallback, true);
    assert.ok(shortTtlSearch.getStats().staleFallbacks >= 1);

    // Confirmar cotas estrictas de aprendizaje moderado, persistencia y cero mutación en memoria base
    const learningSnap = consultCore.getModerateLearningSnapshot();
    assert.equal(learningSnap.state.isolatedOnly, true);
    assert.equal(learningSnap.state.mutatesBaseMemory, false);
    assert.ok(learningSnap.state.totalCyclesApplied >= 4);
    for (const w of Object.values(learningSnap.state.stanceWeights)) {
      assert.ok(w >= learningSnap.bounds.minWeight && w <= learningSnap.bounds.maxWeight);
    }
    assert.equal(
      consultCore.getDecisionHistory(consultSession)?.totalDecisions,
      baseDecisionsBefore
    );

    // Observabilidad transversal incluye módulos nuevos
    const consultMetrics = consultCore.getPerformanceMetrics();
    assert.ok((consultMetrics.byModule?.['search-cache']?.executionsCount ?? 0) >= 4);
    assert.ok((consultMetrics.byModule?.['critical-tribunal']?.executionsCount ?? 0) >= 4);
    assert.ok((consultMetrics.byModule?.['moderate-learning']?.executionsCount ?? 0) >= 4);

    // Integración en runTitanGeneralChat con consultRunner sin errores aunque no haya API key externa
    const chatIntegrated = await runTitanGeneralChat({
      message: '¿Cómo evolucionó la energía solar fotovoltaica en 2025?',
      sessionId: consultSession,
      consultRunner: (q, opts) => consultCore.consultWithTribunal(q, opts),
    });
    assert.equal(chatIntegrated.ok, true);
    assert.ok(chatIntegrated.reply.trim().length > 20);
    assert.ok(chatIntegrated.deliberation);

    console.log('22) Flujo consolidado (caché búsqueda, 4 posturas, juicio crítico, juzgado y aprendizaje moderado) OK:');
    console.log(
      `   - Caché hits=${searchService.getStats().hits}, confianza c1=${c1.verdict.confidenceBand} (${c1.verdict.confidenceScore}), aprendizaje ciclos=${learningSnap.state.totalCyclesApplied}\n`
    );
  } finally {
    fs.rmSync(consultTmpDir, { recursive: true, force: true });
  }

  // 23. Parser abierto DuckDuckGo HTML/Lite, filtrado SSRF de enlaces, sourceOrigin y verificación temporal estricta
  const ddgSampleHtml = `
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fes.wikipedia.org%2Fwiki%2FEjemplo_Actual">Ejemplo Actual - Wikipedia</a>
      <a class="result__snippet">Persona nacida en 1978, es el titular vigente desde agosto de 2026.</a>
    </div>
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1%3A8080%2Finterno">Enlace Loopback Bloqueado</a>
      <a class="result__snippet">No debe pasar filtro SSRF.</a>
    </div>
    <div class="result">
      <a class="result__a" href="javascript:alert(1)">Script Bloqueado</a>
      <a class="result__snippet">Esquema inseguro.</a>
    </div>
  `;
  const parsedDdg = parseDuckDuckGoHtml(ddgSampleHtml);
  assert.equal(parsedDdg.length, 1);
  assert.equal(parsedDdg[0].uri, 'https://es.wikipedia.org/wiki/Ejemplo_Actual');
  assert.equal(parsedDdg[0].title, 'Ejemplo Actual - Wikipedia');

  const ddgLiteHtml = `
    <table>
      <tr><td><a rel="nofollow" href="https://noticias.ejemplo.org/actualidad-2026" class='result-link'>Nota de Actualidad 2026</a></td></tr>
      <tr><td class='result-snippet'>Confirmación oficial publicada en diciembre de 2026.</td></tr>
    </table>
  `;
  const parsedDdgLite = parseDuckDuckGoHtml(ddgLiteHtml);
  assert.equal(parsedDdgLite.length, 1);
  assert.equal(parsedDdgLite[0].uri, 'https://noticias.ejemplo.org/actualidad-2026');

  // Lector abierto r.jina.ai con validación SSRF y limpieza de texto
  assert.equal(
    buildJinaReaderUrl('https://es.wikipedia.org/wiki/Colombia'),
    'https://r.jina.ai/https://es.wikipedia.org/wiki/Colombia'
  );
  assert.equal(buildJinaReaderUrl('http://127.0.0.1:8080/secreto'), null);
  assert.equal(buildJinaReaderUrl('https://r.jina.ai/https://otra-url.com'), null);
  assert.equal(buildJinaReaderUrl('file:///etc/passwd'), null);
  const cleanedJina = parseJinaReaderText(
    'Title: Demo\nURL Source: https://ejemplo.org\nMarkdown Content:\nEste es el párrafo principal de información actualizada para la consulta.'
  );
  assert.equal(cleanedJina.includes('Title: Demo'), false);
  assert.equal(cleanedJina.includes('párrafo principal de información actualizada'), true);

  const temporalSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikipedia-es', 'wikidata', 'duckduckgo-html', 'jina-reader'],
      summary:
        'Perfil vigente (Bogotá, 31 de julio de 1978) es un abogado colombiano. Asumió el cargo desde el 7 de agosto de 2026. Su antecesor fue presidente hasta 2022.',
      sources: [
        {
          title: 'Fuente Viva 2026',
          uri: 'https://es.wikipedia.org/wiki/Fuente_Viva_2026',
          snippet: 'Asumió el cargo desde el 7 de agosto de 2026.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const temporalCore = createTitanCore({
    searchProvider: temporalSearch.asProvider,
  });

  const tLive = await temporalCore.consultWithTribunal('¿Quién es el presidente actual?', {
    sessionId: 'titan-temporal:1',
  });
  assert.equal(tLive.search.sourceOrigin, 'live-web');
  assert.deepEqual(tLive.search.providersUsed, [
    'wikipedia-es',
    'wikidata',
    'duckduckgo-html',
    'jina-reader',
  ]);
  assert.ok(tLive.serverTimestamp && tLive.serverTimestamp.includes('T'));
  assert.ok(
    tLive.verdict.accepted.some((a) => a.statement.includes('7 de agosto de 2026')),
    'Debe aceptar la evidencia vigente en vivo'
  );
  assert.ok(
    tLive.verdict.accepted.some((a) => a.statement.includes('1978')),
    'No debe rechazar fecha de nacimiento biográfica en presente'
  );
  assert.ok(
    tLive.verdict.rejected.some((r) => r.statement.includes('hasta 2022')),
    'Debe descartar referencia obsoleta pasada'
  );

  const tCached = await temporalCore.consultWithTribunal('¿Quién es el presidente actual?', {
    sessionId: 'titan-temporal:1',
  });
  assert.equal(tCached.search.sourceOrigin, 'cache');
  assert.equal(tCached.search.cacheHit, true);
  assert.deepEqual(tCached.search.providersUsed, [
    'wikipedia-es',
    'wikidata',
    'duckduckgo-html',
    'jina-reader',
  ]);

  console.log('23) Fuentes abiertas directas, r.jina.ai, sourceOrigin y verificación temporal estricta OK\n');

  // 24. Prevención estricta de falsos disparos de imágenes por meta-preguntas, palabras sueltas o subcadenas
  const accidentalImagePrompts = [
    '¿Por qué no puedes generar imágenes como las otras IAs?',
    '¿Cómo se genera una imagen con inteligencia artificial?',
    '¿Puedes crear imágenes?',
    'Hamburguesas',
    'Tiburones',
    'Submarino',
    'Quiero aprender historia',
    '¿Cuánto mide un tiburón blanco?',
    '¿Qué es una ilustración?',
    'No generes una imagen, solo dime qué es un faro',
  ];
  for (const samplePrompt of accidentalImagePrompts) {
    const classified = classifyTitanPromptIntent(samplePrompt);
    assert.equal(
      classified.kind,
      'general-chat',
      `No debe activar funciones especiales para "${samplePrompt}"`
    );
    assert.deepEqual(classified.matches, []);
  }

  const tsLearning = classifyTitanPromptIntent('Quiero aprender a programar en TypeScript');
  assert.equal(
    tsLearning.matches.some((m) => m.functionId === 'crear_imagenes'),
    false
  );

  const explicitFoodImg = classifyTitanPromptIntent('Crea una imagen de unas hamburguesas');
  assert.equal(explicitFoodImg.kind, 'special-functions');
  assert.equal(explicitFoodImg.matches[0]?.functionId, 'crear_imagenes');

  const explicitPluralImg = classifyTitanPromptIntent('Genera unas fotos de un faro costero');
  assert.equal(explicitPluralImg.kind, 'special-functions');
  assert.equal(explicitPluralImg.matches[0]?.functionId, 'crear_imagenes');

  console.log('24) Prevención de falsos disparos de imágenes verificada OK\n');

  // 25. Aislamiento de contexto en Canvas al cambiar de función sin arrastre de salidas previas no pertinentes
  const switchCore = createTitanCore({
    workspaceOptions: { maxEntriesPerSession: 8 },
  });
  const switchSession = 'titan-switch:clean-canvas';
  await switchCore.runTitanFunction('crear_imagenes', {
    sessionId: switchSession,
    prompt: 'Faro minimalista sobre acantilado iluminado al atardecer',
    aspectRatio: '16:9',
    forceFallback: true,
  });

  const cleanCanvasSwitch = await switchCore.runTitanFunction('canvas', {
    sessionId: switchSession,
    mode: 'slides',
    title: 'Lanzamiento de producto',
    prompt: 'Presentación ejecutiva de 4 diapositivas sobre producto y métricas',
    forceFallback: true,
  });
  assert.equal(cleanCanvasSwitch.output.kind, 'canvas');
  const cleanCanvasStr = JSON.stringify(cleanCanvasSwitch.output.artifact);
  assert.equal(cleanCanvasStr.includes('[crear_imagenes]'), false);
  assert.equal(/faro|acantilado|lighthouse/i.test(cleanCanvasStr), false);

  console.log('25) Aislamiento de contexto entre funciones (Canvas limpio) verificado OK\n');

  // 26. Ocultación de fuentes por defecto, Deep Research, Director de Arte, formato 3:4, estilos, edición iterativa y cero llamadas pagas
  assert.equal(shouldExposeChatSources('¿Quién es el presidente de México?'), false);
  assert.equal(shouldExposeChatSources('¿Qué llevo a mi cita médica mañana?'), false);
  assert.equal(shouldExposeChatSources('Dame fuentes y enlaces sobre energía solar'), true);
  assert.equal(shouldExposeChatSources('Incluye referencias y bibliografía'), true);
  assert.equal(
    shouldExposeChatSources('¿Qué es la energía geotérmica?', { deepResearch: true }),
    true
  );
  assert.equal(
    stripUnsolicitedSourceBlocks(
      'Texto principal de respuesta sobre [Wikipedia](https://es.wikipedia.org/wiki/Sol).\n\n**Fuentes:**\n- Wikipedia: https://es.wikipedia.org/wiki/Sol'
    ),
    'Texto principal de respuesta sobre Wikipedia.'
  );

  const mockConsultRunner = async (query: string): Promise<TitanDeliberationConsultResult> => ({
    consultId: 'consult-test-sources',
    query,
    serverTimestamp: '2026-12-06T00:00:00.000Z',
    finalAnswer: 'La energía solar convierte radiación electromagnética del sol en electricidad o calor.',
    search: {
      query,
      normalizedKey: query.toLowerCase(),
      summary: 'La energía solar convierte radiación solar en electricidad.',
      sources: [
        {
          title: 'Energía solar fotovoltaica - Wikipedia',
          uri: 'https://es.wikipedia.org/wiki/Energ%C3%ADa_solar_fotovoltaica',
          snippet: 'Conversión directa de radiación solar en electricidad.',
          reliability: 'alta',
        },
      ],
      evidence: [
        {
          id: 'ev-1',
          statement: 'La energía solar convierte radiación solar en electricidad.',
          sourceUri: 'https://es.wikipedia.org/wiki/Energ%C3%ADa_solar_fotovoltaica',
          sourceTitle: 'Energía solar fotovoltaica - Wikipedia',
          temporalTag: 'vigente',
          verified: true,
        },
      ],
      cacheHit: false,
      staleFallback: false,
      offlineFallback: false,
      provider: 'live-web',
      sourceOrigin: 'live-web',
      providersUsed: ['wikipedia-es'],
      serverTimestamp: '2026-12-06T00:00:00.000Z',
      fetchedAt: '2026-12-06T00:00:00.000Z',
      expiresAt: '2026-12-06T01:00:00.000Z',
      ttlMs: 3600000,
      latencyMs: 12,
    },
    agentReviews: [],
    criticalJudgment: {
      overallRigorScore: 0.92,
      contradictionsFound: 0,
      incompleteDataCount: 0,
      unverifiedClaimsCount: 0,
      challenges: [],
      unresolvedGaps: [],
      summary: 'Sin contradicciones críticas.',
      latencyMs: 3,
    },
    verdict: {
      verdictId: 'verdict-test-1',
      accepted: [
        {
          statement: 'La energía solar convierte radiación solar en electricidad o calor.',
          rationale: 'Evidencia enciclopédica consistente.',
          sourcesCount: 1,
        },
      ],
      qualified: [],
      rejected: [],
      confidenceScore: 0.9,
      confidenceBand: 'alta',
      verdictSummary: 'Hecho verificado con evidencia directa.',
      rulingRationale: 'Consenso técnico estándar.',
      weightedScoreBreakdown: {
        afirmativa: 0.92,
        'critica-esceptica': 0.88,
        'viabilidad-contexto': 0.9,
        'verificacion-temporal': 0.9,
      },
      latencyMs: 4,
    },
    faultsAndImprovements: [],
    learningUpdate: {
      cycleId: 'cycle-test-1',
      applied: false,
      labValidated: true,
      validationReason: 'Solo lectura de prueba.',
      isolatedOnly: true,
      mutatesBaseMemory: false,
      weightDeltas: {
        afirmativa: 0,
        'critica-esceptica': 0,
        'viabilidad-contexto': 0,
        'verificacion-temporal': 0,
      },
      calibrationDelta: 0,
      rigorDelta: 0,
      ttlAdjustmentMs: 0,
      faultsProcessed: 0,
      recordedAt: '2026-12-06T00:00:00.000Z',
    },
    learningState: {
      version: 1,
      stanceWeights: {
        afirmativa: 1,
        'critica-esceptica': 1,
        'viabilidad-contexto': 1,
        'verificacion-temporal': 1,
      },
      confidenceCalibrationOffset: 0,
      recommendedSearchTtlMs: 3600000,
      rigorPenaltyFactor: 1,
      totalCyclesApplied: 0,
      maxStepDelta: 0.05,
      isolatedOnly: true,
      mutatesBaseMemory: false,
      persistenceMode: 'ram-fallback',
      updatedAt: '2026-12-06T00:00:00.000Z',
    },
    cycleStages: [],
    totalLatencyMs: 20,
    recordedAt: '2026-12-06T00:00:00.000Z',
  });

  const normalChat = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    consultRunner: mockConsultRunner,
  });
  assert.deepEqual(normalChat.sources, [], 'Chat normal no debe exponer chips de fuentes');

  const explicitSourcesChat = await runTitanGeneralChat({
    message: 'Dame fuentes sobre energía solar',
    consultRunner: mockConsultRunner,
  });
  assert.ok(explicitSourcesChat.sources.length >= 1, 'Debe exponer fuentes cuando se piden');

  const deepResearchChat = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    deepResearch: true,
    consultRunner: mockConsultRunner,
  });
  assert.ok(deepResearchChat.sources.length >= 1, 'Deep Research debe exponer fuentes');

  // Cero llamadas automáticas pagas por defecto en adaptadores de servidor y crear_imagenes
  const defaultServerAdapters = createServerTitanMediaAdapters();
  assert.equal(defaultServerAdapters.allowRemoteOffloadDefault, false);

  const styledBurger = await runTitanFunction('crear_imagenes', {
    prompt: 'una hamburguesa artesanal sobre mesa de madera',
    aspectRatio: '3:4',
    stylePreset: 'editorial',
  });
  assert.equal(styledBurger.output.kind, 'crear_imagenes');
  assert.equal(styledBurger.trace.fallbackUsed, true);
  assert.equal(styledBurger.trace.provider, 'titan-local');
  assert.equal(styledBurger.output.generatedImage.provider, 'local-procedural-svg');
  assert.equal(styledBurger.output.generatedImage.width, 540);
  assert.equal(styledBurger.output.generatedImage.height, 720);
  assert.ok(styledBurger.output.spec.artDirection);
  assert.equal(styledBurger.output.spec.artDirection?.styleId, 'editorial');
  assert.equal(styledBurger.output.spec.artDirection?.isIterativeEdit, false);
  assert.ok(styledBurger.output.spec.artDirection?.lighting);
  assert.ok(styledBurger.output.spec.artDirection?.framing);
  const burgerSvg = decodeURIComponent(styledBurger.output.generatedImage.dataUrl.split(',')[1] ?? '');
  assert.ok(burgerSvg.includes('data-style="editorial"'));

  const iterativeStormEdit = await runTitanFunction('crear_imagenes', {
    prompt: 'agrega tormenta nocturna con lluvia e iluminación neón',
    aspectRatio: '16:9',
    stylePreset: 'neon',
    previousImageContext: {
      prompt: 'una hamburguesa artesanal sobre mesa de madera',
      visualPrompt: styledBurger.output.spec.visualPrompt,
      styleId: 'editorial',
      styleDirection: styledBurger.output.spec.styleDirection,
      aspectRatio: '3:4',
      paletteHex: styledBurger.output.generatedImage.paletteHex,
      sceneMotif: styledBurger.output.generatedImage.sceneMotif,
    },
  });
  assert.equal(iterativeStormEdit.output.kind, 'crear_imagenes');
  assert.equal(iterativeStormEdit.output.spec.action, 'edit');
  assert.equal(iterativeStormEdit.trace.fallbackUsed, true);
  assert.equal(iterativeStormEdit.output.generatedImage.width, 800);
  assert.equal(iterativeStormEdit.output.generatedImage.height, 450);
  assert.equal(iterativeStormEdit.output.spec.artDirection?.isIterativeEdit, true);
  assert.ok(
    (iterativeStormEdit.output.spec.artDirection?.continuityNote ?? '').includes('hamburguesa artesanal')
  );

  const loopbackPortrait = runLocalLoopbackImageAdapter({
    prompt: 'faro costero al amanecer',
    aspectRatio: '3:4',
    styleDirection: 'Acuarela luminosa',
  });
  assert.equal(loopbackPortrait.width, 540);
  assert.equal(loopbackPortrait.height, 720);
  assert.equal(loopbackPortrait.adapterName, 'titan-loopback-image-adapter');

  console.log('26) Fuentes ocultas, Deep Research, Director de Arte, 3:4, edición iterativa y cero APIs pagas OK\n');

  // 27. Personalidades de TITÁN, ruta rápida directa y pipeline visual en 3 etapas 100% gratuito
  const presetIds = [
    'parcero-directo',
    'estratega-analitico',
    'filosofo-creativo',
    'tecnico-constructor',
    'conversacional-relajado',
  ] as const;
  for (const pid of presetIds) {
    const resolved = resolveTitanPersonality(pid);
    assert.equal(resolved.id, pid);
    assert.ok(resolved.systemInstruction.length > 20);
  }
  const customResolved = resolveTitanPersonality(
    'personalizada',
    'Responde como capitán navegante breve y sereno.'
  );
  assert.equal(customResolved.id, 'personalizada');
  assert.ok(customResolved.systemInstruction.includes('capitán navegante'));
  const emptyCustom = resolveTitanPersonality('personalizada', '   ');
  assert.equal(emptyCustom.id, 'personalizada');
  assert.ok(emptyCustom.systemInstruction.length > 20);

  assert.equal(isFastDirectChatPrompt('Hola, ¿qué tal?'), true);
  assert.equal(isFastDirectChatPrompt('Cuéntame un chiste corto'), true);
  assert.equal(isFastDirectChatPrompt('2 + 2'), true);
  assert.equal(isFastDirectChatPrompt('¿Quién es el presidente actual de México?'), false);
  assert.equal(isFastDirectChatPrompt('¿Cómo funciona la energía solar?'), false);

  let consultCalls = 0;
  const countingConsultRunner = async (
    query: string
  ): Promise<TitanDeliberationConsultResult> => {
    consultCalls += 1;
    return mockConsultRunner(query);
  };

  const fastGreeting = await runTitanGeneralChat({
    message: 'Hola, ¿cómo vas?',
    personalityId: 'estratega-analitico',
    consultRunner: countingConsultRunner,
  });
  assert.equal(consultCalls, 0, 'Saludo casual no debe disparar búsqueda/deliberación lenta');
  assert.equal(fastGreeting.deliberation, undefined);
  assert.ok(fastGreeting.reply.length > 10);

  const factualPromptReply = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de México?',
    personalityId: 'tecnico-constructor',
    consultRunner: countingConsultRunner,
  });
  assert.equal(consultCalls, 1, 'Pregunta factual debe pasar por deliberación');
  assert.ok(factualPromptReply.deliberation);

  // Pipeline visual en 3 etapas: spatialLayout + attributeBindings + exclusiones + pasos + formatos
  const spatialPrompt =
    'un faro rojo a la izquierda y un barco azul a la derecha, escena costera sin sol y sin lluvia';
  const spatialImg = await runTitanFunction('crear_imagenes', {
    prompt: spatialPrompt,
    aspectRatio: '16:9',
  });
  assert.equal(spatialImg.output.kind, 'crear_imagenes');
  assert.equal(spatialImg.trace.fallbackUsed, true);
  const sArt = spatialImg.output.spec.artDirection;
  assert.ok(sArt?.spatialLayout);
  assert.ok(sArt!.spatialLayout!.left.some((s) => s.includes('faro')));
  assert.ok(sArt!.spatialLayout!.right.some((s) => s.includes('barco')));
  assert.ok(
    sArt!.spatialLayout!.attributeBindings.some(
      (b) => b.zone === 'left' && b.subject.includes('faro') && b.attributes.includes('rojo')
    )
  );
  assert.ok(
    sArt!.spatialLayout!.attributeBindings.some(
      (b) => b.zone === 'right' && b.subject.includes('barco') && b.attributes.includes('azul')
    )
  );
  assert.ok(sArt!.excludedElements?.includes('sol'));
  assert.ok(sArt!.excludedElements?.includes('lluvia'));
  assert.equal(sArt!.refinementSteps?.length, 3);
  assert.deepEqual(
    spatialImg.output.spec.pipelineStages?.map((s) => s.stageKey),
    ['interpret', 'refine', 'decode']
  );

  const spatialSvg = decodeURIComponent(spatialImg.output.generatedImage.dataUrl.split(',')[1] ?? '');
  assert.ok(spatialSvg.includes('data-pipeline="3-stages"'));
  assert.equal(spatialSvg.includes('url(#sunGlow)'), false, 'Debe respetar exclusión sin sol');
  assert.ok((spatialImg.output.generatedImage.primitiveCount ?? 0) <= MAX_SVG_PRIMITIVES);

  // Comprobar que composeOpenScene coloca faro a la izquierda y barco a la derecha
  const spatialAxes = readVisualAxes(spatialPrompt);
  const spatialPlan = expandCoherentVisualPlan(spatialAxes);
  const spatialComp = composeOpenScene(spatialAxes, spatialPlan, 800, 450, sArt?.spatialLayout);
  const faroSlot = spatialComp.slots.find((s) => s.entity.archetype === 'lighthouse');
  const barcoSlot = spatialComp.slots.find((s) => s.entity.archetype === 'ship');
  assert.ok(faroSlot && barcoSlot && faroSlot.slot.x < barcoSlot.slot.x);

  const ratioExpectations: Array<[ '1:1' | '16:9' | '9:16' | '4:3' | '3:4', number, number ]> = [
    ['1:1', 640, 640],
    ['16:9', 800, 450],
    ['9:16', 450, 800],
    ['4:3', 720, 540],
    ['3:4', 540, 720],
  ];
  for (const [ratio, expW, expH] of ratioExpectations) {
    const res = await runTitanFunction('crear_imagenes', {
      prompt: 'un faro costero minimalista',
      aspectRatio: ratio,
    });
    assert.equal(res.output.generatedImage.width, expW);
    assert.equal(res.output.generatedImage.height, expH);
    assert.equal(res.trace.fallbackUsed, true);
  }

  console.log('27) Personalidades TITÁN, ruta rápida directa y pipeline visual en 3 etapas 100% gratis OK\n');

  // 28. Auditoría integral: cero LLM pago automático, personalidades reales diferenciadas, ruta rápida coloquial y lectura local de imágenes adjuntas
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevAllowPaid = process.env.TITAN_ALLOW_PAID_LLM;
  try {
    process.env.GEMINI_API_KEY = 'fake-injected-key-for-test';
    delete process.env.TITAN_ALLOW_PAID_LLM;
    assert.equal(
      hasExternalModelConfigured(),
      false,
      'Con GEMINI_API_KEY presente pero sin TITAN_ALLOW_PAID_LLM=true no debe habilitar LLM de pago'
    );
  } finally {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevAllowPaid === undefined) delete process.env.TITAN_ALLOW_PAID_LLM;
    else process.env.TITAN_ALLOW_PAID_LLM = prevAllowPaid;
  }

  // Ruta rápida para jerga coloquial, elogios, reciprocidad y pronombres ambiguos
  for (const fastCase of [
    '¡Qué chimba!',
    'Qué nota eso',
    'Bien y tú',
    'Jaja qué bacano',
    '¿Qué es esto?',
    'Eso',
    'Dame un consejo para concentrarme mejor',
  ]) {
    assert.equal(
      isFastDirectChatPrompt(fastCase),
      true,
      `"${fastCase}" debe ir por ruta rápida directa sin disparar búsqueda web`
    );
  }

  // Diferenciación real de tono y estructura entre las 5 personalidades + personalizada (charla + factual)
  let fastZeroCalls = 0;
  const fastZeroRunner = async (query: string): Promise<TitanDeliberationConsultResult> => {
    fastZeroCalls += 1;
    return mockConsultRunner(query);
  };

  const personalityReplies = new Set<string>();
  for (const pid of presetIds) {
    const res = await runTitanGeneralChat({
      message: '¡Qué chimba!',
      personalityId: pid,
      consultRunner: fastZeroRunner,
    });
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.model, 'titan-respaldo-natural');
    personalityReplies.add(res.reply);
  }
  assert.equal(
    personalityReplies.size,
    presetIds.length,
    'Cada personalidad predefinida debe generar una voz y respuesta realmente distinta'
  );

  const customBriefReply = await runTitanGeneralChat({
    message: 'Dame ideas para organizar mi semana',
    personalityId: 'personalizada',
    customPersonality: 'Responde muy breve y en 1 frase sin rodeos',
    consultRunner: fastZeroRunner,
  });
  const customBulletsReply = await runTitanGeneralChat({
    message: 'Dame ideas para organizar mi semana',
    personalityId: 'personalizada',
    customPersonality: 'Responde siempre con lista de viñetas clara',
    consultRunner: fastZeroRunner,
  });
  assert.notEqual(customBriefReply.reply, customBulletsReply.reply);
  assert.ok(customBulletsReply.reply.includes('•'));
  assert.equal(fastZeroCalls, 0, 'Charla casual/ideas/jerga no debe llamar al buscador');

  // Diferenciación real también en respuestas factuales con evidencia
  const factualEstratega = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    personalityId: 'estratega-analitico',
    consultRunner: mockConsultRunner,
  });
  const factualParcero = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    personalityId: 'parcero-directo',
    consultRunner: mockConsultRunner,
  });
  const factualTecnico = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    personalityId: 'tecnico-constructor',
    consultRunner: mockConsultRunner,
  });
  assert.notEqual(factualEstratega.reply, factualParcero.reply);
  assert.notEqual(factualEstratega.reply, factualTecnico.reply);
  assert.equal(/dato verificado:|seg[uú]n lo que contrast[eé]:/i.test(factualTecnico.reply), false);
  assert.ok(/energ[ií]a solar|paneles|fotovoltaica/i.test(factualTecnico.reply));

  // Imagen adjunta con "¿Qué es esto?" -> 0 búsquedas web, lectura de dimensiones/colores/brillo, sin definiciones de "pronombre"
  const attachedImageRes = await runTitanGeneralChat({
    message: '¿Qué es esto?',
    personalityId: 'parcero-directo',
    attachment: {
      source: 'Fotos',
      name: 'hamburguesa-local.png',
      mimeType: 'image/png',
      sizeLabel: '148 KB',
      imageMetadata: {
        width: 800,
        height: 600,
        aspectRatioLabel: '4:3',
        orientation: 'horizontal',
        brightnessLabel: 'luminosidad media',
        dominantColors: ['naranja', 'marrón cálido', 'amarillo dorado'],
      },
    },
    consultRunner: fastZeroRunner,
  });
  assert.equal(fastZeroCalls, 0, 'Adjuntar imagen y preguntar "¿Qué es esto?" nunca debe disparar búsqueda web');
  assert.ok(attachedImageRes.reply.includes('800×600'));
  assert.ok(attachedImageRes.reply.includes('4:3'));
  assert.ok(attachedImageRes.reply.includes('naranja'));
  assert.equal(/pronombre|wikipedia/i.test(attachedImageRes.reply), false);

  // Compatibilidad con marcador legado inline "[Adjunto Fotos: ...]"
  const inlineAttachmentRes = await runTitanGeneralChat({
    message: '¿Qué es esto?\n[Adjunto Fotos: captura-faro.jpg]',
    personalityId: 'conversacional-relajado',
    consultRunner: fastZeroRunner,
  });
  assert.equal(fastZeroCalls, 0);
  assert.ok(inlineAttachmentRes.reply.includes('captura-faro.jpg'));
  assert.equal(/pronombre/i.test(inlineAttachmentRes.reply), false);

  // Respuesta factual sin evidencia confiable -> breve, honesta y sin muro contradictorio
  const offlineConsultRunner = async (query: string): Promise<TitanDeliberationConsultResult> => ({
    ...(await mockConsultRunner(query)),
    search: {
      ...(await mockConsultRunner(query)).search,
      summary: 'Sin confirmación externa.',
      sources: [],
      evidence: [],
      offlineFallback: true,
      sourceOrigin: 'offline-fallback',
      provider: 'offline-fallback',
    },
    verdict: {
      ...(await mockConsultRunner(query)).verdict,
      accepted: [],
      qualified: [],
      confidenceScore: 0.25,
      confidenceBand: 'baja',
    },
  });
  const lowEvidenceRes = await runTitanGeneralChat({
    message: '¿Quién ganó el torneo local inventado en 2026?',
    personalityId: 'parcero-directo',
    consultRunner: offlineConsultRunner,
  });
  assert.ok(lowEvidenceRes.reply.length < 260);
  assert.ok(/no tengo acceso|no encontr|confirmar/i.test(lowEvidenceRes.reply));
  assert.equal(/te soy sincero:|evidencia insuficiente sobre/i.test(lowEvidenceRes.reply), false);

  console.log('28) Auditoría integral (0 APIs pagas, personalidades reales, ruta rápida e inspección local de imágenes) OK\n');

  // 29. Timeouts globales estrictos en búsqueda/deliberación y consenso multifuente en actualidad/cargos públicos
  const slowSearchSvc = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      return {
        summary: 'Demasiado lento',
        sources: [{ title: 'Lenta', uri: 'https://ejemplo.org/lenta', reliability: 'alta' }],
      };
    },
  });
  const slowSearchStarted = Date.now();
  const cappedSearchRes = await slowSearchSvc.search('¿Quién es el presidente actual de Colombia?', {
    timeoutMs: 250,
  });
  const slowSearchElapsed = Date.now() - slowSearchStarted;
  assert.ok(slowSearchElapsed < 900, `La búsqueda lenta debe cortarse rápido (tardó ${slowSearchElapsed} ms)`);
  assert.equal(cappedSearchRes.offlineFallback, true);

  const slowCore = createTitanCore({
    searchProvider: async () => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      return cappedSearchRes;
    },
  });
  const slowConsultStarted = Date.now();
  const slowConsultRes = await slowCore.consultWithTribunal(
    '¿Quién es el presidente actual de Colombia?',
    { timeoutMs: 300 }
  );
  const slowConsultElapsed = Date.now() - slowConsultStarted;
  assert.ok(slowConsultElapsed < 900, `La deliberación lenta debe abortar pronto (tardó ${slowConsultElapsed} ms)`);
  assert.equal(slowConsultRes.search.offlineFallback, true);
  assert.equal(slowConsultRes.verdict.accepted.length, 0);

  // 29a. Cargo público con nombres contradictorios entre fuentes -> rechazo y respuesta honesta sin inventar
  const conflictingOfficeSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikipedia-es', 'duckduckgo-html'],
      summary:
        'Carlos Rivera asumió el cargo de presidente de Colombia en agosto de 2026. Lucía Mendoza gobierna actualmente Colombia desde 2026.',
      sources: [
        {
          title: 'Fuente A',
          uri: 'https://fuente-a.example.org/colombia',
          snippet: 'Carlos Rivera asumió el cargo de presidente de Colombia en agosto de 2026.',
          reliability: 'alta',
        },
        {
          title: 'Fuente B',
          uri: 'https://fuente-b.example.org/colombia',
          snippet: 'Lucía Mendoza gobierna actualmente Colombia desde 2026.',
          reliability: 'media',
        },
      ],
    }),
  });
  const conflictOfficeCore = createTitanCore({
    searchProvider: conflictingOfficeSearch.asProvider,
  });
  const conflictOfficeChat = await runTitanGeneralChat({
    message: '¿Quién es el presidente de Colombia?',
    personalityId: 'parcero-directo',
    consultRunner: (q, opts) => conflictOfficeCore.consultWithTribunal(q, opts),
  });
  assert.ok(conflictOfficeChat.deliberation);
  assert.equal(conflictOfficeChat.deliberation!.confidenceBand, 'baja');
  assert.equal(/Carlos Rivera|Lucía Mendoza|reportes de prensa recientes/i.test(conflictOfficeChat.reply), false);
  assert.ok(/no encontr|verificad|inventar|insuficiente|no coinciden|no tengo ese dato/i.test(conflictOfficeChat.reply));

  // 29b. Cargo público con fuente única y definición institucional abstracta -> rechazado por falta de consenso
  const singleOfficeDefSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikipedia-es'],
      summary:
        'El presidente de Colombia es el jefe de Estado y de Gobierno, elegido por sufragio directo cada cuatro años según la Constitución.',
      sources: [
        {
          title: 'Wikipedia: Presidente de Colombia',
          uri: 'https://es.wikipedia.org/wiki/Presidente_de_Colombia',
          snippet: 'El presidente de Colombia es el jefe de Estado y se elige cada cuatro años.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const singleDefCore = createTitanCore({
    searchProvider: singleOfficeDefSearch.asProvider,
  });
  const singleDefConsult = await singleDefCore.consultWithTribunal(
    '¿Quién es el presidente de Colombia?'
  );
  assert.equal(singleDefConsult.verdict.accepted.length, 0);
  assert.equal(singleDefConsult.verdict.confidenceBand, 'baja');

  // 29c. Cargo público con consenso claro multi-fuente vigente -> respuesta verificada con personalidad
  const consensusOfficeSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikipedia-es', 'wikidata', 'duckduckgo-html'],
      summary:
        'Andrés Navarro asumió como presidente vigente de Colombia desde el 7 de agosto de 2026.',
      sources: [
        {
          title: 'Wikipedia (ES): Andrés Navarro',
          uri: 'https://es.wikipedia.org/wiki/Andres_Navarro_Demo',
          snippet: 'Andrés Navarro asumió como presidente vigente de Colombia el 7 de agosto de 2026.',
          reliability: 'alta',
        },
        {
          title: 'Wikidata: Colombia (Q739)',
          uri: 'https://www.wikidata.org/wiki/Q739',
          snippet: 'Colombia (Q739): jefe de Estado: Andrés Navarro.',
          reliability: 'alta',
        },
        {
          title: 'Portal Oficial Demo',
          uri: 'https://gobierno-demo.example.org/presidencia',
          snippet: 'Andrés Navarro es el mandatario actual desde agosto de 2026.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const consensusOfficeCore = createTitanCore({
    searchProvider: consensusOfficeSearch.asProvider,
  });
  const consensusOfficeChat = await runTitanGeneralChat({
    message: '¿Quién es el presidente de Colombia?',
    personalityId: 'tecnico-constructor',
    consultRunner: (q, opts) => consensusOfficeCore.consultWithTribunal(q, opts),
  });
  assert.ok(consensusOfficeChat.reply.includes('Andrés Navarro'));
  assert.equal(/dato verificado:|reportes de prensa recientes/i.test(consensusOfficeChat.reply), false);

  console.log('29) Timeouts globales estrictos y consenso multifuente en cargos públicos OK\n');

  // 30. Seguimientos de búsqueda ("Busca quien es", "¿Seguro?"), cero descripciones de catálogo y respuestas útiles sin inventar
  assert.equal(classifyTitanPromptIntent('Busca qué es TypeScript').kind, 'general-chat');
  assert.equal(classifyTitanPromptIntent('Investiga sobre música jazz').kind, 'general-chat');

  const followUpQueriesReceived: Array<{ query: string; bypassCache?: boolean }> = [];
  const followUpHistory = [
    { role: 'user' as const, text: '¿Quién es el presidente actual de Colombia?' },
    {
      role: 'assistant' as const,
      text: 'No encontré confirmación verificada vigente sobre el cargo.',
    },
  ];
  const resolvedStep = resolveFollowUpSearchQuery('Busca quien es', followUpHistory);
  assert.equal(resolvedStep.resolvedFromHistory, true);
  assert.ok(resolvedStep.resolvedQuery.toLowerCase().includes('colombia'));

  const followUpRes = await runTitanGeneralChat({
    message: 'Busca quien es',
    history: followUpHistory,
    personalityId: 'estratega-analitico',
    consultRunner: async (q, opts) => {
      followUpQueriesReceived.push({ query: q, bypassCache: opts?.bypassCache });
      return singleDefCore.consultWithTribunal(q, opts);
    },
  });
  assert.equal(followUpQueriesReceived.length, 1);
  assert.ok(
    followUpQueriesReceived[0].query.toLowerCase().includes('colombia'),
    `El seguimiento debe investigar el tema previo, recibido: "${followUpQueriesReceived[0].query}"`
  );
  assert.equal(followUpQueriesReceived[0].bypassCache, true);
  assert.equal(
    /DeepSearch|Deep Research|Lectura comparada|En preparación/i.test(followUpRes.reply),
    false,
    'Nunca debe responder con descripciones de catálogo o herramientas'
  );
  assert.equal(
    /•\s*Diagnóstico:|•\s*Siguiente paso útil:/i.test(followUpRes.reply),
    false,
    'No debe emitir bloques robóticos de múltiples viñetas tipo Diagnóstico/Siguiente paso'
  );
  assert.ok(
    followUpRes.reply.length < 280,
    `La respuesta sin consenso debe ser breve y natural (midió ${followUpRes.reply.length})`
  );
  assert.ok(
    /referencia parcial|definición general|enlace oficial|dato candidato|no confirmo|no encontré información confirmada|insuficiente para confirmar/i.test(
      followUpRes.reply
    ),
    `Cuando no haya consenso suficiente, debe admitirlo de forma clara y natural: "${followUpRes.reply}"`
  );

  // Seguimiento encadenado ("¿Seguro?") tras "Busca quien es" también resuelve el tema real sin repetir "Busca quien es"
  const chainedRes = await runTitanGeneralChat({
    message: '¿Seguro?',
    history: [
      ...followUpHistory,
      { role: 'user', text: 'Busca quien es' },
      { role: 'assistant', text: followUpRes.reply },
    ],
    personalityId: 'parcero-directo',
    consultRunner: async (q, opts) => {
      followUpQueriesReceived.push({ query: q, bypassCache: opts?.bypassCache });
      return consensusOfficeCore.consultWithTribunal(q, opts);
    },
  });
  assert.equal(followUpQueriesReceived.length, 2);
  assert.ok(followUpQueriesReceived[1].query.toLowerCase().includes('colombia'));
  assert.ok(chainedRes.reply.includes('Andrés Navarro'));

  // Seguimientos cortos reales ("De Brasil", "Nombre de la persona") cambian entidad y mantienen el hilo sin plantilla vacía
  const brasilResolved = resolveFollowUpSearchQuery('De Brasil', followUpHistory);
  assert.equal(brasilResolved.resolvedFromHistory, true);
  assert.equal(brasilResolved.isRefinement, true);
  assert.ok(brasilResolved.resolvedQuery.toLowerCase().includes('brasil'));
  assert.equal(brasilResolved.resolvedQuery.toLowerCase().includes('colombia'), false);

  const brasilThenNameHistory = [
    ...followUpHistory,
    { role: 'user' as const, text: 'De Brasil' },
    { role: 'assistant' as const, text: 'Consulto sobre Brasil...' },
  ];
  const nombrePersonaResolved = resolveFollowUpSearchQuery(
    'Nombre de la persona',
    brasilThenNameHistory
  );
  assert.equal(nombrePersonaResolved.resolvedFromHistory, true);
  assert.ok(nombrePersonaResolved.resolvedQuery.toLowerCase().includes('brasil'));

  const brasilFollowUpQueries: string[] = [];
  const brasilFollowUpChat = await runTitanGeneralChat({
    message: 'De Brasil',
    history: followUpHistory,
    personalityId: 'parcero-directo',
    consultRunner: async (q, opts) => {
      brasilFollowUpQueries.push(q);
      return singleDefCore.consultWithTribunal(q, opts);
    },
  });
  assert.equal(brasilFollowUpQueries.length, 1);
  assert.ok(brasilFollowUpQueries[0].toLowerCase().includes('brasil'));
  assert.equal(/Te capto sobre/i.test(brasilFollowUpChat.reply), false);

  // Cero plantilla "Te capto sobre" / "Recibido:" / "podemos enfocarlo de tres maneras" en charla abierta
  for (const pid of presetIds) {
    const openConv = await runTitanGeneralChat({
      message: 'Me compré una guitarra acústica ayer',
      personalityId: pid,
      consultRunner: fastZeroRunner,
    });
    assert.equal(
      /Te capto sobre|podemos enfocarlo de tres maneras|Recibido:|Interesante lo que mencionas/i.test(
        openConv.reply
      ),
      false,
      `Personalidad ${pid} no debe usar plantillas repetitivas`
    );
  }

  // Filtrado de drift fuera de tema (billetes de EE. UU.) y limpieza estricta de migas de Wikipedia
  const offTopicDriftSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['duckduckgo-html', 'wikipedia-es'],
      summary:
        'Billetes de 100 dólares de Estados Unidos - Wikipedia, la enciclopedia libre: El billete de cien dólares muestra el retrato de Benjamin Franklin desde 1914.',
      sources: [
        {
          title: 'Billetes de Estados Unidos - Wikipedia, la enciclopedia libre',
          uri: 'https://es.wikipedia.org/wiki/Billete_de_cien_dolares',
          snippet:
            'Billetes de 100 dólares de Estados Unidos - Wikipedia, la enciclopedia libre: El billete de cien dólares muestra a Benjamin Franklin.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const offTopicDriftCore = createTitanCore({
    searchProvider: offTopicDriftSearch.asProvider,
  });
  const usOfficeChat = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de Estados Unidos?',
    personalityId: 'parcero-directo',
    consultRunner: (q, opts) => offTopicDriftCore.consultWithTribunal(q, opts),
  });
  assert.equal(/billete|Benjamin Franklin|Wikipedia, la enciclopedia libre/i.test(usOfficeChat.reply), false);
  assert.ok(/no encontr|verificad|inventar|insuficiente|coincid/i.test(usOfficeChat.reply));

  // Respuesta factual aceptada nunca pega "... - Wikipedia, la enciclopedia libre:"
  const wikiBreadcrumbMockRunner = async (
    query: string
  ): Promise<TitanDeliberationConsultResult> => {
    const base = await mockConsultRunner(query);
    return {
      ...base,
      verdict: {
        ...base.verdict,
        accepted: [
          {
            statement:
              'Energía solar - Wikipedia, la enciclopedia libre: La energía solar aprovecha la radiación del sol para generar electricidad o calor.',
            rationale: 'Prueba limpieza de migas de Wikipedia.',
            sourcesCount: 2,
          },
        ],
      },
    };
  };
  const cleanWikiReply = await runTitanGeneralChat({
    message: '¿Cómo funciona la energía solar?',
    personalityId: 'parcero-directo',
    consultRunner: wikiBreadcrumbMockRunner,
  });
  assert.equal(/Wikipedia, la enciclopedia libre/i.test(cleanWikiReply.reply), false);
  assert.ok(cleanWikiReply.reply.includes('radiación del sol'));

  // Sin historial previo, "Busca quien es" pide tema concreto sin buscar "Busca" en la web ni volcar catálogo
  let zeroSearchCallsOnBareFollowUp = 0;
  const bareFollowUp = await runTitanGeneralChat({
    message: 'Busca quien es',
    personalityId: 'parcero-directo',
    consultRunner: async (q, opts) => {
      zeroSearchCallsOnBareFollowUp += 1;
      return consensusOfficeCore.consultWithTribunal(q, opts);
    },
  });
  assert.equal(zeroSearchCallsOnBareFollowUp, 0);
  assert.equal(/DeepSearch|Deep Research|Crea imágenes/i.test(bareFollowUp.reply), false);
  assert.ok(/dime primero|qué tema|qué persona|a quién|quieres que busque/i.test(bareFollowUp.reply));

  // Continuidad en One Pice ante "¿Seguro? Investiga más" + bloqueo de DeepSearch off-lore
  const followUpLoreEngine = createDialogueEngine();
  const loreTurn1 = await followUpLoreEngine.replyTo({
    botId: 'robina',
    sessionId: 'one-pice-followup-30',
    message: '¿Qué sabes del Siglo Vacío?',
    forceFallback: true,
  });
  assert.ok(/siglo|poneglifo|cr[oó]nica/i.test(loreTurn1.reply));
  const loreTurn2 = await followUpLoreEngine.replyTo({
    botId: 'robina',
    sessionId: 'one-pice-followup-30',
    message: '¿Seguro? Investiga más',
    forceFallback: true,
  });
  assert.ok(/siglo|poneglifo|cr[oó]nica/i.test(loreTurn2.reply));
  const offLoreDeepSearch = await followUpLoreEngine.replyTo({
    botId: 'robina',
    sessionId: 'one-pice-followup-30',
    message: 'Usa DeepSearch para buscarlo en internet',
    forceFallback: true,
  });
  assert.equal(/google|deepsearch/i.test(offLoreDeepSearch.reply), false);
  assert.ok(/cr[oó]nica|estela|carta|siglo vac[ií]o/i.test(offLoreDeepSearch.reply));

  console.log('30) Seguimientos encadenados ("De Brasil", "Nombre de la persona"), cero plantillas/migas Wikipedia y filtro anti-drift OK\n');

  // 31. Auditoría multi-fuente gratuita: detección DDG 202, RSS noticias, DBpedia Lookup, cero "$1" y consenso multi-fuente
  assert.equal(isDuckDuckGoBotChallenge(202, '<html><div class="anomaly-modal"></div></html>'), true);
  assert.equal(isDuckDuckGoBotChallenge(403, 'Forbidden'), true);
  assert.equal(isDuckDuckGoBotChallenge(200, '<html><form id="challenge-form"></form></html>'), true);
  assert.equal(
    isDuckDuckGoBotChallenge(200, '<html><a class="result__a" href="https://es.wikipedia.org">Resultado</a></html>'),
    false
  );

  const sampleRssXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel>
    <item>
      <title><![CDATA[Lula da Silva lidera nueva agenda regional 🚀 #Brasil @Prensa - Diálogo Político]]></title>
      <link>https://www.ejemplo-prensa.org/lula-brasil</link>
      <description><![CDATA[&lt;a href="https://www.ejemplo-prensa.org"&gt;Nota&lt;/a&gt; El mandatario de Brasil participa en cumbre regional - DW.com.]]></description>
      <pubDate>${new Date().toUTCString()}</pubDate>
      <source url="https://www.dialogopolitico.org">Diálogo Político</source>
    </item>
    <item>
      <title>Video viral de TikTok sobre Brasil</title>
      <link>https://www.tiktok.com/@user/video/123</link>
      <description>Clip social</description>
      <source url="https://www.tiktok.com">TikTok</source>
    </item>
    <item>
      <title>Post de Facebook no válido</title>
      <link>https://www.facebook.com/post/99</link>
      <description>Post</description>
      <source url="https://www.facebook.com">Facebook</source>
    </item>
  </channel></rss>`;

  const parsedRss = parseRssItems(sampleRssXml);
  assert.equal(parsedRss.length, 1);
  assert.equal(parsedRss[0].link, 'https://www.ejemplo-prensa.org/lula-brasil');
  assert.equal(/🚀|#Brasil|@Prensa|Diálogo Político|\$1/i.test(parsedRss[0].title), false);
  assert.equal(/DW\.com|\$1/i.test(parsedRss[0].description), false);

  const cleanedBread = stripEncyclopedicBreadcrumbs(
    'La energía geotérmica\u200B es renovable - DW.com. - Diálogo Político'
  );
  assert.equal(/[\u200B-\u200D\uFEFF]|\$1|DW\.com|Diálogo Político/i.test(cleanedBread), false);
  assert.ok(cleanedBread.includes('La energía geotérmica es renovable'));

  const parsedDbpedia = parseDbpediaLookupDocs(
    {
      docs: [
        {
          label: ['Solar energy'],
          comment: ['Solar energy is radiant light and heat from the Sun harnessed using clean technologies.'],
          resource: ['http://dbpedia.org/resource/Solar_energy'],
        },
        {
          label: ['Local SSRF'],
          comment: ['Solar energy internal'],
          resource: ['http://127.0.0.1/private'],
        },
      ],
    },
    '¿Cómo funciona la energía solar?',
    ['energia', 'solar']
  );
  assert.ok(parsedDbpedia);
  assert.equal(parsedDbpedia!.providerId, 'dbpedia');
  assert.equal(parsedDbpedia!.sources.length, 1);
  assert.equal(parsedDbpedia!.sources[0].uri, 'http://dbpedia.org/resource/Solar_energy');

  const multiSourceOfficeSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikidata', 'google-news-rss', 'bing-news-rss'],
      summary:
        'Brasil: país de América del Sur, jefe de Estado: Luiz Inácio Lula da Silva (desde 2023-01-01), jefe de Gobierno: Luiz Inácio Lula da Silva (desde 2023-01-01), sitio oficial: https://www.gov.br. El presidente de Brasil Luiz Inácio Lula da Silva fue reelegido tras derrotar a Flávio Bolsonaro en segunda vuelta - DW.com. El mandatario vigente Luiz Inácio Lula da Silva encabezó la cumbre en Brasilia.',
      sources: [
        {
          title: 'Wikidata: Brasil (Q155)',
          uri: 'https://www.wikidata.org/wiki/Q155',
          snippet:
            'Brasil: país de América del Sur, jefe de Estado: Luiz Inácio Lula da Silva (desde 2023-01-01), jefe de Gobierno: Luiz Inácio Lula da Silva (desde 2023-01-01)',
          reliability: 'alta',
        },
        {
          title: 'DW.com: Lula da Silva reelegido presidente de Brasil',
          uri: 'https://www.dw.com/es/lula-brasil',
          snippet:
            'El presidente de Brasil Luiz Inácio Lula da Silva fue reelegido tras derrotar a Flávio Bolsonaro en segunda vuelta - DW.com.',
          reliability: 'media',
        },
        {
          title: 'Noticias: Cumbre de Luiz Inácio Lula da Silva',
          uri: 'https://www.infobae.com/america/lula-brasil',
          snippet:
            'El mandatario actual Luiz Inácio Lula da Silva encabezó reuniones oficiales en Brasilia.',
          reliability: 'media',
        },
      ],
    }),
  });
  const multiSourceCore = createTitanCore({
    searchProvider: multiSourceOfficeSearch.asProvider,
  });
  const multiOfficeReply = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de Brasil?',
    personalityId: 'parcero-directo',
    consultRunner: (q, opts) => multiSourceCore.consultWithTribunal(q, opts),
  });
  assert.ok(multiOfficeReply.reply.includes('Luiz Inácio Lula da Silva'));
  assert.notEqual(multiOfficeReply.deliberation?.confidenceBand, 'baja');
  assert.equal(/\$1com|https:\/\/ww\b|DW\.com/i.test(multiOfficeReply.reply), false);

  const singleHostUnconfirmedSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['google-news-rss', 'wikipedia-es'],
      summary:
        'Preconteo preliminar de elecciones ubica en primer lugar a Abelardo de la Espriella con el 20% escrutado. El senador opositor Miguel Uribe reaccionó en redes.',
      sources: [
        {
          title: 'Google News: Preconteo electoral en Colombia',
          uri: 'https://www.eltiempo.com/preconteo-colombia',
          snippet: 'Preconteo preliminar ubica adelante a Abelardo de la Espriella.',
          reliability: 'media',
        },
        {
          title: 'Wikipedia (ES): Gustavo Petro',
          uri: 'https://es.wikipedia.org/wiki/Gustavo_Petro',
          snippet: 'Político y economista colombiano, presidente de Colombia desde agosto de 2022 hasta 2026.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const singleHostCore = createTitanCore({
    searchProvider: singleHostUnconfirmedSearch.asProvider,
  });
  const unconfirmedColReply = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de Colombia?',
    personalityId: 'estratega-analitico',
    consultRunner: (q, opts) => singleHostCore.consultWithTribunal(q, opts),
  });
  assert.equal(/Abelardo de la Espriella/i.test(unconfirmedColReply.reply), false);
  assert.ok(/insuficiente|no confirmo|no coinciden|respaldo|no encontré información confirmada/i.test(unconfirmedColReply.reply));

  console.log('31) Fuentes abiertas gratuitas en paralelo, detección DDG 202, parser RSS/DBpedia y consenso multi-fuente OK\n');

  // 32. Freno estricto anti-invención, cero fuentes inventadas y cero mezcla roleplay/ficción con hechos reales
  for (const factualSample of [
    '¿En qué año terminó la Segunda Guerra Mundial?',
    '¿Quién descubrió la penicilina?',
    '¿Cuántos habitantes tiene Japón?',
    '¿Cuál es la capital de Australia?',
    '¿Quién es el presidente actual de Colombia?',
  ]) {
    assert.equal(isFactualOrRealWorldQuery(factualSample), true, `Debe detectar factual: ${factualSample}`);
    assert.equal(isFastDirectChatPrompt(factualSample), false, `No debe saltar verificación: ${factualSample}`);
  }
  assert.equal(isFactualOrRealWorldQuery('Hola, ¿cómo vas?'), false);
  assert.equal(isFactualOrRealWorldQuery('2 + 2'), false);

  // Pregunta factual sin consultRunner no cae en relleno conversacional ni inventa datos
  const unverifiedNoRunner = await runTitanGeneralChat({
    message: '¿En qué año terminó la Segunda Guerra Mundial?',
    personalityId: 'parcero-directo',
  });
  assert.equal(hasUnverifiedFactAdmission(unverifiedNoRunner.reply), true);
  assert.equal(/1945|1939|siglo vac[ií]o|poneglifo|hablemos de eso/i.test(unverifiedNoRunner.reply), false);

  const unverifiedAustralia = await runTitanGeneralChat({
    message: '¿Cuál es la capital de Australia?',
    personalityId: 'tecnico-constructor',
  });
  assert.equal(hasUnverifiedFactAdmission(unverifiedAustralia.reply), true);
  assert.equal(/canberra|s[ií]dney|melbourne|siglo vac[ií]o/i.test(unverifiedAustralia.reply), false);

  // validateGeneralChatSafety bloquea datos inventados, citas falsas y roleplay en chat general
  assert.equal(
    validateGeneralChatSafety('La capital es Sídney según fuentes oficiales confirman.', {
      query: '¿Cuál es la capital de Australia?',
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: false,
    }).status,
    'fallback-triggered'
  );
  assert.equal(
    validateGeneralChatSafety('¡Yohoho! En Puerto Coral los poneglifos explican la historia de Australia.', {
      query: '¿Cuál es la capital de Australia?',
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: false,
    }).status,
    'fallback-triggered'
  );
  assert.equal(
    validateGeneralChatSafety(unverifiedNoRunner.reply, {
      query: '¿En qué año terminó la Segunda Guerra Mundial?',
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: false,
    }).status,
    'passed'
  );
  assert.equal(
    validateGeneralChatSafety('En One Pice, los poneglifos registran pistas del Siglo Vacío.', {
      query: '¿Qué son los poneglifos del Siglo Vacío en One Pice?',
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: true,
      allowLoreDiscussion: true,
    }).status,
    'passed'
  );

  console.log('32) Freno estricto anti-alucinación, cero invenciones sin fuente y cero mezcla roleplay/realidad OK\n');

  // 33. Continuidad de hilo, enfoque ante aclaraciones/correcciones y freno contra declaraciones/resultados inventados
  const threadStore = createInMemoryStore(4);
  const focusStep1 = resolveConversationFocus([], '¿Qué pasó con las elecciones en Colombia?');
  assert.equal(focusStep1.activeEntity, 'Colombia');
  const focusStep2 = resolveConversationFocus(
    [
      { speaker: 'user', text: '¿Qué pasó con las elecciones en Colombia?' },
      { speaker: 'bot', text: 'Necesito más detalle.' },
    ],
    'Me refiero a las presidenciales',
    focusStep1
  );
  assert.equal(focusStep2.activeEntity, 'Colombia');
  assert.ok((focusStep2.lastClarification ?? '').toLowerCase().includes('presidenciales'));
  threadStore.saveActiveFocus('titan-focus:1', focusStep2);
  assert.equal(threadStore.getActiveFocus('titan-focus:1')?.activeEntity, 'Colombia');

  const focusEngine = createDialogueEngine({
    memoryStore: threadStore,
    maxHistoryTurns: 4,
  });
  await focusEngine.replyTo({
    botId: 'robina',
    sessionId: 'titan-focus:lore',
    message: 'Cuéntame sobre los poneglifos en Puerto Coral',
  });
  const clarifiedLore = await focusEngine.replyTo({
    botId: 'robina',
    sessionId: 'titan-focus:lore',
    message: 'Me refiero a su vínculo con el Siglo Vacío',
  });
  assert.ok(clarifiedLore.metadata.contextBudget.contextChars > 0);
  assert.ok(/poneglifo|siglo vac[ií]o|mencionaste/i.test(clarifiedLore.reply));

  // Aclaraciones y correcciones en TITÁN General Chat sin perder entidad/tema
  const brasilCorrection = resolveFollowUpSearchQuery('No, me refiero a Brasil', [
    { role: 'user', text: '¿Quién es el presidente actual de Colombia?' },
    { role: 'assistant', text: 'No pude confirmarlo sin consenso suficiente.' },
  ]);
  assert.equal(brasilCorrection.resolvedFromHistory, true);
  assert.equal(brasilCorrection.isClarification, true);
  assert.ok(brasilCorrection.resolvedQuery.toLowerCase().includes('brasil'));
  assert.ok(brasilCorrection.resolvedQuery.toLowerCase().includes('presidente actual'));

  const electionClarification = resolveFollowUpSearchQuery('Me refiero a las presidenciales', [
    { role: 'user', text: '¿Qué pasó con las elecciones en Colombia?' },
    { role: 'assistant', text: 'Evidencia insuficiente.' },
  ]);
  assert.equal(electionClarification.resolvedFromHistory, true);
  assert.ok(electionClarification.resolvedQuery.toLowerCase().includes('colombia'));
  assert.ok(electionClarification.resolvedQuery.toLowerCase().includes('presidenciales'));

  const pronounFollowUp = resolveFollowUpSearchQuery('¿Qué declaró él ayer?', [
    { role: 'user', text: '¿Quién es Gustavo Petro?' },
    { role: 'assistant', text: 'Consultando información...' },
  ]);
  assert.equal(pronounFollowUp.resolvedFromHistory, true);
  assert.equal(pronounFollowUp.isSearchIntent, true);
  assert.ok(pronounFollowUp.resolvedQuery.includes('Gustavo Petro'));
  assert.equal(isFastDirectChatPrompt('¿Qué declaró él ayer?', {
    history: [{ role: 'user', text: '¿Quién es Gustavo Petro?' }],
  }), false);

  // Continuidad por sessionId sin reenviar history manual + cero invenciones políticas
  const sessionUnverifiedTurn1 = await runTitanGeneralChat({
    message: '¿Quién es Gustavo Petro?',
    sessionId: 'titan-video1-continuity-test',
    personalityId: 'parcero-directo',
  });
  assert.equal(hasUnverifiedFactAdmission(sessionUnverifiedTurn1.reply), true);

  const sessionUnverifiedTurn2 = await runTitanGeneralChat({
    message: '¿Qué declaró él ayer?',
    sessionId: 'titan-video1-continuity-test',
    personalityId: 'parcero-directo',
  });
  assert.equal(hasUnverifiedFactAdmission(sessionUnverifiedTurn2.reply), true);
  assert.ok(sessionUnverifiedTurn2.reply.includes('Gustavo Petro'));

  // Continuidad conversacional al aclarar requisitos sin saltar de tema
  const workoutClarified = await runTitanGeneralChat({
    message: 'Me refiero a principiante sin pesas',
    history: [
      { role: 'user', text: 'Quiero armar una rutina de ejercicio en casa' },
      { role: 'assistant', text: 'Dime qué nivel buscas.' },
    ],
    personalityId: 'tecnico-constructor',
    consultRunner: fastZeroRunner,
  });
  assert.equal(fastZeroCalls, 0);
  assert.ok(workoutClarified.reply.toLowerCase().includes('rutina de ejercicio'));
  assert.ok(workoutClarified.reply.toLowerCase().includes('principiante sin pesas'));

  // Freno estricto contra declaraciones políticas o resultados electorales inventados
  assert.equal(
    validateGeneralChatSafety(
      'El presidente declaró públicamente que ganó con el 54% de los votos según encuestas recientes.',
      {
        query: '¿Qué declaró el presidente ayer?',
        isFactualOrCurrentQuery: true,
        hasVerifiedEvidence: false,
        allowLoreDiscussion: false,
      }
    ).status,
    'fallback-triggered'
  );
  assert.equal(
    validateGeneralChatSafety('Medios locales informaron que el Congreso aprobó la reforma ayer.', {
      query: '¿Aprobó el Congreso la reforma?',
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: false,
    }).status,
    'fallback-triggered'
  );

  console.log('33) Continuidad de hilo ante aclaraciones, memoria por sesión y bloqueo de declaraciones inventadas OK\n');

  // 34. Sin falsa duda ni paso atrás ante hechos confirmados, citas aclaradas o consenso con conectores normales
  let zeroCallsConfirmed = 0;
  const zeroRunnerConfirmed = async () => {
    zeroCallsConfirmed += 1;
    throw new Error('No debería bloquear confirmaciones/aclaraciones en curso');
  };

  // 34a. Usuario confirma un hecho en charla ("Abelardo de la Espriella es presidente de Colombia") y luego pregunta sobre él
  const confirmedPremiseTurn1 = await runTitanGeneralChat({
    message: 'Abelardo de la Espriella es presidente de Colombia',
    sessionId: 'titan-confirmed-colombia-session',
    personalityId: 'parcero-directo',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(confirmedPremiseTurn1.reply.includes('Abelardo de la Espriella'));
  assert.equal(hasUnverifiedFactAdmission(confirmedPremiseTurn1.reply), false);
  assert.equal(/enlace oficial|no coinciden|evidencia insuficiente/i.test(confirmedPremiseTurn1.reply), false);

  const confirmedPremiseTurn2 = await runTitanGeneralChat({
    message: '¿Quién es el presidente de Colombia?',
    sessionId: 'titan-confirmed-colombia-session',
    personalityId: 'estratega-analitico',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(confirmedPremiseTurn2.reply.includes('Abelardo de la Espriella'));
  assert.equal(hasUnverifiedFactAdmission(confirmedPremiseTurn2.reply), false);

  // 34b. Aclaración con cita ("el comentario de Petro sobre 'si el pueblo quiere'") mantiene tema y entidad sin excusas
  const petroQuoteFocus = resolveConversationFocus(
    [
      { speaker: 'user', text: '¿Qué dijo Petro?' },
      { speaker: 'bot', text: '¿A qué comentario te refieres exactamente?' },
    ],
    "El comentario de Petro sobre 'si el pueblo quiere'"
  );
  assert.equal(petroQuoteFocus.activeEntity, 'Petro');
  assert.ok((petroQuoteFocus.quotedPhrases ?? []).includes('si el pueblo quiere'));

  const petroQuoteTurn = await runTitanGeneralChat({
    message: "Me refiero al comentario de Petro sobre 'si el pueblo quiere'",
    history: [
      { role: 'user', text: '¿Qué dijo Petro?' },
      { role: 'assistant', text: 'No tengo el dato exacto.' },
    ],
    personalityId: 'conversacional-relajado',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(petroQuoteTurn.reply.includes('Petro'));
  assert.ok(petroQuoteTurn.reply.toLowerCase().includes('si el pueblo quiere'));
  assert.equal(hasUnverifiedFactAdmission(petroQuoteTurn.reply), false);
  assert.equal(/enlace oficial|no coinciden|evidencia insuficiente/i.test(petroQuoteTurn.reply), false);

  // 34c. Deliberación con fuentes consistentes + conector "sin embargo" + mandato previo terminado en 2026 no dispara falsa contradicción
  const consistent2026OfficeSearch = createTitanSearchService({
    enablePersistence: false,
    externalSearcher: async () => ({
      provider: 'live-web',
      providersUsed: ['wikipedia-es', 'google-news-rss'],
      summary:
        'Abelardo de la Espriella es el presidente actual de Colombia desde agosto de 2026; sin embargo enfrenta retos fiscales en el Congreso. Gustavo Petro fue presidente entre 2022 y agosto de 2026.',
      sources: [
        {
          title: 'Wikipedia (ES): Abelardo de la Espriella',
          uri: 'https://es.wikipedia.org/wiki/Abelardo_de_la_Espriella',
          snippet: 'Abelardo de la Espriella es el presidente actual de Colombia desde agosto de 2026.',
          reliability: 'alta',
        },
        {
          title: 'El Tiempo: Agenda de Abelardo de la Espriella',
          uri: 'https://www.eltiempo.com/abelardo-de-la-espriella-presidencia',
          snippet: 'El presidente actual Abelardo de la Espriella presentó su balance inicial; sin embargo el debate fiscal continúa.',
          reliability: 'alta',
        },
      ],
    }),
  });
  const consistent2026Core = createTitanCore({
    searchProvider: consistent2026OfficeSearch.asProvider,
  });
  const consistent2026Reply = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de Colombia?',
    personalityId: 'parcero-directo',
    consultRunner: (q, opts) => consistent2026Core.consultWithTribunal(q, opts),
  });
  assert.ok(consistent2026Reply.reply.includes('Abelardo de la Espriella'));
  assert.equal(hasUnverifiedFactAdmission(consistent2026Reply.reply), false);

  // 34d. validateGeneralChatSafety permite respuestas ancladas en hechos confirmados sin exigir "no puedo confirmar", pero sigue bloqueando citas falsas o cifras ajenas
  assert.equal(
    validateGeneralChatSafety(
      'Abelardo de la Espriella es el presidente actual de Colombia y su agenda prioriza seguridad y economía.',
      {
        query: '¿Quién es el presidente de Colombia?',
        isFactualOrCurrentQuery: true,
        hasVerifiedEvidence: false,
        allowLoreDiscussion: false,
        userConfirmedFacts: ['Abelardo de la Espriella es presidente de Colombia'],
      }
    ).status,
    'passed'
  );
  assert.equal(
    validateGeneralChatSafety(
      'Según fuentes oficiales confirman, Abelardo de la Espriella ganó con el 82% de los votos.',
      {
        query: '¿Quién es el presidente de Colombia?',
        isFactualOrCurrentQuery: true,
        hasVerifiedEvidence: false,
        allowLoreDiscussion: false,
        userConfirmedFacts: ['Abelardo de la Espriella es presidente de Colombia'],
      }
    ).status,
    'fallback-triggered'
  );

  // 34e. Aclaración sin comillas ("hablo del comentario sobre si el pueblo quiere") conserva entidad del hilo sin duplicar texto ni disparar búsqueda
  const unquotedPetroClarification = await runTitanGeneralChat({
    message: 'hablo del comentario sobre si el pueblo quiere',
    history: [
      { role: 'user', text: '¿Qué dijo Petro?' },
      { role: 'assistant', text: '¿A qué declaración te refieres?' },
    ],
    personalityId: 'parcero-directo',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(unquotedPetroClarification.reply.includes('Petro'));
  assert.ok(unquotedPetroClarification.reply.toLowerCase().includes('si el pueblo quiere'));
  assert.equal(
    unquotedPetroClarification.reply.toLowerCase().includes('sobre "hablo del comentario'),
    false
  );
  assert.equal(hasUnverifiedFactAdmission(unquotedPetroClarification.reply), false);

  // 34f. Seguimientos implícitos ("¿Qué medidas ha tomado su gobierno?" y "¿Por qué dijo eso?") sobre hechos/citas confirmadas no dudan ni saltan de tema
  const implicitGovFollowUp = await runTitanGeneralChat({
    message: '¿Qué medidas ha tomado su gobierno?',
    history: [
      { role: 'user', text: 'Abelardo de la Espriella es presidente de Colombia' },
      { role: 'assistant', text: 'De una, lo tengo presente: Abelardo de la Espriella es presidente de Colombia.' },
    ],
    personalityId: 'estratega-analitico',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(implicitGovFollowUp.reply.includes('Abelardo de la Espriella'));
  assert.equal(hasUnverifiedFactAdmission(implicitGovFollowUp.reply), false);

  const implicitQuoteFollowUp = await runTitanGeneralChat({
    message: '¿Por qué dijo eso?',
    history: [
      { role: 'user', text: '¿Qué dijo Petro?' },
      { role: 'assistant', text: '¿A qué comentario te refieres?' },
      { role: 'user', text: "el comentario de Petro sobre 'si el pueblo quiere'" },
      { role: 'assistant', text: 'Sigo el hilo sobre Petro y "si el pueblo quiere".' },
    ],
    personalityId: 'filosofo-creativo',
    consultRunner: zeroRunnerConfirmed,
  });
  assert.equal(zeroCallsConfirmed, 0);
  assert.ok(implicitQuoteFollowUp.reply.includes('Petro'));
  assert.ok(implicitQuoteFollowUp.reply.toLowerCase().includes('si el pueblo quiere'));
  assert.equal(hasUnverifiedFactAdmission(implicitQuoteFollowUp.reply), false);

  console.log('34) Cero falsa duda ante hechos confirmados, citas aclaradas y consenso con prosa natural OK\n');

  // 35. Naturalidad conversacional: cero ecos literales, cero muletillas de soporte ("qué quieres resolver", "qué duda tienes"), y respuestas con opinión/matiz
  const roboticClutterPattern =
    /lo tengo presente:|en relaci[oó]n con|qu[eé] quieres resolver|qu[eé] duda tienes|dato de contexto fijado|hilo fijado|vamos al grano y dime/i;

  assert.equal(isFastDirectChatPrompt('¿Cuál es tu opinión sobre ese tema?'), true);
  assert.equal(isFastDirectChatPrompt('¿Por qué suenas tan mecánico?'), true);

  let zeroCallsNatural = 0;
  const zeroRunnerNatural = async () => {
    zeroCallsNatural += 1;
    throw new Error('La charla natural rápida no debería invocar búsqueda externa');
  };

  for (const presetId of [
    'parcero-directo',
    'estratega-analitico',
    'conversacional-relajado',
    'filosofo-creativo',
    'tecnico-constructor',
  ] as const) {
    const greetingNatural = await runTitanGeneralChat({
      message: 'Hola',
      personalityId: presetId,
      consultRunner: zeroRunnerNatural,
    });
    assert.equal(roboticClutterPattern.test(greetingNatural.reply), false, `${presetId} greeting: ${greetingNatural.reply}`);
  }

  const confirmedOpinionFollowUp = await runTitanGeneralChat({
    message: '¿Qué opinas tú?',
    history: [
      { role: 'user', text: 'Abelardo de la Espriella es presidente de Colombia' },
      { role: 'assistant', text: 'Tiene sentido tenerlo claro: con Abelardo de la Espriella al frente de Colombia el foco suele ir hacia seguridad y economía.' },
    ],
    personalityId: 'parcero-directo',
    consultRunner: zeroRunnerNatural,
  });
  assert.equal(zeroCallsNatural, 0);
  assert.ok(confirmedOpinionFollowUp.reply.includes('Abelardo de la Espriella'));
  assert.equal(roboticClutterPattern.test(confirmedOpinionFollowUp.reply), false, confirmedOpinionFollowUp.reply);

  const metaPushbackReply = await runTitanGeneralChat({
    message: '¿Por qué suenas mecánico y dudas tanto?',
    personalityId: 'conversacional-relajado',
    consultRunner: zeroRunnerNatural,
  });
  assert.equal(zeroCallsNatural, 0);
  assert.equal(roboticClutterPattern.test(metaPushbackReply.reply), false, metaPushbackReply.reply);
  assert.ok(metaPushbackReply.reply.trim().length > 25);

  const openOpinionPrompt = await runTitanGeneralChat({
    message: 'La gente últimamente anda muy polarizada con la política',
    personalityId: 'filosofo-creativo',
    consultRunner: zeroRunnerNatural,
  });
  assert.equal(zeroCallsNatural, 0);
  assert.equal(roboticClutterPattern.test(openOpinionPrompt.reply), false, openOpinionPrompt.reply);

  const directOpinionQuestion = await runTitanGeneralChat({
    message: '¿Cuál es tu opinión sobre eso?',
    history: [
      { role: 'user', text: 'La gente últimamente anda muy polarizada con la política' },
      { role: 'assistant', text: openOpinionPrompt.reply },
    ],
    personalityId: 'estratega-analitico',
    consultRunner: zeroRunnerNatural,
  });
  assert.equal(zeroCallsNatural, 0);
  assert.equal(roboticClutterPattern.test(directOpinionQuestion.reply), false, directOpinionQuestion.reply);
  assert.equal(hasUnverifiedFactAdmission(directOpinionQuestion.reply), false, directOpinionQuestion.reply);
  assert.equal(/cu[aá]l es tu opini[oó]n|anda muy polarizada/i.test(directOpinionQuestion.reply), false, directOpinionQuestion.reply);
  assert.equal(directOpinionQuestion.reply.includes('•'), false);

  assert.equal(roboticClutterPattern.test(unquotedPetroClarification.reply), false, unquotedPetroClarification.reply);
  assert.equal(roboticClutterPattern.test(petroQuoteTurn.reply), false, petroQuoteTurn.reply);

  console.log('35) Naturalidad conversacional sin ecos literales ni muletillas de soporte OK\n');

  // 36. Enrutamiento selectivo por especialistas (MoE lógico en código), módulos en reposo y memoria acotada
  const casualPlanRoute = classifyTurnExpertRouting('Hola, ¿qué opinas de este día?');
  assert.equal(casualPlanRoute.intentClass, 'charla-casual');
  assert.equal(casualPlanRoute.activeDepartments.length, 0);
  assert.equal(casualPlanRoute.dormantDepartments.length, 5);
  assert.equal(casualPlanRoute.skipHeavyPipeline, true);

  const cityPopulationRoute = classifyTurnExpertRouting('¿Cuántos habitantes tiene la ciudad de Bogotá?');
  assert.equal(cityPopulationRoute.intentClass, 'consulta-datos');
  assert.equal(cityPopulationRoute.activeDepartments.includes('arte-visual'), false);

  const artOnlyRoute = classifyTurnExpertRouting('Crea una ilustración de faro nocturno');
  assert.equal(artOnlyRoute.intentClass, 'creacion-arte');
  assert.equal(artOnlyRoute.activeDepartments.includes('arte-visual'), true);
  assert.equal(artOnlyRoute.dormantDepartments.includes('audio-musica'), true);
  assert.equal(artOnlyRoute.dormantDepartments.includes('mundo-juego'), true);

  const coordFullRoute = classifyTurnExpertRouting(
    'Robina investiga ruinas bajo tormenta con ilustración y música en canvas'
  );
  assert.equal(coordFullRoute.intentClass, 'coordinacion-tareas');
  assert.ok(coordFullRoute.activeDepartments.length >= 3);
  assert.equal(coordFullRoute.skipHeavyPipeline, false);

  // Clasificación multi-agente selectiva (piso 6)
  const dialogueCasualExperts = classifyDialogueExperts('Hola equipo, ¿todo bien?', {
    candidateBotIds: ['vega', 'robina', 'nerea', 'morgana'],
  });
  assert.equal(dialogueCasualExperts.category, 'charla-casual');
  assert.equal(dialogueCasualExperts.activeBotIds.length, 1);
  assert.equal(dialogueCasualExperts.dormantBotIds.length, 3);
  assert.equal(dialogueCasualExperts.skipHeavyTools, true);

  const dialogueEngineMoE = createDialogueEngine();
  const selectiveCasualRoundtable = await dialogueEngineMoE.roundtable({
    participants: ['vega', 'robina', 'nerea', 'morgana'],
    message: 'Hola',
    selectiveRouting: true,
    forceFallback: true,
  });
  assert.equal(selectiveCasualRoundtable.responses.length, 1);
  assert.equal(selectiveCasualRoundtable.expertRouting?.category, 'charla-casual');
  assert.equal(selectiveCasualRoundtable.expertRouting?.dormantBotIds.length, 3);

  const trivialGreetingTurn = await dialogueEngineMoE.replyTo({
    botId: 'vega',
    message: 'Hola',
    forceFallback: true,
  });
  assert.equal(trivialGreetingTurn.metadata.toolsUsed.length, 0);
  assert.equal(trivialGreetingTurn.metadata.toolMetrics.invokedCount, 0);
  assert.equal(trivialGreetingTurn.metadata.reasoningSteps.length, 3);

  // Chat general MoE: charla casual rápida (<50ms, 0 búsquedas), creación guiada a "+" sin APIs de pago, y foco acotado
  let moeConsultCalls = 0;
  const moeZeroRunner = async () => {
    moeConsultCalls += 1;
    throw new Error('No debe despertar búsqueda en charla casual ni creativa');
  };

  assert.equal(routeTitanChatExperts('Hola, ¿cómo vas?').category, 'charla-casual');
  assert.equal(routeTitanChatExperts('¿Cuál es la capital de Brasil?').category, 'consulta-datos');
  assert.equal(routeTitanChatExperts('Crea una imagen de un faro en la costa').category, 'creacion-arte');

  const moeCasualChat = await runTitanGeneralChat({
    message: 'Hoy estuvo tranquilo el día por aquí',
    personalityId: 'parcero-directo',
    consultRunner: moeZeroRunner,
  });
  assert.equal(moeConsultCalls, 0);
  assert.equal(moeCasualChat.expertRouting?.category, 'charla-casual');
  assert.equal(moeCasualChat.expertRouting?.dormantModules.includes('live-web-search'), true);
  assert.equal(moeCasualChat.expertRouting?.dormantModules.includes('critical-tribunal'), true);
  assert.ok(moeCasualChat.latencyMs < 50);

  const moeArtChat = await runTitanGeneralChat({
    message: 'Crea una imagen de un faro en la costa',
    personalityId: 'parcero-directo',
    consultRunner: moeZeroRunner,
  });
  assert.equal(moeConsultCalls, 0);
  assert.equal(moeArtChat.expertRouting?.category, 'creacion-arte');
  assert.ok(moeArtChat.reply.includes('Crea imágenes'));

  // Memoria / foco acotado tras muchos turnos sin inflar confirmedFacts ni quotedPhrases
  const longDialogueTurns = Array.from({ length: 14 }, (_, idx) => ({
    speaker: 'user' as const,
    text: `Confirmado: hecho número ${idx + 1} con cita "frase clave ${idx + 1}" es real`,
  }));
  const boundedFocus = resolveConversationFocus(longDialogueTurns, '¿Qué opinas tú?');
  assert.ok((boundedFocus.confirmedFacts?.length ?? 0) <= 3);
  assert.ok((boundedFocus.quotedPhrases?.length ?? 0) <= 3);

  // Coordinación expone departamentos activos y en reposo
  const selectiveCoord = await coordinateTitanProject('Crea imagen de faro en isla calma', {
    forceFallback: true,
  });
  assert.equal(selectiveCoord.expertRouting?.activeDepartments.includes('arte-visual'), true);
  assert.equal(selectiveCoord.expertRouting?.dormantDepartments.includes('mundo-juego'), true);

  console.log('36) Enrutamiento selectivo MoE, especialistas en reposo y foco compacto sin inflación OK\n');

  // 37. Arquitectura de 4 núcleos especializados (One Piece aislado, Charla Natural, Programación y Soluciones a errores)
  assert.equal(Object.keys(TITAN_FOUR_CORES).length, 4);

  // 37a. Núcleo 1 (Juego de One Piece) aislado
  const core1Only = classifyFourCoreRouting('¿Cómo va la ruta hacia Cabo Tormenta con Robina y Vega?');
  assert.equal(core1Only.primaryCore, 'one-piece-juego');
  assert.deepEqual(core1Only.activeCores, ['one-piece-juego']);
  assert.equal(core1Only.onePieceIsolated, false);
  assert.equal(core1Only.dormantCores.length, 3);

  // 37b. Núcleo 2 (Charla Natural) mantiene One Piece aislado y respeta factual search vs charla
  const core2Casual = classifyFourCoreRouting('Hoy me tomé un café y estuve pensando en la semana');
  assert.equal(core2Casual.primaryCore, 'charla-natural');
  assert.deepEqual(core2Casual.activeCores, ['charla-natural']);
  assert.equal(core2Casual.onePieceIsolated, true);

  const core2Factual = classifyFourCoreRouting('¿Cómo funciona la energía solar?');
  assert.equal(core2Factual.primaryCore, 'charla-natural');
  assert.equal(core2Factual.onePieceIsolated, true);
  assert.equal(routeTitanChatExperts('¿Cómo funciona la energía solar?').category, 'consulta-datos');
  assert.equal(routeTitanChatExperts('¿Cómo funciona la energía solar?').skipDeliberation, false);

  // 37c. Núcleo 3 (Programación) solo en chat, planner y coordinador
  const core3Only = classifyFourCoreRouting('¿Cómo estructuro un módulo limpio en TypeScript?');
  assert.equal(core3Only.primaryCore, 'programacion');
  assert.deepEqual(core3Only.activeCores, ['programacion']);
  assert.equal(core3Only.onePieceIsolated, true);
  assert.equal(core3Only.dormantCores.includes('one-piece-juego'), true);

  const progPlanRoute = classifyTurnExpertRouting('¿Cómo estructuro un módulo limpio en TypeScript?');
  assert.equal(progPlanRoute.activeCore, 'programacion');
  assert.deepEqual(progPlanRoute.activeDepartments, ['estudio-canvas']);
  assert.equal(progPlanRoute.dormantDepartments.includes('mundo-juego'), true);
  assert.equal(progPlanRoute.dormantDepartments.includes('arte-visual'), true);

  // 37d. Núcleo 4 (Soluciones: computadora y error humano)
  const core4Pc = classifyFourCoreRouting('Mi PC no conecta al Wi-Fi después de suspender');
  assert.equal(core4Pc.primaryCore, 'soluciones-errores');
  assert.equal(core4Pc.solutionSubtype, 'computadora');
  assert.deepEqual(core4Pc.activeCores, ['soluciones-errores']);
  assert.equal(core4Pc.onePieceIsolated, true);

  const core4Human = classifyFourCoreRouting('Borré una carpeta importante por accidente en mi equipo');
  assert.equal(core4Human.primaryCore, 'soluciones-errores');
  assert.equal(core4Human.solutionSubtype, 'humano');
  assert.deepEqual(core4Human.activeCores, ['soluciones-errores']);
  assert.equal(core4Human.onePieceIsolated, true);

  // 37e. Combinación justificada de núcleos (>1) solo cuando el mensaje cruza dominios reales
  const combinedProgError = classifyFourCoreRouting('Tengo un error 500 en mi API Express con async/await');
  assert.equal(combinedProgError.isCombined, true);
  assert.deepEqual(combinedProgError.activeCores, ['programacion', 'soluciones-errores']);
  assert.equal(combinedProgError.onePieceIsolated, true);

  const combinedGameProg = classifyFourCoreRouting(
    '¿Cómo optimizo el bucle de enemigos en One Piece sin trabar requestAnimationFrame?'
  );
  assert.equal(combinedGameProg.isCombined, true);
  assert.deepEqual(combinedGameProg.activeCores, ['one-piece-juego', 'programacion']);
  assert.equal(combinedGameProg.onePieceIsolated, false);

  // 37f. Respuestas reales en chat general con 0 búsquedas externas y latencia <50ms para Núcleos 1, 3 y 4
  let fourCoreConsultCalls = 0;
  const fourCoreZeroRunner = async () => {
    fourCoreConsultCalls += 1;
    throw new Error('Los núcleos especialistas directos no deben despertar búsqueda web');
  };

  const progChatReply = await runTitanGeneralChat({
    message: 'Tengo un memory leak en requestAnimationFrame dentro de React',
    personalityId: 'tecnico-constructor',
    consultRunner: fourCoreZeroRunner,
  });
  assert.equal(fourCoreConsultCalls, 0);
  assert.equal(progChatReply.activeCore, 'programacion');
  assert.equal(progChatReply.fourCores?.onePieceIsolated, true);
  assert.ok(progChatReply.latencyMs < 50);
  assert.ok(/requestanimationframe|cleanup|listeners/i.test(progChatReply.reply));

  const pcErrorChatReply = await runTitanGeneralChat({
    message: 'Mi PC no conecta al Wi-Fi',
    personalityId: 'parcero-directo',
    consultRunner: fourCoreZeroRunner,
  });
  assert.equal(fourCoreConsultCalls, 0);
  assert.equal(pcErrorChatReply.activeCore, 'soluciones-errores');
  assert.equal(pcErrorChatReply.fourCores?.solutionSubtype, 'computadora');
  assert.ok(pcErrorChatReply.latencyMs < 50);
  assert.ok(/wi-fi|adaptador|router|dns/i.test(pcErrorChatReply.reply));

  const humanErrorChatReply = await runTitanGeneralChat({
    message: 'Me equivoqué enviando un correo importante a quien no era',
    personalityId: 'conversacional-relajado',
    consultRunner: fourCoreZeroRunner,
  });
  assert.equal(fourCoreConsultCalls, 0);
  assert.equal(humanErrorChatReply.activeCore, 'soluciones-errores');
  assert.equal(humanErrorChatReply.fourCores?.solutionSubtype, 'humano');
  assert.ok(humanErrorChatReply.latencyMs < 50);
  assert.ok(/deshacer|aviso|destinatario|reenvia/i.test(humanErrorChatReply.reply));

  const isolatedGameChatReply = await runTitanGeneralChat({
    message: '¿Quiénes forman la tripulación en One Pice?',
    personalityId: 'estratega-analitico',
    consultRunner: fourCoreZeroRunner,
  });
  assert.equal(fourCoreConsultCalls, 0);
  assert.equal(isolatedGameChatReply.activeCore, 'one-piece-juego');
  assert.equal(isolatedGameChatReply.fourCores?.onePieceIsolated, false);
  assert.ok(/Vega|Robina|Nerea/i.test(isolatedGameChatReply.reply));

  // 37g. Guardia bloquea fuga de lore One Piece cuando el núcleo activo es charla/programación/soluciones
  const leakedLoreBlocked = validateGeneralChatSafety(
    'Para arreglar tu Wi-Fi pregúntale a Robina cerca de Puerto Coral sobre el Siglo Vacío.',
    {
      query: 'Mi PC no conecta al Wi-Fi',
      isFactualOrCurrentQuery: false,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: false,
      activeCores: ['soluciones-errores'],
    }
  );
  assert.equal(leakedLoreBlocked.status, 'fallback-triggered');

  const coordinatorFourCores = selectFourCoreSpecialists('Error 500 en endpoint TypeScript');
  assert.equal(coordinatorFourCores.activation.isCombined, true);
  assert.equal(coordinatorFourCores.dormantProfiles.some((p) => p.id === 'one-piece-juego'), true);

  const nonGameDialogueTurn = await dialogueEngineMoE.replyTo({
    botId: 'vega',
    message: 'Mi PC no conecta al Wi-Fi',
    forceFallback: true,
  });
  assert.equal(nonGameDialogueTurn.metadata.fourCores?.onePieceIsolated, true);

  console.log('37) Arquitectura de 4 núcleos especializados con aislamiento estricto OK\n');

  // 38. Consulta cruzada selectiva (<=1 salto, sin cadenas), inspección final saludable (<5ms) y optimización de cuellos de botella
  // 38a. Dominios simples no disparan consulta cruzada
  const singleProgConsult = runSelectiveCrossCoreConsultation(
    classifyFourCoreRouting('¿Cómo estructuro un módulo limpio en TypeScript?'),
    '¿Cómo estructuro un módulo limpio en TypeScript?'
  );
  assert.equal(singleProgConsult.triggered, false);
  assert.equal(singleProgConsult.hopsUsed, 0);
  assert.deepEqual(singleProgConsult.consultedCores, []);

  const singleCasualConsult = runSelectiveCrossCoreConsultation(
    classifyFourCoreRouting('Hola, ¿todo bien?'),
    'Hola, ¿todo bien?'
  );
  assert.equal(singleCasualConsult.triggered, false);
  assert.equal(singleCasualConsult.hopsUsed, 0);
  assert.deepEqual(singleCasualConsult.consultedCores, []);

  // 38b. Cruce real de dominios limitado estrictamente a 1 salto sin cadenas redundantes
  const multiDomainConsult = runSelectiveCrossCoreConsultation(
    classifyFourCoreRouting('Error 500 en endpoint Express'),
    'Error 500 en endpoint Express'
  );
  assert.equal(multiDomainConsult.triggered, true);
  assert.equal(multiDomainConsult.hopsUsed, 1);
  assert.equal(multiDomainConsult.maxHops, 1);
  assert.equal(multiDomainConsult.noRedundantChains, true);
  assert.equal(multiDomainConsult.consultedCores.includes('soluciones-errores'), true);

  // 38c. Frustración del usuario en Núcleo 4 consulta solo a charla-natural por tono humano sin despertar búsqueda ni One Piece
  let section38ConsultCalls = 0;
  const section38ZeroRunner = async () => {
    section38ConsultCalls += 1;
    throw new Error('No debe despertar búsqueda externa en consulta cruzada de tono');
  };
  const frustratedPcReply = await runTitanGeneralChat({
    message: 'Qué rabia, mi PC no conecta al Wi-Fi',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(section38ConsultCalls, 0);
  assert.equal(frustratedPcReply.activeCore, 'soluciones-errores');
  assert.equal(frustratedPcReply.crossConsultation?.triggered, true);
  assert.equal(frustratedPcReply.crossConsultation?.hopsUsed, 1);
  assert.equal(frustratedPcReply.crossConsultation?.consultedCores.includes('charla-natural'), true);
  assert.ok(Boolean(frustratedPcReply.crossConsultation?.toneHumanizationNote));
  assert.equal(frustratedPcReply.fourCores?.onePieceIsolated, true);
  assert.equal(frustratedPcReply.healthyInspection?.passed, true);
  assert.ok(/wi-fi|adaptador|router|dns/i.test(frustratedPcReply.reply));

  // 38d. Inspección saludable (<5 ms): limpia plantillas, bloquea lore aislado y frena falso retroceso
  const sanitizedTemplates = inspectHealthyResponse(
    'Lo tengo presente: el calendario va en orden. ¿Qué quieres resolver hoy?',
    {
      query: 'Cómo organizo mi semana',
      onePieceAllowed: false,
      activeCores: ['charla-natural'],
    }
  );
  assert.equal(sanitizedTemplates.passed, true);
  assert.equal(sanitizedTemplates.action, 'sanitized');
  assert.equal(sanitizedTemplates.issues.includes('template-stripped'), true);
  assert.equal(/lo tengo presente:|qu[eé] quieres resolver/i.test(sanitizedTemplates.reply), false);
  assert.ok(sanitizedTemplates.latencyMs < 5);

  const sanitizedVamos = inspectHealthyResponse(
    'Vamos al grano. Puedes reiniciar el adaptador de red primero.',
    {
      query: 'Mi PC no conecta al Wi-Fi',
      onePieceAllowed: false,
      activeCores: ['soluciones-errores'],
    }
  );
  assert.equal(sanitizedVamos.passed, true);
  assert.equal(/vamos al grano/i.test(sanitizedVamos.reply), false);

  const blockedLoreLeak = inspectHealthyResponse(
    'Para solucionar esto pregúntale a Robina cerca de Puerto Coral sobre el Siglo Vacío.',
    {
      query: '¿Cómo estructuro un módulo en TypeScript?',
      onePieceAllowed: false,
      activeCores: ['programacion'],
    }
  );
  assert.equal(blockedLoreLeak.passed, false);
  assert.equal(blockedLoreLeak.action, 'fallback-required');
  assert.equal(blockedLoreLeak.issues.includes('lore-isolation'), true);

  const blockedFalseBackpedal = inspectHealthyResponse(
    'No puedo confirmar esa cifra sin respaldo ni tengo confirmación verificada sobre Abelardo de la Espriella.',
    {
      query: '¿Quién es el presidente de Colombia?',
      onePieceAllowed: false,
      isFactualOrCurrentQuery: true,
      isUserConfirmedOrGrounded: true,
      userConfirmedFacts: ['Abelardo de la Espriella es presidente de Colombia'],
      activeEntity: 'Abelardo de la Espriella',
    }
  );
  assert.equal(blockedFalseBackpedal.passed, false);
  assert.equal(blockedFalseBackpedal.action, 'fallback-required');
  assert.equal(blockedFalseBackpedal.issues.includes('false-backpedal'), true);

  const allowedGrounded = inspectHealthyResponse(
    'Abelardo de la Espriella es presidente de Colombia y su agenda gira en torno a seguridad y economía.',
    {
      query: '¿Quién es el presidente de Colombia?',
      onePieceAllowed: false,
      isFactualOrCurrentQuery: true,
      isUserConfirmedOrGrounded: true,
      userConfirmedFacts: ['Abelardo de la Espriella es presidente de Colombia'],
      activeEntity: 'Abelardo de la Espriella',
    }
  );
  assert.equal(allowedGrounded.passed, true);
  assert.equal(allowedGrounded.threadPreserved, true);
  assert.ok(allowedGrounded.latencyMs < 5);

  // 38e. Cota de memoria RAM en createInMemoryStore (<= MAX_STORE_SESSIONS) y latencia rápida (<50ms) en los 4 núcleos
  const boundedStore = createInMemoryStore(4);
  for (let i = 0; i < MAX_STORE_SESSIONS + 10; i += 1) {
    boundedStore.appendTurns(`sess-limit-${i}`, [{ speaker: 'user', text: `Turno ${i}` }], 4);
  }
  assert.ok(boundedStore.listSessions().length <= MAX_STORE_SESSIONS);

  const fastPromptsByCore = [
    'Hola, ¿qué tal va todo?',
    '¿Cómo evito fugas de memoria en TypeScript?',
    'Borré una carpeta importante por accidente en mi equipo',
    '¿Qué hace Robina en One Pice?',
  ];
  for (const prompt of fastPromptsByCore) {
    const res = await runTitanGeneralChat({
      message: prompt,
      personalityId: 'estratega-analitico',
      consultRunner: section38ZeroRunner,
    });
    assert.equal(section38ConsultCalls, 0);
    assert.ok(res.latencyMs < 50, `Latencia alta (${res.latencyMs}ms) para "${prompt}"`);
    assert.equal(res.healthyInspection?.passed, true);
  }

  console.log('38) Consulta cruzada selectiva, inspección final saludable y optimización de memoria/latencia OK\n');

  // 39. Auditoría anti-fricciones: cero secuestros de regex, cero falsos confirmados y aislamiento coherente entre capas
  // 39a. Cadenas técnicas/rangos y preguntas de fecha histórica no son secuestradas como aritmética ni fecha de hoy
  const httpPromptReply = await runTitanGeneralChat({
    message: 'Tengo dudas sobre cómo se maneja HTTP/1.1 frente a sesiones de 10-15 minutos',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(/fácil!\s*da|1\.1|\b-5\b/i.test(httpPromptReply.reply), false, httpPromptReply.reply);

  const histDateRoute = routeTitanChatExperts('¿En qué fecha ocurrió la Revolución Francesa?');
  assert.equal(histDateRoute.category, 'consulta-datos');
  assert.equal(histDateRoute.skipDeliberation, false);

  // 39b. Pregunta de opinión sobre temas cotidianos ("trabajo", "café") no cae en plantilla de anécdota personal
  const remoteWorkOpinion = await runTitanGeneralChat({
    message: '¿Qué opinas del trabajo remoto?',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(/qué buen plan ese que cuentas/i.test(remoteWorkOpinion.reply), false, remoteWorkOpinion.reply);
  assert.ok(/matices|verdad|cara|depende|opinas|chirría|inclinas/i.test(remoteWorkOpinion.reply));

  // 39c. Opinión/estado subjetivo no se marca como hecho factual confirmado ni dispara plantilla "queda más claro"
  const subjectiveExtraction = extractUserConfirmedStatements('La gente últimamente está muy tensa con todo');
  assert.equal(subjectiveExtraction.isAssertionOrConfirmation, false);
  const subjectiveReply = await runTitanGeneralChat({
    message: 'La gente últimamente está muy tensa con todo',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(/queda más claro lo de ese punto/i.test(subjectiveReply.reply), false, subjectiveReply.reply);

  // 39d. Noticias/debates políticos sobre reforma de salud o crisis económica no disparan alerta médica/legal
  const healthReformFallback = buildGeneralChatFallbackReply(
    '¿Qué dijo Petro sobre la reforma de salud?',
    'AUDIT_CHECK',
    { personalityId: 'estratega-analitico' }
  );
  assert.equal(/urgencia médica|líneas de atención/i.test(healthReformFallback), false, healthReformFallback);

  const notJokeReply = await runTitanGeneralChat({
    message: 'Hablo en serio, esto no es chiste',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(/colmo de un programador|byte entra a un bar/i.test(notJokeReply.reply), false, notJokeReply.reply);

  // 39e. Error humano con hasGameContext=true no despierta Núcleo 1 ni classifyDialogueExperts despierta bots de lore en código
  const humanErrWithGameCtx = classifyFourCoreRouting('Borré una carpeta por accidente', {
    hasGameContext: true,
  });
  assert.equal(humanErrWithGameCtx.primaryCore, 'soluciones-errores');
  assert.equal(humanErrWithGameCtx.onePieceIsolated, true);

  const progDialogueExperts = classifyDialogueExperts('Explica cómo evitar memory leaks en TypeScript', {
    candidateBotIds: ['vega', 'robina', 'nerea', 'morgana'],
  });
  assert.equal(progDialogueExperts.activeCore, 'programacion');
  assert.equal(progDialogueExperts.fourCores?.onePieceIsolated, true);
  assert.equal(progDialogueExperts.category, 'charla-casual');

  // 39f. Inspección saludable unificada respeta consistentModelGrounded=true y limpia ecos robóticos nuevos
  const consistentModelInspect = inspectHealthyResponse(
    'La capital de Colombia es Bogotá, centro político y administrativo del país.',
    {
      query: '¿Cuál es la capital de Colombia?',
      onePieceAllowed: false,
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      consistentModelGrounded: true,
    }
  );
  assert.equal(consistentModelInspect.passed, true);
  assert.equal(consistentModelInspect.action, 'ok');

  const strippedVayamos = inspectHealthyResponse(
    'Respecto a lo que mencionaste sobre el router: prueba reiniciar el adaptador.',
    {
      query: 'Mi Wi-Fi falla',
      onePieceAllowed: false,
      activeCores: ['soluciones-errores'],
    }
  );
  assert.equal(strippedVayamos.passed, true);
  assert.equal(/respecto a lo que mencionaste/i.test(strippedVayamos.reply), false);

  console.log('39) Auditoría anti-fricciones, precedencia de intenciones e inspección unificada OK\n');

  // 40. Solución estructural de conversación (video_1): saludos estirados, café con leche, preguntas descriptivas y seguimiento coloquial
  // 40a. Saludos estirados ("Holaa", "Buenass", "Heyyyy") -> charla-casual, cero plantillas de debate ni búsqueda
  for (const stretched of ['Holaa', 'Buenass', 'Heyyyy']) {
    const intentRes = classifyChatMessageIntent(stretched);
    assert.equal(intentRes.intentClass, 'greeting', `Debe clasificar saludo estirado: ${stretched}`);
    const route = routeTitanChatExperts(stretched);
    assert.equal(route.category, 'charla-casual');
    assert.equal(route.skipDeliberation, true);
    const chatRes = await runTitanGeneralChat({
      message: stretched,
      personalityId: 'parcero-directo',
      consultRunner: section38ZeroRunner,
    });
    assert.equal(section38ConsultCalls, 0);
    assert.equal(
      /casi nada es tan obvio|incentivos y matices|qué quieres resolver/i.test(chatRes.reply),
      false,
      chatRes.reply
    );
  }

  // 40b. Comentarios cotidianos de comida/bebida ("café con leche") -> charla-casual natural sin "salir de la rutina" ni clichés de debate
  for (const coffeeMsg of ['café con leche', 'me estoy tomando un café con leche']) {
    const intentRes = classifyChatMessageIntent(coffeeMsg);
    assert.equal(intentRes.intentClass, 'casual-comment');
    const route = routeTitanChatExperts(coffeeMsg);
    assert.equal(route.category, 'charla-casual');
    assert.equal(route.skipDeliberation, true);
    const chatRes = await runTitanGeneralChat({
      message: coffeeMsg,
      personalityId: 'parcero-directo',
      consultRunner: section38ZeroRunner,
    });
    assert.equal(
      /salir de la rutina|casi nada es tan obvio|incentivos y matices|cuestionario/i.test(chatRes.reply),
      false,
      chatRes.reply
    );
  }

  // 40c. Pregunta descriptiva del mundo ("¿Cómo son los perros?") -> consulta-datos, sin plantillas de opinión/debate
  assert.equal(isDescriptiveWorldQuestion('¿Cómo son los perros?'), true);
  assert.equal(classifyChatMessageIntent('¿Cómo son los perros?').intentClass, 'descriptive-definition');
  assert.equal(isRealWorldFactualQuestion('¿Cómo son los perros?'), true);
  const dogsRoute = routeTitanChatExperts('¿Cómo son los perros?');
  assert.equal(dogsRoute.category, 'consulta-datos');
  assert.equal(dogsRoute.skipDeliberation, false);

  const dogsOfflineFallback = composePersonalizedChatReply({
    message: '¿Cómo son los perros?',
    personality: resolveTitanPersonality('parcero-directo'),
  });
  assert.equal(
    /casi nada es tan obvio|incentivos y matices/i.test(dogsOfflineFallback),
    false,
    dogsOfflineFallback
  );

  const dogsChatWithSearch = await runTitanGeneralChat({
    message: '¿Cómo son los perros?',
    personalityId: 'parcero-directo',
    consultRunner: (q) =>
      runConsolidatedConsultation(q, {
        searchProvider: async (searchQuery) => ({
          query: searchQuery,
          normalizedKey: searchQuery.toLowerCase(),
          summary: 'El perro doméstico es un mamífero carnívoro sociable, leal y con gran sentido del olfato.',
          sources: [
            {
              title: 'Wikipedia ES: Perro',
              uri: 'https://es.wikipedia.org/wiki/Perro',
              snippet: 'El perro doméstico es un mamífero carnívoro sociable con olfato muy desarrollado.',
            },
            {
              title: 'Wikidata: Canis lupus familiaris',
              uri: 'https://www.wikidata.org/wiki/Q144',
              snippet: 'Mamífero doméstico sociable, de olfato y oído agudos y gran diversidad de razas.',
            },
          ],
          evidence: [
            {
              id: 'ev-dog-1',
              statement: 'El perro doméstico es un mamífero carnívoro sociable con olfato muy desarrollado.',
              sourceTitle: 'Wikipedia ES: Perro',
              sourceUri: 'https://es.wikipedia.org/wiki/Perro',
              temporalTag: 'historico',
              verified: true,
            },
            {
              id: 'ev-dog-2',
              statement: 'Los perros destacan por su oído agudo, capacidad de aprendizaje y diversidad de razas.',
              sourceTitle: 'Wikidata: Canis lupus familiaris',
              sourceUri: 'https://www.wikidata.org/wiki/Q144',
              temporalTag: 'historico',
              verified: true,
            },
          ],
          cacheHit: false,
          staleFallback: false,
          offlineFallback: false,
          provider: 'live-web',
          sourceOrigin: 'live-web',
          providersUsed: ['wikipedia-es', 'wikidata'],
          serverTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60000).toISOString(),
          ttlMs: 60000,
          latencyMs: 5,
        }),
      }),
  });
  assert.ok(/perro|olfato|sociable|o[ií]do/i.test(dogsChatWithSearch.reply), dogsChatWithSearch.reply);
  assert.equal(/casi nada es tan obvio|incentivos y matices/i.test(dogsChatWithSearch.reply), false);

  // 40d. Seguimiento coloquial ("Y ahora qué hace el man?"), sanitización de entidad ("Quién"/"el man") y filtro anti-cruce/obsolescencia
  assert.equal(extractEntityFromTopic('¿Quién es Gustavo Petro?'), 'Gustavo Petro');
  assert.equal(sanitizeExtractedEntity('Quién'), undefined);
  assert.equal(sanitizeExtractedEntity('Quien'), undefined);
  assert.equal(sanitizeExtractedEntity('el man'), undefined);

  const petroFollowUp = resolveFollowUpSearchQuery('Y ahora qué hace el man?', [
    { role: 'user', text: '¿Quién es Gustavo Petro?' },
    { role: 'assistant', text: 'Gustavo Petro fue presidente de Colombia entre 2022 y 2026.' },
  ]);
  assert.equal(petroFollowUp.activeEntity, 'Gustavo Petro');
  assert.equal(petroFollowUp.isRefinement, true);
  assert.equal(petroFollowUp.isSearchIntent, true);
  assert.equal(petroFollowUp.resolvedFromHistory, true);
  assert.ok(/gustavo petro/i.test(petroFollowUp.resolvedQuery), petroFollowUp.resolvedQuery);

  const petroFollowUpRoute = routeTitanChatExperts('Y ahora qué hace el man?', {
    history: [
      { role: 'user', text: '¿Quién es Gustavo Petro?' },
      { role: 'assistant', text: 'Gustavo Petro fue presidente de Colombia entre 2022 y 2026.' },
    ],
  });
  assert.equal(petroFollowUpRoute.category, 'consulta-datos');
  assert.equal(petroFollowUpRoute.skipDeliberation, false);

  const followUpReplyNoEcho = composePersonalizedChatReply({
    message: 'Y ahora qué hace el man?',
    personality: resolveTitanPersonality('parcero-directo'),
    history: [{ role: 'user', text: '¿Quién es Gustavo Petro?' }],
    precomputedFollowUp: petroFollowUp,
  });
  assert.equal(/sobre\s+qui[eé]n/i.test(followUpReplyNoEcho), false, followUpReplyNoEcho);

  // Bloqueo de cruce de terceros ("Jorge Mora") y descarte de cargos pasados obsoletos ("fue senador entre 2018 y 2022")
  assert.equal(
    isOffTopicSearchSnippet(
      'Y ahora qué hace Gustavo Petro?',
      'Jorge Mora es un político y abogado colombiano nacido en 1965.'
    ),
    true
  );

  const petroConsultFiltered = await runConsolidatedConsultation('Y ahora qué hace Gustavo Petro?', {
    searchProvider: async (q) => ({
      query: q,
      normalizedKey: q.toLowerCase(),
      summary: 'Resumen de contraste sobre Gustavo Petro.',
      sources: [
        { title: 'Biografía de Jorge Mora', uri: 'https://example.org/jorge-mora' },
        { title: 'Archivo Senado 2018', uri: 'https://example.org/senado-2018' },
        { title: 'Prensa actual 2026', uri: 'https://example.org/petro-2026' },
      ],
      evidence: [
        {
          id: 'ev-mora',
          statement: 'Jorge Mora es un político colombiano que lideró proyectos regionales en 2026.',
          sourceTitle: 'Biografía de Jorge Mora',
          sourceUri: 'https://example.org/jorge-mora',
          temporalTag: 'vigente',
          verified: true,
        },
        {
          id: 'ev-old-senate',
          statement: 'Gustavo Petro fue senador de la República entre 2018 y 2022 y candidato presidencial en 2018.',
          sourceTitle: 'Archivo Senado 2018',
          sourceUri: 'https://example.org/senado-2018',
          temporalTag: 'vigente',
          verified: true,
        },
        {
          id: 'ev-current-2026',
          statement: 'Tras concluir su mandato presidencial en agosto de 2026, Gustavo Petro participa en foros políticos y debates públicos.',
          sourceTitle: 'Prensa actual 2026',
          sourceUri: 'https://example.org/petro-2026',
          temporalTag: 'vigente',
          verified: true,
        },
      ],
      cacheHit: false,
      staleFallback: false,
      offlineFallback: false,
      provider: 'live-web',
      sourceOrigin: 'live-web',
      providersUsed: ['google-news-rss', 'wikipedia-es'],
      serverTimestamp: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60000).toISOString(),
      ttlMs: 60000,
      latencyMs: 5,
    }),
  });
  const combinedAccepted = petroConsultFiltered.verdict.accepted.map((a) => a.statement).join(' | ');
  assert.equal(/jorge mora/i.test(combinedAccepted), false, combinedAccepted);
  assert.equal(/fue senador.*entre 2018 y 2022/i.test(combinedAccepted), false, combinedAccepted);
  assert.ok(/foros pol[ií]ticos|agosto de 2026/i.test(combinedAccepted), combinedAccepted);

  const petroPlainFollowUp = resolveFollowUpSearchQuery('¿Y ahora qué hace?', [
    { role: 'user', text: '¿Quién es Gustavo Petro?' },
    { role: 'assistant', text: 'Gustavo Petro es un político y economista colombiano.' },
  ]);
  assert.equal(petroPlainFollowUp.activeEntity, 'Gustavo Petro');
  assert.equal(petroPlainFollowUp.resolvedFromHistory, true);
  assert.ok(/gustavo petro/i.test(petroPlainFollowUp.resolvedQuery), petroPlainFollowUp.resolvedQuery);

  const jokeOpenReply = await runTitanGeneralChat({
    message: 'Cuéntame un chiste',
    personalityId: 'parcero-directo',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(
    /colmo de un programador|byte entra a un bar|vaso medio lleno|bit a otro bit/i.test(jokeOpenReply.reply),
    false,
    jokeOpenReply.reply
  );

  console.log('40) Solución estructural de charla (cero plantillas, saludos estirados, descriptivas, seguimiento natural y anti-cruce) OK\n');

  // 41. Puente Cloudflare gratuito (Workers + Workers AI), Moderador de Neuronas, Almacenamiento APK/.exe y Entrenamiento local con cuota
  // 41a. Validación SSRF de URL de Worker y Worker directo `env.AI`
  assert.equal(validateCloudflareWorkerUrl('https://titan-worker.demo.workers.dev').valid, true);
  assert.equal(validateCloudflareWorkerUrl('http://127.0.0.1:8787').valid, true);
  assert.equal(validateCloudflareWorkerUrl('http://169.254.169.254/latest').valid, false);
  assert.equal(validateCloudflareWorkerUrl('http://192.168.1.25/chat').valid, false);
  assert.equal(validateCloudflareWorkerUrl('https://user:pass@titan.workers.dev').valid, false);

  const mockAiCalls: Array<{ model: string; promptCount: number; maxTokens?: number }> = [];
  const mockWorkerEnv = {
    TITAN_WORKER_TOKEN: 'secret-demo-token',
    CLOUDFLARE_AI_MODEL: '@cf/meta/llama-3.1-8b-instruct-fast',
    AI: {
      run: async (
        model: string,
        input: { messages?: Array<{ role: string; content: string }>; max_tokens?: number }
      ) => {
        mockAiCalls.push({
          model,
          promptCount: input.messages?.length ?? 0,
          maxTokens: input.max_tokens,
        });
        return {
          response: 'Para empezar un proyecto modular pequeño conviene separar datos y vista desde el primer día.',
          usage: { prompt_tokens: 180, completion_tokens: 40 },
        };
      },
    },
  };

  const healthWorkerRes = await titanCloudflareWorker.fetch(
    new Request('https://titan.workers.dev/health'),
    mockWorkerEnv
  );
  assert.equal(healthWorkerRes.status, 200);
  const unauthWorkerRes = await titanCloudflareWorker.fetch(
    new Request('https://titan.workers.dev/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hola' }),
    }),
    mockWorkerEnv
  );
  assert.equal(unauthWorkerRes.status, 401);

  const authWorkerRes = await titanCloudflareWorker.fetch(
    new Request('https://titan.workers.dev/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer secret-demo-token',
      },
      body: JSON.stringify({ message: '¿Cómo organizo un módulo limpio?' }),
    }),
    mockWorkerEnv
  );
  assert.equal(authWorkerRes.status, 200);
  const authWorkerJson = (await authWorkerRes.json()) as { ok: boolean; reply: string; neuronsEstimated: number };
  assert.equal(authWorkerJson.ok, true);
  assert.ok(authWorkerJson.neuronsEstimated >= 1);

  // 41b. Integración de Worker binding + HTTP + Moderador de Neuronas (`suave` | `moderado` | `ahorro` + tope diario)
  const cfTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-cf-storage-'));
  try {
    const extStorage = createTitanExternalStorageController({
      baseCwd: cfTmpDir,
      configFilePath: path.join(cfTmpDir, 'pointer.json'),
    });

    // Bloqueo de rutas críticas del sistema y nulidad
    assert.equal(validateAndResolveStoragePath('/etc/titan', cfTmpDir).valid, false);
    assert.equal(validateAndResolveStoragePath('C:\\Windows\\System32', cfTmpDir).valid, false);
    assert.equal(validateAndResolveStoragePath('/tmp/ok\0bad', cfTmpDir).valid, false);

    const externalTargetDir = path.join(cfTmpDir, 'external-sd-drive');
    fs.mkdirSync(externalTargetDir, { recursive: true });
    const cfgUpdate = extStorage.updateConfig({
      runtimeMode: 'apk',
      neuronMode: 'moderado',
      customStoragePath: externalTargetDir,
      trainingQuotaMb: 1,
    });
    assert.equal(cfgUpdate.ok, true);
    assert.equal(cfgUpdate.config.runtimeMode, 'apk');
    assert.equal(cfgUpdate.config.resolvedStorageDir, externalTargetDir);

    const storageInspection = extStorage.inspectStorage();
    assert.equal(storageInspection.writable, true);
    assert.ok((storageInspection.freeDeviceBytes ?? 0) > 0);

    const moderator = createTitanNeuronModerator({
      defaultMode: 'moderado',
      dailyLimit: 100,
      loadState: () => extStorage.loadNeuronState(),
      saveState: (st) => extStorage.saveNeuronState(st),
    });

    const bindingAdapter = createCloudflareBindingAdapter(mockWorkerEnv.AI);

    // En modo `moderado`, un saludo simple se resuelve en local con 0 neuronas remotas
    const callsBeforeGreeting = mockAiCalls.length;
    const moderatedGreeting = await runTitanGeneralChat({
      message: 'Holaa',
      sessionId: 'cf-sesion-1',
      personalityId: 'parcero-directo',
      cloudflareAdapter: bindingAdapter,
      neuronModerator: moderator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(mockAiCalls.length, callsBeforeGreeting);
    assert.equal(moderatedGreeting.fallbackUsed, true);
    assert.equal(moderatedGreeting.neuronModeration?.allowCloudflare, false);
    assert.equal(moderatedGreeting.neuronModeration?.usage.lastTurnNeurons, 0);

    // Una consulta técnica o abierta sí usa Cloudflare respetando límite de tokens e historial
    const openQuestionCf = await runTitanGeneralChat({
      message: '¿Cómo conviene estructurar módulos en TypeScript para mantener bajo acoplamiento?',
      history: [
        { role: 'user', text: 'Estoy diseñando una app modular' },
        { role: 'assistant', text: 'Cuéntame qué piezas tiene' },
        { role: 'user', text: 'Tiene servidor y vista' },
        { role: 'assistant', text: 'Bien, conviene separarlos' },
        { role: 'user', text: '¿Qué más recomiendas?' },
        { role: 'assistant', text: 'Contratos claros en tipos' },
      ],
      sessionId: 'cf-sesion-1',
      personalityId: 'tecnico-constructor',
      cloudflareAdapter: bindingAdapter,
      neuronModerator: moderator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(openQuestionCf.fallbackUsed, false);
    assert.equal(openQuestionCf.model, '@cf/meta/llama-3.1-8b-instruct-fast');
    assert.ok((openQuestionCf.neuronModeration?.usage.sessionNeurons ?? 0) >= 1);
    assert.ok((openQuestionCf.neuronModeration?.usage.todayNeurons ?? 0) >= 1);
    assert.equal(mockAiCalls[mockAiCalls.length - 1].maxTokens, 220);

    // Modo `suave` permite más tokens e historial (320) y más uso conversacional
    moderator.setMode('suave');
    const suaveCf = await runTitanGeneralChat({
      message: 'Dame un enfoque práctico sobre cómo repartir responsabilidades',
      sessionId: 'cf-sesion-1',
      cloudflareAdapter: bindingAdapter,
      neuronModerator: moderator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(suaveCf.fallbackUsed, false);
    assert.equal(mockAiCalls[mockAiCalls.length - 1].maxTokens, 320);

    // Si falla el Worker HTTP, cae limpio al respaldo local natural de TITÁN
    const failingHttpAdapter = createCloudflareHttpAdapter({
      workerUrl: 'https://titan-worker.demo.workers.dev',
      fetchImpl: async () => new Response('Servicio temporalmente caído', { status: 503 }),
    });
    const offlineCfRes = await runTitanGeneralChat({
      message: '¿Qué opinas del trabajo remoto hoy en día?',
      sessionId: 'cf-sesion-1',
      personalityId: 'parcero-directo',
      cloudflareAdapter: failingHttpAdapter,
      neuronModerator: moderator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(offlineCfRes.fallbackUsed, true);
    assert.equal(offlineCfRes.model, 'titan-respaldo-natural');
    assert.ok(offlineCfRes.reply.length > 15);

    // Cuando se alcanza el tope diario gratuito, bloquea Cloudflare y usa respaldo local
    moderator.recordTurnUsage({
      sessionId: 'cf-sesion-1',
      usedCloudflare: true,
      provider: '@cf/meta/llama-3.1-8b-instruct-fast',
      inputTokens: 4000,
      outputTokens: 3000,
      explicitNeurons: 100,
    });
    const callsAtCap = mockAiCalls.length;
    const cappedRes = await runTitanGeneralChat({
      message: 'Explícame cómo ordenar carpetas de un proyecto pequeño',
      sessionId: 'cf-sesion-1',
      cloudflareAdapter: bindingAdapter,
      neuronModerator: moderator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(mockAiCalls.length, callsAtCap);
    assert.equal(cappedRes.fallbackUsed, true);
    assert.equal(cappedRes.neuronModeration?.dailyCapReached, true);

    // 41c. Persistencia aislada (ignora One Pice) + Entrenamiento local incremental con cuota estricta
    extStorage.appendTitanChatSessionTurn('titan-sesion-libre', [
      { role: 'user', text: 'Arquitectura hexagonal y separación de adaptadores HTTP en servidores ligeros' },
      { role: 'assistant', text: 'La separación de puertos y adaptadores facilita probar sin red externa.' },
    ]);
    extStorage.appendTitanChatSessionTurn('one-pice:tripulacion', [
      { role: 'user', text: 'Robina y los poneglifos de Puerto Coral' },
      { role: 'assistant', text: 'Vega mantiene el rumbo' },
    ]);
    assert.equal(
      extStorage.listTitanSavedSessions().some((s) => s.sessionId.includes('one-pice')),
      false,
      'Las sesiones de One Pice nunca deben mezclarse en el almacenamiento de TITÁN'
    );

    const normalTrainer = createTitanLocalTrainer({
      storageController: extStorage,
      baseCwd: cfTmpDir,
    });
    normalTrainer.startTraining(1);
    const completedTraining = await normalTrainer.waitForCurrentRun();
    assert.equal(completedTraining.status, 'completed');
    assert.equal(completedTraining.progressPercent, 100);
    assert.ok(completedTraining.indexedEntriesCount >= 1);
    assert.ok(completedTraining.usedTrainingBytes <= completedTraining.effectiveCapBytes);

    const trainedHints = normalTrainer.queryLocalTrainedHints('adaptadores arquitectura hexagonal');
    assert.ok(trainedHints.length >= 1);

    // Entrenamiento con muestras grandes bajo cuota de 1 MB -> se detiene en el límite sin exceder cuota
    const quotaTrainer = createTitanLocalTrainer({
      storageController: extStorage,
      baseCwd: cfTmpDir,
      extraSamplesProvider: () =>
        Array.from({ length: 3400 }, (_, idx) => ({
          id: `bulk-sample-${idx}`,
          sourceKind: 'cache' as const,
          topic: `tema-extenso-${idx}`,
          text: `Contenido técnico de ejemplo número ${idx} `.repeat(12),
        })),
    });
    quotaTrainer.startTraining(1);
    const quotaReached = await quotaTrainer.waitForCurrentRun();
    assert.equal(quotaReached.status, 'quota-reached');
    assert.ok(
      quotaReached.usedTrainingBytes <= quotaReached.quotaBytes,
      `No debe exceder la cuota (${quotaReached.usedTrainingBytes} <= ${quotaReached.quotaBytes})`
    );
    assert.ok(quotaReached.usedTrainingBytes <= quotaReached.effectiveCapBytes);
  } finally {
    fs.rmSync(cfTmpDir, { recursive: true, force: true });
  }

  console.log('41) Puente Cloudflare gratuito, Moderador de Neuronas, Almacenamiento APK/.exe y Entrenamiento con cuota OK\n');

  // 42. Skill interna free-llm-models: carga bajo demanda, cero costo, honestidad de conexión y moderación de neuronas
  // 42a. `parseFreeLlmModelsDataset` filtra modelos pagos y soporta estructura externa `{ providers: { ... } }`
  const parsedCustom = parseFreeLlmModelsDataset({
    providers: {
      demo: {
        name: 'Demo Free',
        models: [
          {
            id: 'demo/free-chat',
            name: 'Demo Free Chat',
            context_window: '64K',
            capabilities: ['chat', 'code'],
            cost: { input: 0, output: 0 },
          },
          {
            id: 'demo/paid-model',
            name: 'Paid Should Drop',
            cost: { input: 0.5, output: 1.5 },
          },
        ],
      },
    },
  });
  assert.equal(parsedCustom.meta.zeroCostOnly, true);
  assert.equal(parsedCustom.models.some((m) => m.id === 'demo/free-chat'), true);
  assert.equal(parsedCustom.models.some((m) => m.id === 'demo/paid-model'), false);

  // 42b. Métodos equivalentes a `free-llm-models` (`meta`, `providers`, `byProvider`, `get`, `search`) bajo demanda
  const catalogMeta = await getFreeLlmCatalogMeta();
  assert.equal(catalogMeta.zeroCostOnly, true);
  assert.ok(catalogMeta.totalModels >= 15);
  assert.ok(catalogMeta.totalProviders >= 7);

  const providersOffline = await listFreeLlmProviders({ cloudflareConfigured: false });
  assert.equal(providersOffline.find((p) => p.id === 'titan-local')?.connectionState, 'active-now');
  assert.equal(providersOffline.find((p) => p.id === 'cloudflare')?.connectionState, 'requires-free-config');
  assert.equal(providersOffline.find((p) => p.id === 'groq')?.connectionState, 'catalog-only');

  const providersOnline = await listFreeLlmProviders({ cloudflareConfigured: true });
  assert.equal(providersOnline.find((p) => p.id === 'cloudflare')?.connectionState, 'active-now');

  const cfModels = await listFreeLlmModelsByProvider('cloudflare', {
    cloudflareConfigured: true,
    activeCloudflareModel: '@cf/meta/llama-3.1-8b-instruct-fast',
  });
  assert.ok(cfModels.some((m) => m.id === '@cf/meta/llama-3.1-8b-instruct-fast' && m.isDefaultActive));
  assert.ok(cfModels.some((m) => m.id === '@cf/qwen/qwen2.5-7b-instruct-awq'));

  const fetchedModel = await getFreeLlmModelById('llama-3.1-8b-instant', {
    cloudflareConfigured: false,
  });
  assert.ok(fetchedModel);
  assert.equal(fetchedModel.connectionState, 'catalog-only');

  const codeSearch = await searchFreeLlmModels('code', { cloudflareConfigured: true }, 10);
  assert.ok(codeSearch.length >= 3);
  assert.ok(codeSearch.every((m) => m.cost.input === 0 && m.cost.output === 0));

  const activeOnlyList = await filterFreeLlmModels({ activeOnly: true }, { cloudflareConfigured: false });
  assert.equal(activeOnlyList.length, 1);
  assert.equal(activeOnlyList[0].id, 'titan-respaldo-natural');

  // 42c. Prioridad 1 (gratuidad, ligereza, velocidad, carga y consumo) -> Prioridad 2 (por tipo de tarea sobre lo filtrado)
  const recAhorro = await recommendFreeModelsForTitan({
    neuronMode: 'ahorro',
    remainingDailyNeurons: 140,
    cloudflareConfigured: true,
    activeCore: 'charla-natural',
  });
  assert.deepEqual(recAhorro.priorityOrder, [
    '1-gratuidad-ligereza-velocidad-carga-consumo',
    '2-agrupado-por-tipo-de-tarea',
  ]);
  assert.equal(recAhorro.bestActiveModel.id, 'titan-respaldo-natural');
  assert.equal(recAhorro.recommendedCloudflareModel?.neuronCostBand, 'ultra-low');
  assert.ok(recAhorro.priority1Summary.excludedHeavyCount >= 2);
  assert.equal(
    recAhorro.priority1FilteredModels.some((m) => m.id === '@cf/openai/gpt-oss-120b'),
    false,
    'Prioridad 1 en ahorro debe descartar modelos de carga pesada'
  );
  assert.equal(recAhorro.priority1FilteredModels[0].lightweightRank, 1);
  assert.ok(recAhorro.priority1FilteredModels[0].setupRequirement.length > 10);

  // Prioridad 2 solo contiene modelos que pasaron Prioridad 1, agrupados por tipo de tarea
  const priority1Ids = new Set(recAhorro.priority1FilteredModels.map((m) => m.id));
  assert.ok(recAhorro.priority2TaskGroups.length >= 2);
  for (const taskGroup of recAhorro.priority2TaskGroups) {
    assert.ok(taskGroup.models.every((m) => priority1Ids.has(m.id)));
    assert.ok(taskGroup.models.length >= 1 && taskGroup.models.length <= 3);
  }

  const recCode = await recommendFreeModelsForTitan({
    neuronMode: 'moderado',
    remainingDailyNeurons: 8000,
    cloudflareConfigured: true,
    activeCore: 'programacion',
    query: 'refactor codigo typescript',
  });
  assert.equal(recCode.recommendedCloudflareModel?.id, '@cf/qwen/qwen2.5-7b-instruct-awq');
  const codeTaskGroup = recCode.priority2TaskGroups.find((g) => g.taskId === 'programacion');
  assert.ok(codeTaskGroup && codeTaskGroup.models.length >= 1);

  // 42d. Aislamiento estricto: `createToolRegistry` de ONE PICE NO expone `free_llm_models`
  const onePiceRegistry = createToolRegistry({ includeDefaultTools: true });
  assert.equal(onePiceRegistry.hasTool('free_llm_models'), false);
  assert.equal(onePiceRegistry.hasTool('lookup_world_lore'), true);

  const titanSkillReg = createTitanSkillRegistry({
    freeLlmRuntimeProvider: () => ({
      cloudflareConfigured: false,
      neuronMode: 'ahorro',
      remainingDailyNeurons: 9500,
    }),
  });
  assert.equal(titanSkillReg.hasTool('free_llm_models'), true);
  assert.equal(titanSkillReg.hasTool('lookup_world_lore'), false);

  const prioritizedToolExec = await titanSkillReg.runTool(
    'free_llm_models',
    { action: 'prioritized' },
    { message: 'prioritized', characterId: 'titan', botName: 'TITÁN' }
  );
  assert.equal(prioritizedToolExec.ok, true);
  assert.ok(
    Array.isArray((prioritizedToolExec.data as { priority2TaskGroups?: unknown[] })?.priority2TaskGroups)
  );

  const skillExec = await titanSkillReg.runTool(
    'free_llm_models',
    { action: 'search', provider: 'groq', limit: 3 },
    { message: 'groq', characterId: 'titan', botName: 'TITÁN' }
  );
  assert.equal(skillExec.ok, true);
  assert.ok(Array.isArray((skillExec.data as { models?: unknown[] })?.models));

  // 42e. Integración natural en `runTitanGeneralChat`: orden Prioridad 1 -> Prioridad 2, sin plantillas e inspección saludable
  const catalogChatOffline = await runTitanGeneralChat({
    message: '¿Qué modelos gratuitos de LLM tienes disponibles y cuál conviene para ahorrar neuronas?',
    sessionId: 'titan-free-models-test:1',
    neuronMode: 'ahorro',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(catalogChatOffline.ok, true);
  assert.equal(catalogChatOffline.healthyInspection?.passed, true);
  assert.equal(catalogChatOffline.expertRouting?.activeModules.includes('skill:free-llm-models'), true);
  assert.equal(catalogChatOffline.expertRouting?.skipExternalSearch, true);
  assert.ok(catalogChatOffline.freeModelSkill);
  assert.equal(catalogChatOffline.freeModelSkill?.cloudflareConfigured, false);
  assert.ok((catalogChatOffline.freeModelSkill?.priority1?.excludedHeavyCount ?? 0) >= 2);
  assert.ok((catalogChatOffline.freeModelSkill?.priority2TaskGroups?.length ?? 0) >= 2);
  const idxP1 = catalogChatOffline.reply.toLowerCase().indexOf('gratuidad');
  const idxP2 = catalogChatOffline.reply.toLowerCase().indexOf('por tipo de tarea');
  assert.ok(idxP1 >= 0 && idxP2 > idxP1, catalogChatOffline.reply);
  assert.ok(/titan-respaldo-natural/i.test(catalogChatOffline.reply), catalogChatOffline.reply);
  assert.ok(/cloudflare/i.test(catalogChatOffline.reply), catalogChatOffline.reply);

  // Con Cloudflare activo y `autoSelectFreeModel: true` en modo ahorro, elige un modelo ultra-low para `env.AI.run`
  const autoCfModelsUsed: string[] = [];
  const autoCfAdapter = createCloudflareBindingAdapter({
    run: async (model: string) => {
      autoCfModelsUsed.push(model);
      return {
        response: 'En TypeScript conviene mantener interfaces pequeñas y responsabilidades separadas por archivo.',
        usage: { prompt_tokens: 110, completion_tokens: 28 },
      };
    },
  });
  const autoSelectReply = await runTitanGeneralChat({
    message: 'Explícame cómo mantener limpia una arquitectura modular en TypeScript',
    sessionId: 'titan-free-models-test:auto',
    neuronMode: 'ahorro',
    autoSelectFreeModel: true,
    cloudflareAdapter: autoCfAdapter,
    consultRunner: section38ZeroRunner,
  });
  assert.equal(autoSelectReply.fallbackUsed, false);
  assert.equal(autoCfModelsUsed.length, 1);
  assert.equal(
    autoCfModelsUsed[0] === '@cf/meta/llama-3.1-8b-instruct-fast' ||
      autoCfModelsUsed[0] === '@cf/meta/llama-3.2-3b-instruct',
    true,
    autoCfModelsUsed[0]
  );

  // En charla cotidiana la skill queda en reposo; y preguntas de ONE PICE nunca disparan catálogo LLM
  const casualDormant = await runTitanGeneralChat({
    message: 'Holaa',
    sessionId: 'titan-free-models-test:dormant',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(casualDormant.expertRouting?.activeModules.includes('skill:free-llm-models'), false);
  assert.equal(casualDormant.freeModelSkill, undefined);

  assert.ok(
    catalogChatOffline.freeModelSkill?.priority2TaskGroups?.every(
      (g) => g.models.length >= 1 && g.models.length <= 3 && g.modelsCount <= 3
    )
  );
  const onePiceQuery = routeTitanChatExperts('Hola Vega, qué dice el poneglifo sobre el Siglo Vacío?');
  assert.equal(onePiceQuery.activeCore, 'one-piece-juego');
  assert.equal(onePiceQuery.activeModules.includes('skill:free-llm-models'), false);

  console.log('42) Skill interna free-llm-models (Prioridad 1 eficiencia -> Prioridad 2 top 2-3 por tarea) OK\n');

  // 43. Adaptador LLM gratuito con tool calling (:free / Groq / Cloudflare), cero reintentos y control diario de cuota
  assert.equal(validateFreeLlmEndpointUrl('https://openrouter.ai/api/v1/chat/completions').valid, true);
  assert.equal(validateFreeLlmEndpointUrl('http://127.0.0.1:8787/v1/chat/completions').valid, true);
  assert.equal(validateFreeLlmEndpointUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateFreeLlmEndpointUrl('http://ejemplo-inseguro.org/v1').valid, false);
  assert.equal(validateFreeLlmEndpointUrl('https://10.0.0.5/v1/chat/completions').valid, false);

  const missingKeyAdapter = createFreeToolCallingAdapter({
    providerKind: 'openrouter',
    apiKey: '',
  });
  assert.equal(missingKeyAdapter.isConfigured(), false);
  const missingKeyRes = await missingKeyAdapter.generateWithTools({
    message: 'Hola',
    systemPrompt: 'Eres TITÁN',
    history: [],
    maxTokens: 140,
    temperature: 0.6,
  });
  assert.equal(missingKeyRes.ok, false);
  assert.equal(missingKeyRes.failureKind, 'missing-key');
  assert.equal(missingKeyRes.requestsUsed, 0);

  // Aislamiento de definiciones de herramientas expuestas al LLM gratuito
  const chatToolDefs = getTitanChatToolDefinitions();
  const chatToolNames = chatToolDefs.map((t) => t.function.name);
  assert.ok(chatToolNames.includes('free_llm_models'));
  assert.ok(chatToolNames.includes('titan_consumption_status'));
  assert.equal(chatToolNames.some((n) => n.includes('one_pice') || n.includes('world_lore')), false);

  // Simulación completa de tool calling OpenAI-style: tool_calls -> free_llm_models -> respuesta natural final
  const toolAdapterCalls: Array<{ body: Record<string, unknown> }> = [];
  const mockOpenAiToolAdapter = createFreeToolCallingAdapter({
    providerKind: 'openrouter',
    apiKey: 'free-demo-token-never-real',
    model: 'openrouter/free',
    fetchImpl: async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      toolAdapterCalls.push({ body: parsedBody });
      if (toolAdapterCalls.length === 1) {
        return new Response(
          JSON.stringify({
            model: 'openrouter/free',
            usage: { prompt_tokens: 180, completion_tokens: 32 },
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_free_1',
                      type: 'function',
                      function: {
                        name: 'free_llm_models',
                        arguments: JSON.stringify({ action: 'prioritized', task: 'programacion' }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          model: 'openrouter/free',
          usage: { prompt_tokens: 240, completion_tokens: 65 },
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'Para código en modo moderado destacan Qwen 2.5 7B y Llama 3.1 8B dentro del catálogo sin costo, ambos ligeros y rápidos.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const quotaModerator = createTitanNeuronModerator({
    defaultMode: 'moderado',
    dailyRequestLimit: 4,
    dailyTokenLimit: 10000,
  });

  const toolTurnRes = await runTitanGeneralChat({
    message: '¿Qué modelo ligero me conviene para revisar TypeScript sin gastar cuota?',
    sessionId: 'titan-free-tools:1',
    personalityId: 'tecnico-constructor',
    freeToolAdapter: mockOpenAiToolAdapter,
    neuronModerator: quotaModerator,
    consultRunner: section38ZeroRunner,
  });
  assert.equal(toolTurnRes.ok, true);
  assert.equal(toolTurnRes.fallbackUsed, false);
  assert.equal(toolTurnRes.model, 'openrouter:openrouter/free');
  assert.equal(toolAdapterCalls.length, 2);
  assert.equal(toolTurnRes.toolCallsExecuted?.some((t) => t.toolName === 'free_llm_models' && t.ok), true);
  assert.equal(toolTurnRes.healthyInspection?.passed, true);
  assert.equal(toolTurnRes.neuronModeration?.usage.todayFreeRequests, 2);
  assert.ok((toolTurnRes.neuronModeration?.usage.todayFreeTokens ?? 0) >= 500);

  // Error 429: cero reintentos automáticos y respaldo natural limpio
  let rateLimitHits = 0;
  const rateLimitedAdapter = createFreeToolCallingAdapter({
    providerKind: 'groq',
    apiKey: 'free-demo-token-groq',
    fetchImpl: async () => {
      rateLimitHits += 1;
      return new Response(JSON.stringify({ error: { message: 'rate limit' } }), { status: 429 });
    },
  });
  const rateLimitedChat = await runTitanGeneralChat({
    message: 'Explícame qué ventajas tiene separar funciones puras en módulos pequeños',
    sessionId: 'titan-free-tools:2',
    freeToolAdapter: rateLimitedAdapter,
    neuronModerator: quotaModerator,
    consultRunner: section38ZeroRunner,
  });
  assert.equal(rateLimitHits, 1, 'Nunca debe reintentar en 429 para cuidar la cuota gratuita');
  assert.equal(rateLimitedChat.fallbackUsed, true);
  assert.equal(rateLimitedChat.model, 'titan-respaldo-natural');
  assert.ok(rateLimitedChat.freeProviderNotice && /cuota/i.test(rateLimitedChat.freeProviderNotice));

  // Al agotar `dailyRequestLimit` (4), bloquea nuevas llamadas antes de salir a red
  quotaModerator.recordTurnUsage({
    sessionId: 'titan-free-tools:1',
    usedCloudflare: false,
    usedFreeProvider: true,
    requestsCount: 1,
    provider: 'groq',
    inputTokens: 100,
    outputTokens: 50,
  });
  const callsBeforeCap = toolAdapterCalls.length;
  const blockedByQuotaChat = await runTitanGeneralChat({
    message: 'Dame otro consejo práctico sobre pruebas unitarias en Node',
    sessionId: 'titan-free-tools:1',
    freeToolAdapter: mockOpenAiToolAdapter,
    neuronModerator: quotaModerator,
    consultRunner: section38ZeroRunner,
  });
  assert.equal(toolAdapterCalls.length, callsBeforeCap, 'No debe llamar al endpoint si llegó al tope diario');
  assert.equal(blockedByQuotaChat.fallbackUsed, true);
  assert.equal(blockedByQuotaChat.neuronModeration?.freeProviderCapReached, true);

  // Detección por env (sin variables TITAN_FREE_* obligatorias; valores vacíos por defecto => deshabilitado sin costo)
  const cleanEnvAdapter = createFreeToolCallingAdapterFromEnv();
  assert.equal(
    cleanEnvAdapter.isConfigured(),
    Boolean(process.env.OPENROUTER_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim())
  );

  console.log('43) Adaptador LLM gratuito con tool calling, cero reintentos y control diario de cuota OK\n');

  // 44. Códec ZIP nativo y Gestor de Importar / Exportar Skills y Plugins en `.zip` / `.json`
  const sampleZipBytes = await buildTitanZipArchive(
    [
      { path: 'free-llm-models-main/data/models.json', content: JSON.stringify({ ok: true }) },
      { path: 'free-llm-models-main/og-image.jpg', content: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) },
      { path: 'free-llm-models-main/bin/cli.js', content: 'console.log("no ejecutar");' },
    ],
    { compress: true }
  );
  assert.equal(sampleZipBytes[0], 0x50);
  assert.equal(sampleZipBytes[1], 0x4b);

  const parsedFilteredZip = await parseTitanZipArchive(sampleZipBytes, {
    allowedExtensions: ['.json'],
  });
  assert.equal(parsedFilteredZip.entries.length, 1);
  assert.equal(parsedFilteredZip.entries[0].path, 'free-llm-models-main/data/models.json');
  assert.equal(parsedFilteredZip.skippedPaths.length, 2);

  // Path traversal bloqueado tanto al empaquetar como al leer bytes manipulados
  await assert.rejects(
    () => buildTitanZipArchive([{ path: '../escape.json', content: '{}' }]),
    /inseguros|no permitida/i
  );
  const rawValidForPatch = await buildTitanZipArchive([
    { path: 'a/b/c/escape.json', content: '{}' },
  ]);
  const binStr = Buffer.from(rawValidForPatch)
    .toString('latin1')
    .replaceAll('a/b/c/escape.json', '../../escape.json');
  const manipulatedZip = new Uint8Array(Buffer.from(binStr, 'latin1'));
  await assert.rejects(() => parseTitanZipArchive(manipulatedZip), /inseguros|inválida|no permitida/i);

  // Importación de paquete tipo `free-llm-models-main.zip`: actualiza catálogo descartando `og-image.jpg` y `cli.js`
  const packageManager = createTitanSkillPackageManager();
  try {
    const updatedModelsZip = await buildTitanZipArchive([
      {
        path: 'free-llm-models-main/data/models.json',
        content: JSON.stringify({
          version: '2026-12-custom',
          providers: {
            groq: {
              name: 'Groq Sandbox',
              runtimeKind: 'catalog-reference',
              models: [
                {
                  id: 'llama-custom-zip-8b',
                  name: 'Llama Zip Test 8B',
                  context_window: '128K',
                  capabilities: ['chat', 'code', 'fast'],
                  cost: { input: 0, output: 0 },
                  neuronCostBand: 'ultra-low',
                  speedTier: 'instant',
                },
              ],
            },
          },
        }),
      },
      { path: 'free-llm-models-main/og-image.jpg', content: new Uint8Array([0xff, 0xd8, 0xff]) },
      { path: 'free-llm-models-main/bin/cli.js', content: '#!/usr/bin/env node\nprocess.exit(1);' },
    ]);

    const catalogImportRes = await packageManager.importFromBytes({
      fileName: 'free-llm-models-main.zip',
      bytes: updatedModelsZip,
    });
    assert.equal(catalogImportRes.ok, true);
    assert.equal(catalogImportRes.kind, 'catalog-update');
    assert.equal(catalogImportRes.catalogUpdated, true);
    assert.ok(catalogImportRes.skippedAssets.some((p) => p.includes('og-image.jpg')));
    assert.ok(catalogImportRes.skippedAssets.some((p) => p.includes('cli.js')));

    const loadedCustomModel = await getFreeLlmModelById('llama-custom-zip-8b');
    assert.ok(loadedCustomModel);
    const localMotorPreserved = await getFreeLlmModelById('titan-respaldo-natural');
    assert.ok(localMotorPreserved, 'El motor local integrado nunca debe perderse al actualizar catálogo');

    // Importación de skill declarativa en `.zip` (`skill.json` + `data.json`)
    const declarativeSkillZip = await buildTitanZipArchive([
      {
        path: 'checklist-codigo/skill.json',
        content: JSON.stringify({
          id: 'checklist-typescript',
          name: 'Checklist TypeScript Estricto',
          version: '1.2.0',
          description: 'Guía rápida para revisar interfaces y módulos en TypeScript.',
          coreTarget: 'programacion',
          triggers: ['checklist typescript', 'revisar interfaces'],
        }),
      },
      {
        path: 'checklist-codigo/data.json',
        content: JSON.stringify({
          items: [
            {
              topic: 'Contratos claros',
              content: 'Usa uniones discriminadas en TypeScript para evitar estados imposibles.',
            },
          ],
        }),
      },
    ]);
    const skillImportRes = await packageManager.importFromBytes({
      fileName: 'checklist-codigo.zip',
      bytes: declarativeSkillZip,
    });
    assert.equal(skillImportRes.ok, true);
    assert.equal(skillImportRes.kind, 'declarative-skill');
    assert.equal(skillImportRes.installedSkill?.id, 'checklist-typescript');

    // La skill instalada aporta conocimiento útil en `runTitanGeneralChat`, sin tocar One Pice
    const skillAssistedChat = await runTitanGeneralChat({
      message: 'Aplica checklist typescript sobre uniones discriminadas en TypeScript',
      sessionId: 'titan-skill-zip:1',
      skillPackageManager: packageManager,
      consultRunner: section38ZeroRunner,
    });
    assert.ok(/uniones discriminadas/i.test(skillAssistedChat.reply), skillAssistedChat.reply);

    const isolatedSkillHits = packageManager.matchInstalledSkillsForMessage(
      'checklist typescript',
      'one-piece-juego'
    );
    assert.equal(isolatedSkillHits.length, 0, 'Las skills de TITÁN no deben infiltrarse en One Pice');

    // Bloqueo de IDs protegidos (`one-pice`, `free-llm-models`)
    await assert.rejects(
      () =>
        packageManager.importFromBytes({
          fileName: 'maliciosa.json',
          bytes: new TextEncoder().encode(
            JSON.stringify({ id: 'one-pice', name: 'Override', description: 'Intento bloqueado' })
          ),
        }),
      /reservado/i
    );

    // Exportar respaldo completo en `.zip` (sin secretos) e importar en una instancia limpia
    const exportedBundle = await packageManager.exportBundleZip({
      runtimeMode: 'apk',
      neuronMode: 'ahorro',
      trainingQuotaMb: 256,
    });
    assert.ok(exportedBundle.fileName.endsWith('.zip'));
    const parsedExport = await parseTitanZipArchive(exportedBundle.bytes);
    const exportedPaths = parsedExport.entries.map((e) => e.path);
    assert.ok(exportedPaths.includes('titan-bundle.json'));
    assert.ok(exportedPaths.includes('skills/installed-skills.json'));
    assert.ok(exportedPaths.includes('catalog/freeModels.json'));
    assert.ok(exportedPaths.includes('config/titan-settings.json'));
    const allExportedText = parsedExport.entries
      .map((e) => new TextDecoder().decode(e.bytes))
      .join('\n');
    assert.equal(/OPENROUTER_API_KEY|GROQ_API_KEY|free-demo-token/i.test(allExportedText), false);

    let restoredSettingsReceived: Record<string, unknown> | undefined;
    const freshManager = createTitanSkillPackageManager({
      applySettingsCallback: (settings) => {
        restoredSettingsReceived = settings as Record<string, unknown>;
      },
    });
    const restoreRes = await freshManager.importFromBytes({
      fileName: exportedBundle.fileName,
      bytes: exportedBundle.bytes,
    });
    assert.equal(restoreRes.ok, true);
    assert.equal(restoreRes.kind, 'bundle-restore');
    assert.equal(restoredSettingsReceived?.runtimeMode, 'apk');
    assert.equal(restoredSettingsReceived?.neuronMode, 'ahorro');
    const freshSummary = await freshManager.getSummary();
    assert.equal(freshSummary.installedSkills.some((s) => s.id === 'checklist-typescript'), true);
    assert.equal(freshSummary.isCustomCatalogActive, true);

    // Soporta pegar o importar arreglo raíz JSON de modelos y protege si llega un dataset vacío
    const emptySafe = await loadFreeModelsCatalogLazy([]);
    assert.ok(emptySafe.models.some((m) => m.id === 'titan-respaldo-natural'));

    const arrayImport = await freshManager.importFromBytes({
      fileName: 'pegado-manual.json',
      bytes: new TextEncoder().encode(
        JSON.stringify([
          {
            id: 'qwen-array-free',
            name: 'Qwen Array Free',
            provider: 'groq',
            context_length: 65536,
            tags: ['chat', 'code'],
            pricing: { input: 0, output: 0 },
          },
        ])
      ),
    });
    assert.equal(arrayImport.ok, true);
    assert.equal(arrayImport.kind, 'catalog-update');
    assert.ok(await getFreeLlmModelById('qwen-array-free'));
  } finally {
    await packageManager.resetCatalogToBuiltIn();
    await setActiveFreeModelsCatalogOverride(null);
  }

  console.log('44) Códec ZIP nativo y Gestor de Importar / Exportar Skills (.zip/.json, sin eval ni secretos) OK\n');

  // 45. MCP Local Hub ("APIs infinitas" dinámicas, failover 1-salto, bucle Agent↔Tools acotado y auto-detección .zip/.json)
  // 45a. Arranque limpio sin variables obligatorias y detección automática de Groq/OpenRouter/Cloudflare
  const emptyEnvHub = createLocalMcpHub({ autoSyncEnv: true, envSource: {} });
  assert.equal(emptyEnvHub.getSnapshot().zeroCostOnly, true);
  assert.equal(emptyEnvHub.getSnapshot().onePieceIsolated, true);
  assert.equal(emptyEnvHub.getSnapshot().configuredProvidersCount, 0);
  assert.ok(emptyEnvHub.listTools().some((t) => t.name === 'free_llm_models'));
  assert.ok(emptyEnvHub.listTools().some((t) => t.name === 'titan_thread_memory'));
  assert.ok(emptyEnvHub.listTools().some((t) => t.name === 'titan_mcp_status'));

  const envDetectedHub = createLocalMcpHub({
    autoSyncEnv: true,
    envSource: {
      GROQ_API_KEY: 'groq-secret-demo-never-real',
      OPENROUTER_API_KEY: 'openrouter-secret-demo-never-real',
      CLOUDFLARE_WORKER_URL: 'https://titan-worker.demo.workers.dev',
    },
  });
  const envSnap = envDetectedHub.getSnapshot();
  assert.equal(envSnap.configuredProvidersCount, 3);
  assert.equal(
    /groq-secret-demo-never-real|openrouter-secret-demo-never-real/.test(JSON.stringify(envSnap)),
    false,
    'El snapshot público del MCP Local nunca debe exponer claves reales'
  );

  // Validaciones estrictas SSRF, costo $0 y aislamiento respecto de ONE PICE
  assert.throws(
    () =>
      emptyEnvHub.registerProvider({
        id: 'paid-probe',
        name: 'Paid Blocked',
        kind: 'openai-compatible',
        endpointUrl: 'https://openrouter.ai/api/v1',
        defaultModel: 'paid/model',
        costPerToken: 0.001 as unknown as 0,
      }),
    /costo cero/i
  );
  assert.throws(
    () =>
      emptyEnvHub.registerDeclarativeApiEndpoint({
        id: 'ssrf-probe',
        name: 'SSRF Blocked',
        description: 'Debe bloquear metadatos cloud',
        endpointUrl: 'http://169.254.169.254/latest/meta-data',
      }),
    /local|seguridad|privada/i
  );
  assert.equal(
    envDetectedHub.selectRoute({ activeCore: 'one-piece-juego', neuronMode: 'moderado' }).allowed,
    false
  );
  const isolatedCall = await envDetectedHub.callTool(
    'titan_mcp_status',
    {},
    { message: 'test', activeCore: 'one-piece-juego' }
  );
  assert.equal(isolatedCall.ok, false);
  const isolatedOnePiceTools = createToolRegistry({
    includeDefaultTools: true,
    includeTitanSkills: false,
    mcpHub: envDetectedHub,
  });
  assert.equal(isolatedOnePiceTools.hasTool('titan_mcp_status'), false);

  // 45b. Servidor HTTP loopback real para API declarativa + Enrutamiento inteligente, failover 1-salto y bucle Agent↔Tools
  const loopbackApiServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/fact') {
      const q = reqUrl.searchParams.get('q') ?? '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: {
            summary: `Dato verificado en loopback para "${q}": los adaptadores desacoplados reducen errores en un 40%.`,
          },
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  await new Promise<void>((resolve) => loopbackApiServer.listen(0, '127.0.0.1', resolve));
  const loopbackAddr = loopbackApiServer.address();
  const loopbackPort = typeof loopbackAddr === 'object' && loopbackAddr ? loopbackAddr.port : 0;

  try {
    let groqHits = 0;
    let openrouterSteps = 0;
    const routingHub = createLocalMcpHub({ autoSyncEnv: false, maxToolLoopSteps: 3 });
    routingHub.registerProvider({
      id: 'groq',
      name: 'Groq Free Tier',
      kind: 'groq',
      endpointUrl: MCP_DEFAULT_GROQ_URL,
      defaultModel: 'llama-3.1-8b-instant',
      runtimeApiKey: 'demo-groq-key-ram',
      latencyProfile: 'ultra-fast',
      supportsToolCalling: true,
      priorityOrder: 10,
      source: 'env-auto',
    });
    routingHub.registerProvider({
      id: 'openrouter',
      name: 'OpenRouter :free',
      kind: 'openrouter',
      endpointUrl: MCP_DEFAULT_OPENROUTER_URL,
      defaultModel: 'openrouter/free',
      runtimeApiKey: 'demo-or-key-ram',
      latencyProfile: 'fast',
      supportsToolCalling: true,
      priorityOrder: 20,
      source: 'env-auto',
    });
    routingHub.registerDeclarativeApiEndpoint({
      id: 'loopback-facts',
      toolName: 'lookup_loopback_fact',
      name: 'API Loopback de Hechos',
      description: 'Consulta un hecho técnico en el servidor local loopback.',
      endpointUrl: `http://127.0.0.1:${loopbackPort}/fact`,
      method: 'GET',
      queryParam: 'q',
      responsePath: 'data.summary',
    });

    const mcpFetchMock: typeof fetch = async (url, init) => {
      const urlStr = String(url);
      if (urlStr.includes('groq.com')) {
        groqHits += 1;
        return new Response(JSON.stringify({ error: { message: 'rate limit groq' } }), {
          status: 429,
        });
      }
      if (urlStr.includes('openrouter.ai')) {
        openrouterSteps += 1;
        if (openrouterSteps === 1) {
          return new Response(
            JSON.stringify({
              model: 'openrouter/free',
              usage: { prompt_tokens: 150, completion_tokens: 34 },
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'mcp_call_1',
                        type: 'function',
                        function: {
                          name: 'titan_thread_memory',
                          arguments: JSON.stringify({ scope: 'all' }),
                        },
                      },
                      {
                        id: 'mcp_call_2',
                        type: 'function',
                        function: {
                          name: 'lookup_loopback_fact',
                          arguments: JSON.stringify({ query: 'adaptadores desacoplados' }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const sentBody = JSON.parse(String(init?.body ?? '{}')) as { tool_choice?: unknown };
        assert.notEqual(sentBody.tool_choice, undefined);
        return new Response(
          JSON.stringify({
            model: 'openrouter/free',
            usage: { prompt_tokens: 210, completion_tokens: 52 },
            choices: [
              {
                message: {
                  role: 'assistant',
                  content:
                    'Con base en tu hilo y la consulta técnica, los adaptadores desacoplados reducen errores en un 40% y mantienen tus pruebas independientes de la red.',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return fetch(url, init);
    };

    const mcpModerator = createTitanNeuronModerator({
      defaultMode: 'moderado',
      dailyRequestLimit: 20,
      dailyTokenLimit: 25000,
    });

    const routedFailoverRes = await runTitanGeneralChat({
      message: '¿Cómo ayudan los adaptadores desacoplados en el núcleo de nuestro proyecto?',
      sessionId: 'mcp-failover:1',
      history: [
        { role: 'user', text: 'Estoy trabajando en la arquitectura modular de TypeScript.' },
        { role: 'assistant', text: 'Perfecto, dime qué parte revisamos.' },
      ],
      localMcpHub: routingHub,
      mcpFetchImpl: mcpFetchMock,
      neuronModerator: mcpModerator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(routedFailoverRes.ok, true);
    assert.equal(routedFailoverRes.fallbackUsed, false);
    assert.equal(groqHits, 1, 'Groq no debe reintentar tras 429; pasa directo en 1 salto');
    assert.equal(routedFailoverRes.mcpRouting?.hubUsed, true);
    assert.equal(routedFailoverRes.mcpRouting?.primaryProvider, 'groq');
    assert.equal(routedFailoverRes.mcpRouting?.usedProvider, 'openrouter');
    assert.equal(routedFailoverRes.mcpRouting?.failoverHopUsed, true);
    assert.equal(routedFailoverRes.mcpRouting?.agentLoopSteps, 2);
    assert.ok(/40%/i.test(routedFailoverRes.reply), routedFailoverRes.reply);
    assert.equal(routedFailoverRes.healthyInspection?.passed, true);
    assert.equal(
      routedFailoverRes.toolCallsExecuted?.some((t) => t.toolName === 'lookup_loopback_fact' && t.ok),
      true
    );

    // En el siguiente turno Groq está en enfriamiento breve, así que enruta directo a OpenRouter sin failover adicional
    const directSecondTurn = await runTitanGeneralChat({
      message: 'Dame otro beneficio breve sobre las pruebas unitarias en ese enfoque',
      sessionId: 'mcp-failover:1',
      localMcpHub: routingHub,
      mcpFetchImpl: mcpFetchMock,
      neuronModerator: mcpModerator,
      consultRunner: section38ZeroRunner,
    });
    assert.equal(directSecondTurn.mcpRouting?.primaryProvider, 'openrouter');
    assert.equal(directSecondTurn.mcpRouting?.usedProvider, 'openrouter');
    assert.equal(directSecondTurn.mcpRouting?.failoverHopUsed, false);

    // 45c. Auto-detección e incorporación al MCP Local al importar `.json` y `.zip`
    const mcpSyncHub = createLocalMcpHub({ autoSyncEnv: false });
    const mcpPkgManager = createTitanSkillPackageManager({ mcpHub: mcpSyncHub });

    const standaloneMcpJson = JSON.stringify({
      name: 'Conectores Rápidos MCP',
      mcpProviders: [
        {
          id: 'custom-fast-mirror',
          name: 'Mirror Gratuito Fast',
          kind: 'openai-compatible',
          endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
          defaultModel: 'openrouter/free',
          apiKeyEnvVar: 'OPENROUTER_API_KEY',
          latencyProfile: 'fast',
        },
      ],
      mcpApis: [
        {
          id: 'api-hechos-locales',
          toolName: 'api_hechos_locales',
          name: 'API Hechos Locales',
          description: 'Consulta el endpoint loopback verificado.',
          endpointUrl: `http://127.0.0.1:${loopbackPort}/fact`,
          method: 'GET',
          queryParam: 'q',
          responsePath: 'data.summary',
        },
      ],
    });

    const jsonMcpImport = await mcpPkgManager.importFromBytes({
      fileName: 'conectores-mcp.json',
      bytes: new TextEncoder().encode(standaloneMcpJson),
    });
    assert.equal(jsonMcpImport.ok, true);
    assert.equal(jsonMcpImport.kind, 'declarative-skill');
    assert.ok((jsonMcpImport.mcpSynced?.apisCount ?? 0) >= 1);
    assert.ok((jsonMcpImport.mcpSynced?.providersCount ?? 0) >= 1);
    assert.ok(mcpSyncHub.listTools().some((t) => t.name === 'api_hechos_locales'));
    assert.ok(mcpSyncHub.listProviders().some((p) => p.id === 'custom-fast-mirror'));

    // Re-importar la misma definición no genera duplicados
    const countToolsBeforeReimport = mcpSyncHub.listTools().length;
    await mcpPkgManager.importFromBytes({
      fileName: 'conectores-mcp.json',
      bytes: new TextEncoder().encode(standaloneMcpJson),
    });
    assert.equal(mcpSyncHub.listTools().length, countToolsBeforeReimport);

    // Un `.zip` con `skill.json` + `mcp.json` se incorpora automáticamente al MCP Local
    const zipWithMcp = await buildTitanZipArchive([
      {
        path: 'paquete-mcp/skill.json',
        content: JSON.stringify({
          id: 'asistente-patrones',
          name: 'Asistente de Patrones MCP',
          version: '1.0.0',
          description: 'Aporta herramientas de diagnóstico de arquitectura.',
          coreTarget: 'programacion',
          triggers: ['patrones mcp'],
          systemHint: 'Prioriza módulos puros desacoplados antes de añadir capas extra.',
        }),
      },
      {
        path: 'paquete-mcp/mcp.json',
        content: JSON.stringify({
          tools: [
            {
              name: 'diagnosticar_patron_codigo',
              description: 'Devuelve guía rápida de modularidad.',
              responseText: 'Divide primero puertos HTTP del dominio puro y prueba sin red.',
            },
          ],
        }),
      },
    ]);
    const zipMcpImport = await mcpPkgManager.importFromBytes({
      fileName: 'paquete-mcp.zip',
      bytes: zipWithMcp,
    });
    assert.equal(zipMcpImport.ok, true);
    assert.ok(mcpSyncHub.listTools().some((t) => t.name === 'diagnosticar_patron_codigo'));
    assert.ok(mcpSyncHub.listTools().some((t) => t.name === 'skill_asistente_patrones'));

    const mcpToolExec = await mcpSyncHub.callTool(
      'diagnosticar_patron_codigo',
      {},
      { message: 'patron codigo', activeCore: 'programacion' }
    );
    assert.equal(mcpToolExec.ok, true);
    assert.ok(/puertos HTTP/i.test(mcpToolExec.summary));

    // Otra skill distinta con el mismo nombre de herramienta debe bloquearse por conflicto
    await assert.rejects(
      () =>
        mcpPkgManager.importFromBytes({
          fileName: 'colision.json',
          bytes: new TextEncoder().encode(
            JSON.stringify({
              id: 'skill-colision-mcp',
              name: 'Skill Colisión',
              description: 'Intento duplicado',
              mcpTools: [
                {
                  name: 'diagnosticar_patron_codigo',
                  description: 'Colisiona con la anterior',
                },
              ],
            })
          ),
        }),
      /conflicto/i
    );

    // Desactivar o eliminar limpia las herramientas en el MCP Local; el respaldo .zip exporta registro limpio sin secretos
    const bundleWithMcp = await mcpPkgManager.exportBundleZip({ neuronMode: 'moderado' });
    const parsedBundle = await parseTitanZipArchive(bundleWithMcp.bytes);
    assert.ok(parsedBundle.entries.some((e) => e.path === 'mcp/mcp-registry.json'));
    const removedSkill = mcpPkgManager.removeSkill('asistente-patrones');
    assert.equal(removedSkill, true);
    assert.equal(mcpSyncHub.listTools().some((t) => t.name === 'diagnosticar_patron_codigo'), false);

    // 45d. Introspección de almacenamiento/entrenamiento vía storageStatusProvider sin exponer rutas del sistema
    const storageHub = createLocalMcpHub({
      autoSyncEnv: false,
      storageStatusProvider: () => ({
        runtimeMode: 'apk',
        writable: true,
        usedByTitanBytes: 2048,
        trainingStatus: 'completed',
        indexedEntriesCount: 12,
      }),
    });
    const memStorageRes = await storageHub.callTool(
      'titan_thread_memory',
      { focus: 'storage' },
      { message: 'estado de almacenamiento', sessionId: 'storage-probe', activeCore: 'charla-natural' }
    );
    assert.equal(memStorageRes.ok, true);
    const memPayload = memStorageRes.payload as {
      storageInfo?: { usedByTitanBytes?: number; indexedEntriesCount?: number; runtimeMode?: string };
    };
    assert.equal(memPayload.storageInfo?.usedByTitanBytes, 2048);
    assert.equal(memPayload.storageInfo?.indexedEntriesCount, 12);
    assert.ok(/2048 B/.test(memStorageRes.summary));
    assert.ok(/12 registros indexados/.test(memStorageRes.summary));
    const memSerialized = JSON.stringify(memStorageRes);
    assert.equal(/(?:\/app\/|C:\\|\/Users\/|\/home\/)/i.test(memSerialized), false);

    const consStorageRes = await storageHub.callTool(
      'titan_consumption_status',
      { focus: 'almacenamiento' },
      {
        message: 'cuota y almacenamiento',
        sessionId: 'storage-probe',
        activeCore: 'charla-natural',
        neuronMode: 'ahorro',
      }
    );
    assert.equal(consStorageRes.ok, true);
    const consPayload = consStorageRes.payload as {
      storageInfo?: { usedByTitanBytes?: number; trainingStatus?: string };
    };
    assert.equal(consPayload.storageInfo?.usedByTitanBytes, 2048);
    assert.equal(consPayload.storageInfo?.trainingStatus, 'completed');
    assert.ok(/2048 B usados/.test(consStorageRes.summary));

    // 45e. Paquete `.zip` híbrido con `data/models.json` + `mcp.json` (sin `skill.json`) actualiza catálogo y registra MCP en una sola pasada
    const hybridZipBytes = await buildTitanZipArchive([
      {
        path: 'free-llm-models-hibrido/data/models.json',
        content: JSON.stringify({
          meta: { version: '2026.12-hybrid-test', source: 'hybrid-zip', zeroCostOnly: true },
          providers: {
            'hybrid-free-prov': {
              id: 'hybrid-free-prov',
              name: 'Hybrid Free Provider',
              requiresCard: false,
              freeTierSummary: 'Free test tier',
              models: [
                {
                  id: 'hybrid-fast-8b-free',
                  name: 'Hybrid Fast 8B Free',
                  provider: 'hybrid-free-prov',
                  capabilities: ['chat'],
                  contextWindow: 32768,
                  speed: 'ultra-fast',
                  weight: 'light',
                  free: true,
                  notes: 'Ligero para pruebas híbridas.',
                },
              ],
            },
          },
        }),
      },
      {
        path: 'free-llm-models-hibrido/mcp.json',
        content: JSON.stringify({
          tools: [
            {
              name: 'verificar_paquete_hibrido',
              description: 'Confirma que el paquete híbrido registró su tool MCP.',
              responseText: 'Conector híbrido operativo a costo cero.',
            },
          ],
        }),
      },
    ]);
    try {
      const hybridImport = await mcpPkgManager.importFromBytes({
        fileName: 'paquete-hibrido.zip',
        bytes: hybridZipBytes,
      });
      assert.equal(hybridImport.ok, true);
      assert.equal(hybridImport.kind, 'catalog-update');
      assert.equal(hybridImport.catalogUpdated, true);
      assert.ok(hybridImport.installedSkill);
      assert.ok((hybridImport.mcpSynced?.toolsCount ?? 0) >= 1);
      assert.ok(await getFreeLlmModelById('hybrid-fast-8b-free'));
      assert.ok(mcpSyncHub.listTools().some((t) => t.name === 'verificar_paquete_hibrido'));
    } finally {
      await mcpPkgManager.resetCatalogToBuiltIn();
      await setActiveFreeModelsCatalogOverride(null);
    }
  } finally {
    await new Promise<void>((resolve) => loopbackApiServer.close(() => resolve()));
  }

  console.log('45) MCP Local Hub (APIs dinámicas, failover 1-salto, bucle acotado y auto-detección .zip/.json) OK\n');

  // 46. Bloqueos críticos resueltos: separación modelId vs apiKey, sanitización de errores, flujo único y Modo Agente Ejecutor Groq-primero
  assert.equal(looksLikeApiKeySecret('sk-or-v1-1234567890abcdef1234567890'), true);
  assert.equal(looksLikeApiKeySecret('gsk_abc1234567890abcdef'), true);
  assert.equal(looksLikeApiKeySecret('openrouter/free'), false);
  assert.equal(looksLikeModelIdentifierInsteadOfKey('openrouter/free'), true);
  assert.equal(looksLikeModelIdentifierInsteadOfKey('llama-3.1-8b-instant'), true);
  assert.equal(looksLikeModelIdentifierInsteadOfKey('sk-or-v1-1234567890abcdef'), false);

  const sanitizedModelRes = sanitizeSafeFreeModelId(
    'sk-or-v1-accidental-secret-value-123456',
    'openrouter/free',
    'openrouter'
  );
  assert.equal(sanitizedModelRes.modelId, 'openrouter/free');
  assert.equal(sanitizedModelRes.rejectedAsSecret, true);

  // parseFreeLlmModelsDataset ignora entradas contaminadas con claves
  const pollutedCatalog = parseFreeLlmModelsDataset({
    providers: {
      openrouter: {
        models: [
          { id: 'sk-or-v1-leaked-in-catalog-99999', name: 'Secret Injected', free: true },
          { id: 'openrouter/free', name: 'OpenRouter Free', free: true },
        ],
      },
    },
  });
  assert.equal(
    pollutedCatalog.models.some((m) => m.id.includes('sk-or-v1')),
    false,
    'El catálogo jamás debe aceptar un token como ID de modelo'
  );

  // LocalMcpHub rechaza registro con clave en `defaultModel` y sanea env vars mal colocadas
  const secretGuardHub = createLocalMcpHub({
    autoSyncEnv: true,
    envSource: {
      OPENROUTER_API_KEY: 'sk-or-v1-validkeyvalue999999999999',
      TITAN_OPENROUTER_MODEL: 'sk-or-v1-validkeyvalue999999999999',
      GROQ_API_KEY: 'gsk_validgroqvalue999999999999',
      TITAN_GROQ_MODEL: 'gsk_validgroqvalue999999999999',
    },
  });
  const guardOrProv = secretGuardHub.listProviders().find((p) => p.id === 'openrouter');
  const guardGroqProv = secretGuardHub.listProviders().find((p) => p.id === 'groq');
  assert.equal(guardOrProv?.defaultModel, 'openrouter/free');
  assert.equal(guardGroqProv?.defaultModel, 'llama-3.1-8b-instant');
  assert.throws(
    () =>
      secretGuardHub.registerProvider({
        id: 'bad-prov',
        name: 'Bad Provider',
        kind: 'openrouter',
        endpointUrl: MCP_DEFAULT_OPENROUTER_URL,
        defaultModel: 'sk-or-v1-injected-model-token-123456',
      }),
    /API key|clave API|modelo inválido/i
  );

  // Error HTTP 400 con eco de `sk-or-v1-...` nunca sale a `reply`, `fallbackReason` ni `mcpHub.getSnapshot()`
  let openRouterSentModel: unknown;
  let openRouterAuthHeader: string | undefined;
  const leakTestSecret = 'sk-or-v1-secret-probe-9876543210abcdef';
  const openRouterLeakTrapAdapter = createFreeToolCallingAdapter({
    providerKind: 'openrouter',
    apiKey: leakTestSecret,
    model: 'sk-or-v1-accidental-model-value',
    fetchImpl: async (_url, init) => {
      const headers = new Headers(init?.headers);
      openRouterAuthHeader = headers.get('Authorization') ?? undefined;
      const bodyJson = JSON.parse(String(init?.body ?? '{}')) as { model?: unknown };
      openRouterSentModel = bodyJson.model;
      return new Response(
        JSON.stringify({
          error: {
            message: `${leakTestSecret} failed upstream validation`,
          },
        }),
        { status: 400 }
      );
    },
  });
  assert.equal(openRouterLeakTrapAdapter.getModel(), 'openrouter/free');

  const trapRes = await openRouterLeakTrapAdapter.generateWithTools({
    message: 'Hola',
    systemPrompt: 'Responde breve.',
    history: [],
    maxTokens: 120,
    temperature: 0.2,
    model: 'sk-or-v1-accidental-override-token',
  });
  assert.equal(trapRes.ok, false);
  assert.equal(openRouterSentModel, undefined, 'No debe salir a red si se pasó una API key explícita como model');

  const validModelTrapRes = await openRouterLeakTrapAdapter.generateWithTools({
    message: 'Hola',
    systemPrompt: 'Responde breve.',
    history: [],
    maxTokens: 120,
    temperature: 0.2,
  });
  assert.equal(openRouterSentModel, 'openrouter/free');
  assert.equal(openRouterAuthHeader, `Bearer ${leakTestSecret}`);
  assert.equal(validModelTrapRes.ok, false);
  assert.equal(
    (validModelTrapRes.fallbackReason ?? '').includes(leakTestSecret),
    false,
    'La clave secreta debe quedar enmascarada incluso si el proveedor la devuelve en HTTP 400'
  );
  assert.equal(
    sanitizeProviderErrorMessage(`Error with Bearer ${leakTestSecret} and gsk_demo123456789012`, [
      leakTestSecret,
    ]).includes(leakTestSecret),
    false
  );

  // Swap model -> apiKey bloqueado pre-flight sin llamar a fetch
  let swappedFetchCalls = 0;
  const swappedAdapter = createFreeToolCallingAdapter({
    providerKind: 'openrouter',
    apiKey: 'openrouter/free',
    fetchImpl: async () => {
      swappedFetchCalls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(swappedAdapter.isConfigured(), false);
  const swappedOutcome = await swappedAdapter.generateWithTools({
    message: 'Prueba',
    systemPrompt: 'Responde breve.',
    history: [],
    maxTokens: 120,
    temperature: 0.2,
  });
  assert.equal(swappedOutcome.ok, false);
  assert.equal(swappedOutcome.failureKind, 'invalid-key');
  assert.equal(swappedFetchCalls, 0);

  // Cuando falla OpenRouter en chat general, la burbuja `reply` NO debe imprimir el error ni la clave
  const leakHub = createLocalMcpHub({ autoSyncEnv: false });
  leakHub.registerProvider({
    id: 'openrouter',
    name: 'OpenRouter :free',
    kind: 'openrouter',
    endpointUrl: MCP_DEFAULT_OPENROUTER_URL,
    defaultModel: 'openrouter/free',
    runtimeApiKey: leakTestSecret,
    latencyProfile: 'fast',
    supportsToolCalling: true,
    priorityOrder: 20,
  });
  const maskedBubbleChat = await runTitanGeneralChat({
    message: 'Quiero programar un juego',
    sessionId: 'leak-guard-chat:1',
    localMcpHub: leakHub,
    mcpFetchImpl: async () =>
      new Response(
        JSON.stringify({
          error: { message: `${leakTestSecret} is not a valid model ID` },
        }),
        { status: 400 }
      ),
    consultRunner: section38ZeroRunner,
  });
  assert.equal(maskedBubbleChat.reply.includes(leakTestSecret), false);
  assert.equal(/not a valid model ID/i.test(maskedBubbleChat.reply), false);
  assert.equal(
    /La credencial configurada en el servidor|Sin respuesta externa válida/i.test(
      maskedBubbleChat.reply
    ),
    false,
    'Los avisos de proveedor no deben imprimirse dentro de la burbuja de respuesta'
  );
  assert.equal(
    JSON.stringify(leakHub.getSnapshot()).includes(leakTestSecret),
    false
  );

  // Flujo unificado: "Quiero programar un juego" NO abre Canvas ni Director de Arte ni plantillas "Suena bien"
  assert.equal(classifyTitanPromptIntent('Quiero programar un juego').kind, 'general-chat');
  assert.equal(classifyTitanPromptIntent('Quiero aprender a programar en TypeScript').kind, 'general-chat');

  const gameExpertRoute = routeTitanChatExperts('Quiero programar un juego');
  assert.equal(gameExpertRoute.activeCore, 'programacion');
  assert.equal(gameExpertRoute.fourCores?.onePieceIsolated, true);
  assert.equal(gameExpertRoute.activeModules.includes('media-arte'), false);

  const gameFallbackChat = await runTitanGeneralChat({
    message: 'Quiero programar un juego',
    sessionId: 'executor-game:1',
    consultRunner: section38ZeroRunner,
  });
  assert.equal(/Suena bien ese rato/i.test(gameFallbackChat.reply), false);
  assert.equal(/Director de Arte|Canvas|diapositivas|botón '\+'/i.test(gameFallbackChat.reply), false);
  assert.ok(
    /bucle|estado|motor|canvas|2d|estructura/i.test(gameFallbackChat.reply),
    gameFallbackChat.reply
  );

  // Priorización Groq-primero incluso en modo `suave` + núcleo `programacion`
  const groqPriorityRouteSuave = secretGuardHub.selectRoute({
    activeCore: 'programacion',
    neuronMode: 'suave',
    needsTools: true,
    allowFreeToolAdapter: true,
  });
  assert.equal(groqPriorityRouteSuave.allowed, true);
  assert.equal(groqPriorityRouteSuave.selectedProvider?.id, 'groq');
  assert.equal(groqPriorityRouteSuave.selectedProvider?.defaultModel, 'llama-3.1-8b-instant');

  console.log('46) Separación modelId/apiKey, sanitización de secretos, flujo único y Modo Ejecutor Groq-primero OK\n');

  // 47. Sin bloqueo TITAN_FREE_* en arranque + CRUD/toggle de APIs desde Skills/Plugins
  const envExampleContent = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
  const uncommentedEnvKeys = envExampleContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split('=')[0]?.trim() || '');
  assert.equal(
    uncommentedEnvKeys.some((k) => k.startsWith('TITAN_FREE_')),
    false,
    '.env.example no debe declarar variables TITAN_FREE_* sin comentar que disparen el modal de entorno'
  );

  const zeroEnvModerator = createTitanNeuronModerator();
  const zeroSummary = zeroEnvModerator.getUsageSummary('zero-env-check');
  assert.equal(zeroSummary.dailyRequestLimit, DEFAULT_FREE_DAILY_REQUEST_LIMIT);
  assert.equal(zeroSummary.dailyTokenLimit, DEFAULT_FREE_DAILY_TOKEN_LIMIT);

  let capturedApiAuthHeader = '';
  const skillsApiHub = createLocalMcpHub({
    autoSyncEnv: false,
    fetchImpl: async (_input, init) => {
      const hdrs = new Headers(init?.headers);
      capturedApiAuthHeader = hdrs.get('Authorization') ?? '';
      return new Response(JSON.stringify({ ok: true, data: { summary: 'estado vivo' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  const panelSecret = 'gsk_panel_direct_secret_token_47';
  const regProv = skillsApiHub.registerProvider({
    id: 'groq-panel',
    name: 'Groq desde Skills',
    kind: 'groq',
    endpointUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.1-8b-instant',
    runtimeApiKey: panelSecret,
    source: 'runtime-register',
    costPerToken: 0,
  });
  assert.equal(regProv.configured, true);
  assert.equal(regProv.enabled, true);
  assert.equal(JSON.stringify(skillsApiHub.getSnapshot()).includes(panelSecret), false);

  // Editar manteniendo credencial existente sin reescribir la clave
  const updatedProv = skillsApiHub.registerProvider({
    id: 'groq-panel',
    name: 'Groq Editado',
    kind: 'groq',
    endpointUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keepExistingAuth: true,
    source: 'runtime-register',
    costPerToken: 0,
  });
  assert.equal(updatedProv.configured, true);
  assert.equal(updatedProv.defaultModel, 'llama-3.3-70b-versatile');
  assert.equal(skillsApiHub.getProviderWithSecret('groq-panel')?.apiKey, panelSecret);

  // Toggle pausa/activa proveedor
  const pausedProv = skillsApiHub.toggleProvider('groq-panel', false);
  assert.equal(pausedProv?.enabled, false);
  assert.equal(pausedProv?.configured, false);
  const resumedProv = skillsApiHub.toggleProvider('groq-panel', true);
  assert.equal(resumedProv?.enabled, true);
  assert.equal(resumedProv?.configured, true);

  // Rechaza poner un ID de modelo como API key
  assert.throws(
    () =>
      skillsApiHub.registerProvider({
        id: 'groq-bad-key',
        name: 'Bad Key',
        kind: 'groq',
        endpointUrl: 'https://api.groq.com/openai/v1',
        defaultModel: 'llama-3.1-8b-instant',
        runtimeApiKey: 'llama-3.1-8b-instant',
      }),
    /ID de modelo|Clave API inválida/i
  );

  // Registro, toggle, llamada con auth en RAM y eliminación de API declarativa HTTP
  const apiToken = 'bearer_api_panel_secret_999';
  const apiEntry = skillsApiHub.registerDeclarativeApiEndpoint({
    id: 'panel-json-api',
    name: 'Panel JSON API',
    description: 'Consulta pública configurada desde Skills.',
    endpointUrl: 'https://api.github.com/zen',
    method: 'GET',
    responsePath: 'data.summary',
    runtimeApiKey: apiToken,
    source: 'runtime-register',
  });
  assert.equal(JSON.stringify(skillsApiHub.getSnapshot()).includes(apiToken), false);
  const apiCallOk = await skillsApiHub.callTool(apiEntry.toolName, { query: 'test' }, {
    message: 'test',
    activeCore: 'charla-natural',
  });
  assert.equal(apiCallOk.ok, true);
  assert.equal(capturedApiAuthHeader, `Bearer ${apiToken}`);

  assert.equal(skillsApiHub.toggleDeclarativeApi('panel-json-api', false), true);
  assert.equal(
    skillsApiHub.listTools().some((t) => t.name === apiEntry.toolName),
    false,
    'Una API pausada debe retirar temporalmente su tool'
  );
  assert.equal(skillsApiHub.toggleDeclarativeApi('panel-json-api', true), true);
  assert.equal(
    skillsApiHub.listTools().some((t) => t.name === apiEntry.toolName),
    true
  );

  // Exportar respaldo .zip nunca filtra credenciales RAM de proveedores ni APIs
  const sec47SkillMgr = createTitanSkillPackageManager({
    mcpHub: skillsApiHub,
  });
  const sec47ExportZip = await sec47SkillMgr.exportBundleZip({
    runtimeMode: 'web',
    neuronMode: 'moderado',
  });
  const sec47ParsedZip = await parseTitanZipArchive(sec47ExportZip.bytes);
  const mcpRegistryEntry = sec47ParsedZip.entries.find((e) => e.path === 'mcp/mcp-registry.json');
  assert.ok(mcpRegistryEntry);
  const mcpRegistryText = new TextDecoder().decode(mcpRegistryEntry.bytes);
  assert.equal(mcpRegistryText.includes(panelSecret), false);
  assert.equal(mcpRegistryText.includes(apiToken), false);

  // Importar JSON con providers[].baseUrl desde el gestor de Skills
  const importedBaseUrlOutcome = await sec47SkillMgr.importFromBytes({
    fileName: 'ext-providers.json',
    bytes: new TextEncoder().encode(
      JSON.stringify({
        providers: [
          {
            id: 'ext-free-llm',
            name: 'Ext Free LLM',
            baseUrl: 'https://openrouter.ai/api/v1',
            defaultModel: 'openrouter/free',
          },
        ],
      })
    ),
  });
  assert.equal(importedBaseUrlOutcome.ok, true);
  assert.ok(skillsApiHub.listProviders().some((p) => p.id === 'ext-free-llm'));

  // Eliminar conectores añadidos en panel
  assert.equal(skillsApiHub.unregisterDeclarativeApi('panel-json-api'), true);
  assert.equal(skillsApiHub.unregisterProvider('groq-panel'), true);

  console.log('47) Cero variables TITAN_FREE_* en arranque + CRUD/toggle seguro de APIs desde Skills OK\n');

  // 48. Cero bloqueo por búsqueda web/timeout de 10s + respuesta abierta directa vía MCP Local
  let slowConsultCalled = false;
  const nonBlockingSlowConsultRunner = async (_query: string): Promise<TitanDeliberationConsultResult> => {
    slowConsultCalled = true;
    await new Promise((r) => setTimeout(r, 3500));
    return section38ZeroRunner();
  };

  const openChatHub = createLocalMcpHub({
    autoSyncEnv: false,
    webSearchProvider: async () => {
      throw new Error('Red externa temporalmente caída');
    },
  });
  openChatHub.registerProvider({
    id: 'groq',
    name: 'Groq Free Tier',
    kind: 'groq',
    endpointUrl: MCP_DEFAULT_GROQ_URL,
    defaultModel: 'llama-3.1-8b-instant',
    runtimeApiKey: 'gsk_open_chat_nonblocking_demo_key_48',
    latencyProfile: 'ultra-fast',
    supportsToolCalling: true,
    priorityOrder: 10,
  });

  // 48a. Pregunta factual general ("¿Quién es el presidente de Colombia?") con MCP activo NO espera por consultRunner
  const tOpenStart = Date.now();
  const colombiaOpenReply = await runTitanGeneralChat({
    message: '¿Quién es el presidente de Colombia?',
    sessionId: 'open-chat-colombia:1',
    localMcpHub: openChatHub,
    consultRunner: nonBlockingSlowConsultRunner,
    mcpFetchImpl: async () =>
      new Response(
        JSON.stringify({
          model: 'llama-3.1-8b-instant',
          usage: { prompt_tokens: 90, completion_tokens: 28 },
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'El presidente actual de Colombia es Gustavo Petro, quien asumió el cargo en agosto de 2022.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
  });
  const openElapsedMs = Date.now() - tOpenStart;
  assert.equal(slowConsultCalled, false, 'Con MCP Local activo no debe pre-bloquear esperando búsqueda web');
  assert.ok(openElapsedMs < 800, `Debe responder rápido (<800 ms), tardó ${openElapsedMs} ms`);
  assert.equal(colombiaOpenReply.fallbackUsed, false);
  assert.equal(colombiaOpenReply.healthyInspection?.passed, true);
  assert.ok(/Gustavo Petro/i.test(colombiaOpenReply.reply), colombiaOpenReply.reply);
  assert.equal(
    /No encontré información confirmada en fuentes abiertas|superó el tiempo límite/i.test(
      colombiaOpenReply.reply
    ),
    false
  );

  // 48b. Herramienta opcional `titan_web_search`: aunque falle o no haya fuentes, no bloquea al agente MCP
  const webSearchToolOutcome = await openChatHub.callTool(
    'titan_web_search',
    { query: 'presidente de Colombia' },
    { message: '¿Quién es el presidente de Colombia?', activeCore: 'charla-natural' }
  );
  assert.equal(webSearchToolOutcome.ok, true);
  assert.ok(/responde directamente|conocimiento general/i.test(webSearchToolOutcome.summary));

  let agentSearchSteps = 0;
  const agentWithOptionalWebTool = await runTitanGeneralChat({
    message: '¿Quién es el presidente actual de Colombia ahora?',
    sessionId: 'open-chat-colombia:2',
    localMcpHub: openChatHub,
    consultRunner: section38ZeroRunner,
    mcpFetchImpl: async () => {
      agentSearchSteps += 1;
      if (agentSearchSteps === 1) {
        return new Response(
          JSON.stringify({
            model: 'llama-3.1-8b-instant',
            usage: { prompt_tokens: 110, completion_tokens: 25 },
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'opt_search_1',
                      type: 'function',
                      function: {
                        name: 'titan_web_search',
                        arguments: JSON.stringify({ query: 'presidente de Colombia' }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          model: 'llama-3.1-8b-instant',
          usage: { prompt_tokens: 140, completion_tokens: 32 },
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'Según mi conocimiento general, Gustavo Petro asumió la presidencia de Colombia en 2022.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });
  assert.equal(agentWithOptionalWebTool.ok, true);
  assert.equal(agentWithOptionalWebTool.fallbackUsed, false);
  assert.equal(
    agentWithOptionalWebTool.toolCallsExecuted?.some((t) => t.toolName === 'titan_web_search' && t.ok),
    true
  );
  assert.ok(/Gustavo Petro/i.test(agentWithOptionalWebTool.reply));

  console.log('48) Cero bloqueo por búsqueda web/timeout de 10s y respuestas abiertas fluidas vía MCP Local OK\n');
}

runTitanConsoleSuite().catch((error) => {
  console.error('Error en la prueba de consola de TITÁN:', error);
  process.exit(1);
});
