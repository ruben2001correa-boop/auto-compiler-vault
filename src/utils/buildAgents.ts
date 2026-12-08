import type {
  AgentStatus,
  AppIdentityOverride,
  AuditFinding,
  BuildPipelineState,
  CoordinatedAgentsReport,
  CrossStageCheckItem,
  ErrorDiagnosisSuggestion,
  GeneratedArtifactFile,
  ProjectAnalysis,
  ResolvedIssueRecord,
  TargetPlatforms,
} from '../types/builder';

export const MAX_AUTO_RETRIES = 2;

export interface EvaluateAgentsParams {
  analysis: ProjectAnalysis | null;
  identity: AppIdentityOverride | null;
  platforms: TargetPlatforms;
  generatedFiles: GeneratedArtifactFile[];
  pipeline: BuildPipelineState;
  retryCount: number;
  manualLogText?: string;
  appliedAutoFixes?: string[];
  lastPatchRunAt?: string | null;
  isPatchingPreview?: boolean;
  hasSourceBlob?: boolean;
  hasGitHubConfig?: boolean;
  zipErrorMessage?: string | null;
  isOutOfSync?: boolean;
  resolvedHistory?: ResolvedIssueRecord[];
}

function hasGeneratedPath(
  generatedFiles: GeneratedArtifactFile[],
  matcher: string | ((path: string) => boolean)
): boolean {
  if (typeof matcher === 'string') {
    return generatedFiles.some((f) => f.path === matcher);
  }
  return generatedFiles.some((f) => matcher(f.path));
}

function isGenericOrUnsafeAppName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/[<>:"/\\|?*]/.test(trimmed)) return true;
  return /^(proyecto|app|mi-app|vite-project|untitled|document)$/i.test(trimmed);
}

function evaluateAgent1(
  analysis: ProjectAnalysis | null,
  identity: AppIdentityOverride | null,
  hasSourceBlob: boolean
): CoordinatedAgentsReport['agent1'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Sin proyecto cargado. Esperando archivo .zip real del usuario.',
      details: [
        'Inicio limpio garantizado: sube tu propio archivo .zip (hasta 1 GB / 1024 MB).',
        'Lectura por fragmentos con respaldo automático de sesión en IndexedDB.',
      ],
    };
  }

  const effectiveName = identity?.appName.trim() || '';
  const effectiveDesc = identity?.description.trim() || '';
  const hasNameIssue = !effectiveName || isGenericOrUnsafeAppName(effectiveName);
  const hasDescIssue = effectiveDesc.length < 8;

  const iconSummary = identity?.iconDataUrl
    ? `Ícono personalizado listo (${identity.iconFileName || 'PNG 512×512'} + 5 mipmaps Android).`
    : analysis.existingIconPath
    ? `Ícono detectado en el paquete (${analysis.existingIconPath}); puedes reemplazarlo arriba.`
    : 'Sin ícono personalizado cargado (opcional: sube PNG, JPG o WEBP).';

  const binarySummary = hasSourceBlob
    ? `Archivo binario activo listo para parchar y compilar (${analysis.archiveName}).`
    : `Sesión recuperada sin Blob binario (${analysis.archiveName}): vuelve a seleccionar el .zip antes de compilar.`;

  const status: AgentStatus = !hasSourceBlob || hasNameIssue || hasDescIssue
    ? 'warning'
    : 'ready';

  return {
    status,
    summary: !hasSourceBlob
      ? `Sesión recuperada para "${effectiveName || analysis.projectName}", falta re-vincular el .zip.`
      : hasNameIssue || hasDescIssue
      ? `Revisa la identidad de "${effectiveName || analysis.projectName}" (nombre o descripción incompleta).`
      : `Origen verificado e identidad lista para "${effectiveName}".`,
    details: [
      `Origen: ${analysis.sourceOriginLabel}`,
      binarySummary,
      `Nombre activo: ${effectiveName || '(vacío)'} · Descripción: ${effectiveDesc ? `${effectiveDesc.slice(0, 68)}${effectiveDesc.length > 68 ? '…' : ''}` : '(vacía)'}`,
      iconSummary,
    ],
  };
}

function evaluateAgent2(
  analysis: ProjectAnalysis | null,
  identity: AppIdentityOverride | null,
  platforms: TargetPlatforms,
  generatedFiles: GeneratedArtifactFile[],
  hasGitHubConfig: boolean
): CoordinatedAgentsReport['agent2'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'En espera de un .zip para auditar dependencias, metadatos, rutas y configuraciones.',
      findings: [],
    };
  }

  const findings: AuditFinding[] = [];
  const hasPatchedSet = generatedFiles.length > 0;

  // 1. Human identity oversights (name / description / icon)
  const currentName = identity?.appName.trim() || '';
  const currentDesc = identity?.description.trim() || '';

  if (!currentName || isGenericOrUnsafeAppName(currentName)) {
    findings.push({
      id: 'incomplete-identity-name',
      target: 'identity',
      severity: 'inconsistent',
      title: !currentName
        ? 'Falta nombre de la aplicación'
        : `Nombre genérico o con símbolos ("${currentName}")`,
      detail: 'Un nombre vacío o con caracteres inválidos afecta strings.xml de Android y el instalador .exe.',
      plannedFix: 'Normalizar nombre limpio a partir del paquete y completar metadatos.',
      resolved: false,
      quickFixAction: 'normalize_identity_defaults',
      quickFixLabel: 'Completar identidad',
    });
  } else if (currentDesc.length < 8) {
    findings.push({
      id: 'incomplete-identity-desc',
      target: 'identity',
      severity: 'inconsistent',
      title: 'Descripción faltante o demasiado corta',
      detail: 'Se usa en package.json, metadata.json y <meta name="description">.',
      plannedFix: 'Completar descripción automática consistente con el nombre de la app.',
      resolved: false,
      quickFixAction: 'normalize_identity_defaults',
      quickFixLabel: 'Completar descripción',
    });
  }

  // 2. package.json & build script
  if (!analysis.hasPackageJson) {
    findings.push({
      id: 'missing-package-json',
      target: 'web',
      severity: 'missing',
      title: 'Falta package.json en la raíz',
      detail: 'El paquete no contiene package.json para instalar herramientas de empaquetado.',
      plannedFix: 'Sintetizar package.json completo según el tipo de proyecto.',
      resolved: hasGeneratedPath(generatedFiles, 'package.json'),
    });
  } else if (!analysis.hasBuildScript && analysis.projectKind !== 'prebuilt-dist') {
    findings.push({
      id: 'missing-build-script',
      target: 'web',
      severity: 'missing',
      title: 'Falta script "build" en package.json',
      detail: 'No se definió "scripts.build" para generar la salida web.',
      plannedFix: analysis.hasViteDependency
        ? 'Inyectar "vite build --base=./" y preservación postbuild de assets.'
        : 'Inyectar script de copia íntegra hacia dist/.',
      resolved: hasGeneratedPath(generatedFiles, 'package.json'),
    });
  } else {
    findings.push({
      id: 'package-json-ok',
      target: 'web',
      severity: 'ok',
      title: 'package.json detectado y válido',
      detail: `Salida configurada en "${analysis.viteOutDir}/".`,
      plannedFix: 'Validar dependencias Capacitor/Electron y script postbuild.',
      resolved: true,
    });
  }

  // 3. Relative base paths (WebView & Electron file://)
  if (analysis.hasViteConfig || analysis.hasIndexHtml) {
    findings.push({
      id: 'relative-base-paths',
      target: 'web',
      severity: 'inconsistent',
      title: 'Rutas base para WebView y Electron',
      detail: 'Las rutas absolutas (/assets/...) fallan al cargarse en APK o file://.',
      plannedFix: "Asegurar base: './' en vite.config y normalizar rutas en index.html.",
      resolved:
        hasPatchedSet ||
        !analysis.viteConfigPath ||
        hasGeneratedPath(generatedFiles, (p) => p.startsWith('vite.config.')),
    });
  }

  // 4. Server code awareness in standalone APK/EXE
  if (analysis.hasServerTs) {
    findings.push({
      id: 'server-ts-standalone-note',
      target: 'web',
      severity: 'inconsistent',
      title: 'Se detectó server.ts/server.js en el proyecto',
      detail: 'En APK y EXE el frontend corre offline en WebView/Electron; rutas /api/* locales no tendrán servidor Node integrado.',
      plannedFix: 'Empaquetar la salida estática completa y verificar que tus endpoints externos usen HTTPS.',
      resolved: hasPatchedSet,
    });
  }

  // 5. Game / Media assets preservation
  if (analysis.assetCount > 0 || analysis.unbundledAssetDirs.length > 0) {
    findings.push({
      id: 'assets-preservation',
      target: 'web',
      severity: 'ok',
      title: `${analysis.assetCount} assets detectados para preservación`,
      detail:
        analysis.unbundledAssetDirs.length > 0
          ? `Carpetas: ${analysis.unbundledAssetDirs.join(', ')}.`
          : 'Recursos multimedia y de datos incluidos en el paquete.',
      plannedFix: 'Inyectar scripts/preserve-game-assets.cjs y noCompress en Android.',
      resolved: hasGeneratedPath(generatedFiles, 'scripts/preserve-game-assets.cjs'),
    });
  }

  // 6. Platform selection check
  if (!platforms.android && !platforms.windows) {
    findings.push({
      id: 'no-target-platforms',
      target: 'pipeline',
      severity: 'missing',
      title: 'Sin plataforma de destino seleccionada',
      detail: 'Ni Android (.apk) ni Windows (.exe) están marcados.',
      plannedFix: 'Activar al menos una plataforma (APK o EXE) antes de parchar o compilar.',
      resolved: false,
      quickFixAction: 'enable_all_platforms',
      quickFixLabel: 'Activar APK + EXE',
    });
  }

  // 7. Android / Capacitor checks
  if (platforms.android) {
    if (!analysis.hasCapacitorConfigJson) {
      findings.push({
        id: 'missing-capacitor-config',
        target: 'android',
        severity: analysis.hasCapacitorConfigTs ? 'inconsistent' : 'missing',
        title: analysis.hasCapacitorConfigTs
          ? 'capacitor.config.ts requiere migración a JSON'
          : 'Falta capacitor.config.json',
        detail: 'Capacitor CLI en CI necesita capacitor.config.json determinista con webDir.',
        plannedFix: `Generar capacitor.config.json (webDir: "${analysis.viteOutDir}") y plugins.`,
        resolved: hasGeneratedPath(generatedFiles, 'capacitor.config.json'),
      });
    } else {
      findings.push({
        id: 'capacitor-config-ok',
        target: 'android',
        severity: 'ok',
        title: 'capacitor.config.json presente',
        detail: 'Se sincronizarán appName, appId y webDir con la identidad actual.',
        plannedFix: 'Validar esquema https y allowMixedContent.',
        resolved: true,
      });
    }

    if (!analysis.hasAndroidFolder) {
      findings.push({
        id: 'missing-android-folder',
        target: 'android',
        severity: 'missing',
        title: 'Carpeta android/ no incluida en el ZIP',
        detail: 'Se generará proyecto nativo Android al momento de compilar.',
        plannedFix:
          'Ejecutar npx cap add android en CI y aplicar scripts/configure-android-game.cjs.',
        resolved: hasGeneratedPath(generatedFiles, 'scripts/configure-android-game.cjs'),
      });
    } else {
      findings.push({
        id: 'android-folder-present',
        target: 'android',
        severity: 'ok',
        title: 'Carpeta android/ detectada',
        detail: 'Se aplicarán permisos, Kotlin stdlib fix, noCompress y strings.xml.',
        plannedFix: 'Parchear AndroidManifest.xml, gradle y assets sincronizados.',
        resolved: hasGeneratedPath(generatedFiles, 'scripts/configure-android-game.cjs'),
      });
    }

    const pkgRaw = analysis.packageJsonRaw || '';
    if (!pkgRaw.includes('@capacitor/android') || !pkgRaw.includes('@capacitor/core')) {
      findings.push({
        id: 'missing-capacitor-deps',
        target: 'android',
        severity: 'missing',
        title: 'Faltan dependencias @capacitor/core o @capacitor/android',
        detail: 'Necesarias para empaquetar WebView nativo en APK.',
        plannedFix: 'Inyectar @capacitor/core, @capacitor/android y @capacitor/cli ^7.6.11.',
        resolved: hasGeneratedPath(generatedFiles, 'package.json'),
      });
    }
  }

  // 8. Windows / Electron checks
  if (platforms.windows) {
    if (!analysis.hasElectronMain) {
      findings.push({
        id: 'missing-electron-main',
        target: 'windows',
        severity: 'missing',
        title: 'Falta electron/main.js y preload.js para EXE',
        detail: 'El paquete no incluye punto de entrada de escritorio ni script electron:build.',
        plannedFix: `Inyectar electron/main.js, preload.js y configuración NSIS (${platforms.windowsTarget === 'win7' ? 'Win7 x64+ia32' : 'Win10/11 x64'}).`,
        resolved: hasGeneratedPath(generatedFiles, 'electron/main.js'),
      });
    } else {
      findings.push({
        id: 'electron-main-present',
        target: 'windows',
        severity: 'ok',
        title: 'Entrada de Electron detectada',
        detail: 'Se actualizará con título personalizado y ruta local hacia index.html.',
        plannedFix: 'Sincronizar electron/main.js, preload.js y build.win.',
        resolved: hasGeneratedPath(generatedFiles, 'electron/main.js'),
      });
    }
  }

  // 9. Icon check
  if (!identity?.iconPng512 && !analysis.existingIconPath) {
    findings.push({
      id: 'missing-custom-icon',
      target: 'identity',
      severity: 'inconsistent',
      title: 'Sin ícono personalizado detectado',
      detail: 'No se encontró icon.png ni ic_launcher.png; se usará el ícono base si no subes uno.',
      plannedFix: 'Opcional: sube un PNG/JPG/WEBP en "Identidad de la Aplicación".',
      resolved: false,
    });
  } else {
    findings.push({
      id: 'identity-icon-ready',
      target: 'identity',
      severity: 'ok',
      title: 'Identidad e ícono verificados',
      detail: identity?.iconPng512
        ? 'Ícono personalizado listo (512×512 web/EXE + 5 densidades mipmap Android).'
        : `Se conservará ícono existente (${analysis.existingIconPath}).`,
      plannedFix: 'Aplicar metadatos e íconos en todos los destinos.',
      resolved: true,
    });
  }

  // 10. Cloud compiler connection check
  if (!hasGitHubConfig) {
    findings.push({
      id: 'missing-github-engine',
      target: 'pipeline',
      severity: 'inconsistent',
      title: 'Falta conectar el repositorio compilador en GitHub',
      detail: 'Puedes exportar el ZIP ensamblado localmente, pero para compilar APK/EXE en la nube necesitas token y repo.',
      plannedFix: 'Configurar PAT y repositorio en "Conectar Motor de Compilación".',
      resolved: false,
      quickFixAction: 'open_github_config',
      quickFixLabel: 'Conectar GitHub',
    });
  }

  const unresolvedMissing = findings.filter(
    (f) => f.severity !== 'ok' && !f.resolved
  ).length;
  const totalMissing = findings.filter((f) => f.severity !== 'ok').length;

  let status: AgentStatus = 'ready';
  let summary = '';
  if (analysis.validationErrors.length > 0) {
    status = 'error';
    summary = `${analysis.validationErrors.length} error(es) estructurales impiden compilar.`;
  } else if (totalMissing === 0) {
    status = 'ready';
    summary = `Auditoría completa (${findings.length} controles en orden).`;
  } else if (unresolvedMissing === 0) {
    status = 'fixed';
    summary = `${totalMissing} entrada(s) faltante(s) o inconsistente(s) ya fueron cubiertas por los parches.`;
  } else {
    status = 'warning';
    summary = `${unresolvedMissing} entrada(s) o configuración(es) por completar antes de compilar.`;
  }

  return { status, summary, findings };
}

function evaluateAgent3(
  analysis: ProjectAnalysis | null,
  generatedFiles: GeneratedArtifactFile[],
  lastPatchRunAt: string | null,
  isPatchingPreview: boolean,
  isOutOfSync: boolean
): CoordinatedAgentsReport['agent3'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Listo para aplicar parches sobre el proyecto cargado.',
      appliedPatches: [],
      lastRunAt: null,
      isOutOfSync: false,
    };
  }

  if (isPatchingPreview) {
    return {
      status: 'running',
      summary: 'Aplicando parches en memoria (metadatos, íconos, rutas y scripts de build)...',
      appliedPatches: [],
      lastRunAt: lastPatchRunAt,
      isOutOfSync: false,
    };
  }

  if (generatedFiles.length > 0 && isOutOfSync) {
    return {
      status: 'warning',
      summary: 'Editaste la identidad o plataformas después del último parcheo. Re-aplica los parches para sincronizar.',
      appliedPatches: generatedFiles.map(
        (file) => `${file.path} — ${file.description}`
      ),
      lastRunAt: lastPatchRunAt,
      isOutOfSync: true,
    };
  }

  if (generatedFiles.length > 0) {
    return {
      status: 'fixed',
      summary: `${generatedFiles.length} archivo(s) corregidos o inyectados de forma segura.`,
      appliedPatches: generatedFiles.map(
        (file) => `${file.path} — ${file.description}`
      ),
      lastRunAt: lastPatchRunAt,
      isOutOfSync: false,
    };
  }

  return {
    status: 'ready',
    summary:
      'Parcheo automático listo. Pulsa "Auditar y corregir paquete ahora" para revisar cada archivo antes de compilar.',
    appliedPatches: [],
    lastRunAt: lastPatchRunAt,
    isOutOfSync: false,
  };
}

function evaluateCrossStageChecks(params: {
  analysis: ProjectAnalysis | null;
  identity: AppIdentityOverride | null;
  platforms: TargetPlatforms;
  generatedFiles: GeneratedArtifactFile[];
  hasSourceBlob: boolean;
  hasGitHubConfig: boolean;
  isOutOfSync: boolean;
}): {
  status: AgentStatus;
  summary: string;
  checks: CrossStageCheckItem[];
} {
  const {
    analysis,
    identity,
    platforms,
    generatedFiles,
    hasSourceBlob,
    hasGitHubConfig,
    isOutOfSync,
  } = params;

  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Esperando carga de proyecto para revisar coherencia entre etapas.',
      checks: [],
    };
  }

  const checks: CrossStageCheckItem[] = [];

  // Stage 1 -> 2: Carga -> Estructura
  if (!hasSourceBlob) {
    checks.push({
      id: 'cross-load-binary',
      stagePair: 'Carga → Estructura',
      status: 'error',
      summary: 'Falta archivo binario .zip tras recarga',
      detail: 'Los metadatos se recuperaron desde IndexedDB, pero debes volver a seleccionar el .zip.',
    });
  } else if (analysis.validationErrors.length > 0) {
    checks.push({
      id: 'cross-load-structure',
      stagePair: 'Carga → Estructura',
      status: 'error',
      summary: `${analysis.validationErrors.length} error(es) bloqueantes en la raíz del .zip`,
      detail: analysis.validationErrors[0],
    });
  } else {
    checks.push({
      id: 'cross-load-structure',
      stagePair: 'Carga → Estructura',
      status: 'ok',
      summary: 'Paquete .zip íntegro y estructura reconocida',
      detail: `${analysis.totalFiles} archivos (${analysis.assetCount} assets) listos en "${analysis.viteOutDir}/".`,
    });
  }

  // Stage 2 -> 3: Identidad -> Parcheo
  const appName = identity?.appName.trim() || '';
  const desc = identity?.description.trim() || '';
  if (!appName || isGenericOrUnsafeAppName(appName) || desc.length < 8) {
    checks.push({
      id: 'cross-identity-coherence',
      stagePair: 'Identidad → Parcheo',
      status: 'warning',
      summary: 'Identidad incompleta o con nombre genérico',
      detail: 'Define un nombre válido y descripción clara para package.json, Android y Electron.',
      fixAction: 'normalize_identity_defaults',
      fixLabel: 'Completar identidad',
    });
  } else {
    checks.push({
      id: 'cross-identity-coherence',
      stagePair: 'Identidad → Parcheo',
      status: 'ok',
      summary: `Identidad lista para inyección ("${appName}")`,
      detail: identity?.iconPng512
        ? 'Nombre, descripción e ícono 512×512 + mipmaps sincronizables.'
        : 'Nombre y descripción válidos listos para inyectar en APK/EXE.',
    });
  }

  // Stage 3 -> 4: Parcheo -> Destinos & Workflow
  const hasPkg = hasGeneratedPath(generatedFiles, 'package.json');
  const hasWorkflow = hasGeneratedPath(generatedFiles, '.github/workflows/build-release.yml');
  const hasAndroidOut = !platforms.android || hasGeneratedPath(generatedFiles, 'capacitor.config.json');
  const hasWindowsOut = !platforms.windows || hasGeneratedPath(generatedFiles, 'electron/main.js');

  if (generatedFiles.length === 0) {
    checks.push({
      id: 'cross-patch-readiness',
      stagePair: 'Parcheo → Pipeline',
      status: 'warning',
      summary: 'Parcheo previo aún no ejecutado',
      detail: 'Ejecuta una auditoría rápida previa para verificar todos los archivos generados antes de subir a GitHub.',
      fixAction: 'reapply_patches',
      fixLabel: 'Parchear ahora',
    });
  } else if (isOutOfSync || !hasPkg || !hasWorkflow || !hasAndroidOut || !hasWindowsOut) {
    checks.push({
      id: 'cross-patch-readiness',
      stagePair: 'Parcheo → Pipeline',
      status: 'warning',
      summary: isOutOfSync
        ? 'Cambios recientes sin reflejar en los parches'
        : 'Faltan archivos de salida para las plataformas elegidas',
      detail: 'Sincroniza nuevamente los parches para que el APK/EXE refleje tu identidad y plataformas actuales.',
      fixAction: 'reapply_patches',
      fixLabel: 'Sincronizar parches',
    });
  } else {
    checks.push({
      id: 'cross-patch-readiness',
      stagePair: 'Parcheo → Pipeline',
      status: 'ok',
      summary: 'Parches sincronizados con identidad y plataformas',
      detail: `${generatedFiles.length} archivos preparados para ${platforms.android && platforms.windows ? 'APK y EXE' : platforms.android ? 'APK' : 'EXE'}.`,
    });
  }

  // Stage 4: Plataformas -> Motor GitHub
  if (!platforms.android && !platforms.windows) {
    checks.push({
      id: 'cross-pipeline-targets',
      stagePair: 'Plataformas → Compilación',
      status: 'error',
      summary: 'Ningún formato de salida activo',
      detail: 'Selecciona Android (.apk), Windows (.exe) o ambos.',
      fixAction: 'enable_all_platforms',
      fixLabel: 'Activar APK + EXE',
    });
  } else if (!hasGitHubConfig) {
    checks.push({
      id: 'cross-pipeline-targets',
      stagePair: 'Plataformas → Compilación',
      status: 'warning',
      summary: 'Motor GitHub Actions sin conectar',
      detail: 'Solo podrás descargar el ZIP ensamblado localmente hasta configurar tu PAT y repositorio.',
      fixAction: 'open_github_config',
      fixLabel: 'Conectar GitHub',
    });
  } else {
    checks.push({
      id: 'cross-pipeline-targets',
      stagePair: 'Plataformas → Compilación',
      status: 'ok',
      summary: 'Pipeline listo para compilar en la nube',
      detail: 'Destinos, repositorio GitHub y workflow validados de extremo a extremo.',
    });
  }

  const hasError = checks.some((c) => c.status === 'error');
  const hasWarning = checks.some((c) => c.status === 'warning');
  const status: AgentStatus = hasError ? 'error' : hasWarning ? 'warning' : 'ready';
  const okCount = checks.filter((c) => c.status === 'ok').length;

  const summary = hasError
    ? 'Se detectaron bloqueos transversales entre etapas que impiden compilar.'
    : hasWarning
    ? `${okCount}/${checks.length} cruces entre etapas en orden; revisa los ajustes sugeridos.`
    : `Coherencia verificada en las ${checks.length} transiciones de carga, identidad, parcheo y build.`;

  return { status, summary, checks };
}

function evaluateAgent4(
  analysis: ProjectAnalysis | null,
  pipeline: BuildPipelineState,
  retryCount: number,
  manualLogText: string,
  appliedAutoFixes: string[],
  zipErrorMessage: string | null
): CoordinatedAgentsReport['agent4'] {
  const canRetry = retryCount < MAX_AUTO_RETRIES;
  const validationErrors = analysis?.validationErrors ?? [];

  const combinedLogs = [
    zipErrorMessage || '',
    ...validationErrors,
    pipeline.errorMessage || '',
    ...pipeline.errorDiagnostics.flatMap((d) => [
      d.jobName,
      d.jobConclusion,
      d.logExcerpt || '',
      d.logErrorNote || '',
      ...d.failedSteps.map((s) => `Paso ${s.number}: ${s.name} (${s.conclusion || ''})`),
    ]),
    manualLogText || '',
  ]
    .join('\n')
    .trim();

  const hasBuildFailure =
    pipeline.phase === 'failed' ||
    (pipeline.phase === 'completed' && pipeline.runConclusion !== 'success');

  const hasAnyError =
    Boolean(zipErrorMessage) ||
    validationErrors.length > 0 ||
    hasBuildFailure ||
    Boolean(manualLogText.trim());

  if (!hasAnyError) {
    if (pipeline.phase === 'completed' && pipeline.runConclusion === 'success') {
      return {
        status: 'ready',
        summary: 'Compilación completada sin errores detectados.',
        diagnoses: [],
        retryCount,
        maxRetries: MAX_AUTO_RETRIES,
        canRetry,
      };
    }

    return {
      status: 'idle',
      summary: `Vigilancia activa sobre carga ZIP, validaciones y logs de fallo APK/EXE (límite: ${MAX_AUTO_RETRIES} reintentos).`,
      diagnoses: [],
      retryCount,
      maxRetries: MAX_AUTO_RETRIES,
      canRetry,
    };
  }

  const diagnoses: ErrorDiagnosisSuggestion[] = [];
  const lower = combinedLogs.toLowerCase();

  // A. ZIP / Mobile Upload diagnostics
  if (zipErrorMessage) {
    if (/excede el límite máximo|1 gb/i.test(zipErrorMessage)) {
      diagnoses.push({
        id: 'diag-zip-limit',
        platform: 'upload',
        cause: 'El paquete supera el máximo soportado de 1 GB (1024 MB).',
        recommendedFix:
          'Excluye node_modules/, .git/, android/app/build/ o dist/ antes de comprimir y vuelve a subirlo.',
        canAutoApply: false,
      });
    } else if (/InvalidZipSignature|MissingEOCD|InvalidCentralDirectory|EmptyFile/i.test(zipErrorMessage)) {
      diagnoses.push({
        id: 'diag-zip-corrupt',
        platform: 'upload',
        cause: 'Archivo inválido, vacío o con directorio ZIP truncado.',
        recommendedFix:
          'Verifica que sea un .zip real completo en Descargas locales (no un acceso directo en la nube) y vuelve a comprimirlo si está truncado.',
        canAutoApply: false,
      });
    } else if (/memoria|oom|rangeerror|quota/i.test(zipErrorMessage)) {
      diagnoses.push({
        id: 'diag-zip-memory',
        platform: 'upload',
        cause: 'Limitación de memoria RAM del navegador móvil durante la lectura.',
        recommendedFix:
          'Cierra otras pestañas y asegúrate de no incluir node_modules/ dentro del .zip para mantener ligera la lectura por fragmentos.',
        canAutoApply: false,
      });
    } else {
      diagnoses.push({
        id: 'diag-zip-generic',
        platform: 'upload',
        cause: `Fallo al leer el paquete: ${zipErrorMessage}`,
        recommendedFix:
          'Selecciona nuevamente el archivo .zip desde almacenamiento interno del dispositivo.',
        canAutoApply: false,
      });
    }
  }

  // B. Structural validation diagnostics
  if (validationErrors.length > 0) {
    for (const valErr of validationErrors) {
      if (/package\.json contiene json inválido/i.test(valErr)) {
        diagnoses.push({
          id: 'diag-val-pkg-json',
          platform: 'validation',
          cause: 'Error de sintaxis en package.json dentro del .zip.',
          recommendedFix:
            'Corrige comas finales o comillas en package.json (puedes validarlo en un editor JSON) y vuelve a subir el .zip.',
          canAutoApply: false,
        });
      } else {
        diagnoses.push({
          id: `diag-val-${diagnoses.length}`,
          platform: 'validation',
          cause: `Validación estructural fallida: ${valErr}`,
          recommendedFix:
            'Asegúrate de comprimir la carpeta raíz del proyecto (donde están package.json o index.html) y no una carpeta vacía o anidada sin punto de entrada.',
          canAutoApply: false,
        });
      }
    }
  }

  // C. Remote / CI Build diagnostics
  if (/duplicate class|kotlin-stdlib/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-kotlin-dup',
      platform: 'android',
      cause: 'Conflicto de clases duplicadas de Kotlin (kotlin-stdlib-jdk7 / jdk8).',
      recommendedFix:
        'Asegurar resolución forzada de kotlin-stdlib:1.8.22 en android/build.gradle y reintentar.',
      canAutoApply: true,
      autoFixAction: 'retry_cloud_build',
      actionLabel: 'Aplicar arreglo y reintentar',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('retry_cloud_build'),
    });
  }

  if (
    /could not find the web assets directory|enoent.*index\.html|err_file_not_found|vite\.config/i.test(
      combinedLogs
    )
  ) {
    diagnoses.push({
      id: 'diag-webdir-base',
      platform: 'general',
      cause: 'Ruta de salida web (webDir) o base relativa desincronizada al compilar.',
      recommendedFix:
        'Forzar normalización de rutas relativas "./" en HTML/Vite, regenerar capacitor.config.json y reintentar.',
      canAutoApply: true,
      autoFixAction: 'force_relative_base',
      actionLabel: 'Forzar rutas ./ y reintentar',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('force_relative_base'),
    });
  }

  if (/outofmemoryerror|java heap space|metaspace|gc overhead/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-gradle-oom',
      platform: 'android',
      cause: 'Gradle se quedó sin memoria heap al procesar recursos grandes.',
      recommendedFix:
        'Re-ejecutar Gradle con -Xmx3072m y --no-daemon reforzados en gradle.properties.',
      canAutoApply: true,
      autoFixAction: 'retry_cloud_build',
      actionLabel: 'Reintentar con Gradle reforzado',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('retry_cloud_build'),
    });
  }

  if (/electron-builder|makensis|nsis|electron\.exe|win32|ia32/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-electron-nsis',
      platform: 'windows',
      cause: 'Fallo durante el empaquetado de Electron / instalador NSIS para Windows.',
      recommendedFix:
        'Cambiar a perfil de compatibilidad amplia Windows 7 (Electron 22 LTS) y reintentar.',
      canAutoApply: true,
      autoFixAction: 'switch_win7_compat',
      actionLabel: 'Cambiar a Win7 LTS y reintentar',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('switch_win7_compat'),
    });
  }

  if (/apptheme\.noactionbar|screenorientation|androidmanifest\.xml|manifest merger/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-android-manifest',
      platform: 'android',
      cause: 'Inconsistencia en atributos de AndroidManifest.xml (tema o screenOrientation).',
      recommendedFix:
        'Desactivar tema NoActionBar forzado / usar orientación libre y reintentar compilación.',
      canAutoApply: true,
      autoFixAction: 'ensure_android_no_fullscreen',
      actionLabel: 'Ajustar tema Android y reintentar',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('ensure_android_no_fullscreen'),
    });
  }

  if (
    /eresolve|npm err!|cannot find module|syntaxerror|error ts\d+|typeerror/i.test(
      combinedLogs
    )
  ) {
    diagnoses.push({
      id: 'diag-npm-ts',
      platform: 'general',
      cause: 'Error de dependencias npm o compilación TypeScript/Vite en el código fuente del .zip.',
      recommendedFix:
        'Revisa el error exacto reportado en el log (dependencia faltante o error de sintaxis/TS en el proyecto fuente) antes de reintentar.',
      canAutoApply: false,
    });
  }

  if (/http 401|http 403|http 404|http 422|permisos insuficientes|token de github/i.test(lower)) {
    diagnoses.push({
      id: 'diag-github-auth',
      platform: 'general',
      cause: 'Error de autenticación, permisos (scopes repo/workflow) o rama en la API de GitHub.',
      recommendedFix:
        'Abre "Conectar Motor de Compilación" y verifica tu token PAT y repositorio compilador.',
      canAutoApply: true,
      autoFixAction: 'open_github_config',
      actionLabel: 'Revisar conexión GitHub',
      requiresRetryBudget: false,
    });
  }

  if (diagnoses.length === 0 && (hasBuildFailure || Boolean(manualLogText.trim()))) {
    const failedStepText = pipeline.errorDiagnostics
      .flatMap((d) => d.failedSteps.map((s) => `${d.jobName} → ${s.name}`))
      .slice(0, 3)
      .join('; ');

    diagnoses.push({
      id: 'diag-generic',
      platform: lower.includes('apk') || lower.includes('android')
        ? 'android'
        : lower.includes('exe') || lower.includes('windows')
        ? 'windows'
        : 'general',
      cause: failedStepText
        ? `Fallo detectado en: ${failedStepText}.`
        : 'Fallo reportado en la compilación remota sin línea específica en el extracto del navegador.',
      recommendedFix:
        'Pega el fragmento de error del log de GitHub abajo para un diagnóstico exacto o fuerza rutas relativas "./" y reintenta.',
      canAutoApply: true,
      autoFixAction: 'force_relative_base',
      actionLabel: 'Forzar rutas ./ y reintentar',
      requiresRetryBudget: true,
      applied: appliedAutoFixes.includes('force_relative_base'),
    });
  }

  return {
    status: 'error',
    summary: canRetry
      ? `${diagnoses.length} problema(s) diagnosticado(s). Reintentos de compilación: ${retryCount}/${MAX_AUTO_RETRIES}.`
      : `Límite de reintentos alcanzado (${retryCount}/${MAX_AUTO_RETRIES}) para evitar bucles infinitos. Revisa las causas detectadas.`,
    diagnoses,
    retryCount,
    maxRetries: MAX_AUTO_RETRIES,
    canRetry,
  };
}

export function evaluateCoordinatedAgents(
  params: EvaluateAgentsParams
): CoordinatedAgentsReport {
  const hasSourceBlob = params.hasSourceBlob ?? true;
  const hasGitHubConfig = params.hasGitHubConfig ?? true;
  const isOutOfSync = params.isOutOfSync ?? false;

  const crossStage = evaluateCrossStageChecks({
    analysis: params.analysis,
    identity: params.identity,
    platforms: params.platforms,
    generatedFiles: params.generatedFiles,
    hasSourceBlob,
    hasGitHubConfig,
    isOutOfSync,
  });

  return {
    agent1: evaluateAgent1(params.analysis, params.identity, hasSourceBlob),
    agent2: evaluateAgent2(
      params.analysis,
      params.identity,
      params.platforms,
      params.generatedFiles,
      hasGitHubConfig
    ),
    agent3: evaluateAgent3(
      params.analysis,
      params.generatedFiles,
      params.lastPatchRunAt ?? null,
      Boolean(params.isPatchingPreview),
      isOutOfSync
    ),
    agent4: evaluateAgent4(
      params.analysis,
      params.pipeline,
      params.retryCount,
      params.manualLogText ?? '',
      params.appliedAutoFixes ?? [],
      params.zipErrorMessage ?? null
    ),
    crossStageStatus: crossStage.status,
    crossStageSummary: crossStage.summary,
    crossStageChecks: crossStage.checks,
    resolvedHistory: params.resolvedHistory ?? [],
  };
}
