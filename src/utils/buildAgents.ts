import type {
  AgentStatus,
  AppIdentityOverride,
  AuditFinding,
  BuildPipelineState,
  CoordinatedAgentsReport,
  ErrorDiagnosisSuggestion,
  GeneratedArtifactFile,
  ProjectAnalysis,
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

function evaluateAgent1(
  analysis: ProjectAnalysis | null,
  identity: AppIdentityOverride | null
): CoordinatedAgentsReport['agent1'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Sin proyecto cargado. Esperando archivo .zip real del usuario.',
      details: [
        'Inicio limpio garantizado: sube tu propio archivo .zip para comenzar.',
        'Soporta lectura directa con progreso en almacenamiento móvil o escritorio.',
      ],
    };
  }

  const effectiveName = identity?.appName.trim() || analysis.projectName;
  const effectiveDesc =
    identity?.description.trim() || analysis.projectDescription;
  const iconSummary = identity?.iconDataUrl
    ? `Ícono personalizado listo (${identity.iconFileName || 'PNG 512×512'} + 5 mipmaps Android).`
    : analysis.existingIconPath
    ? `Ícono detectado en el paquete (${analysis.existingIconPath}); puedes reemplazarlo arriba.`
    : 'Sin ícono personalizado cargado (opcional: sube PNG, JPG o WEBP).';

  return {
    status: 'ready',
    summary: `Origen verificado e identidad lista para "${effectiveName}".`,
    details: [
      `Archivo subido: ${analysis.archiveName} · Origen: ${analysis.sourceOriginLabel}`,
      `Nombre activo: ${effectiveName} · Descripción: ${effectiveDesc.slice(0, 72)}${effectiveDesc.length > 72 ? '…' : ''}`,
      iconSummary,
    ],
  };
}

function evaluateAgent2(
  analysis: ProjectAnalysis | null,
  identity: AppIdentityOverride | null,
  platforms: TargetPlatforms,
  generatedFiles: GeneratedArtifactFile[]
): CoordinatedAgentsReport['agent2'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'En espera de un .zip para auditar dependencias, rutas y configuraciones.',
      findings: [],
    };
  }

  const findings: AuditFinding[] = [];
  const hasPatchedSet = generatedFiles.length > 0;

  // 1. package.json & build script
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

  // 2. Relative base paths (WebView & Electron file://)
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

  // 3. Game / Media assets preservation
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

  // 4. Android / Capacitor checks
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

  // 5. Windows / Electron checks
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

  // 6. Identity & Icon check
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
    summary = `${unresolvedMissing} entrada(s) por completar antes de compilar (el Agente 3 las corregirá automáticamente).`;
  }

  return { status, summary, findings };
}

function evaluateAgent3(
  analysis: ProjectAnalysis | null,
  generatedFiles: GeneratedArtifactFile[],
  lastPatchRunAt: string | null,
  isPatchingPreview: boolean
): CoordinatedAgentsReport['agent3'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Listo para aplicar parches sobre el proyecto cargado.',
      appliedPatches: [],
      lastRunAt: null,
    };
  }

  if (isPatchingPreview) {
    return {
      status: 'running',
      summary: 'Aplicando parches en memoria (metadatos, íconos, rutas y scripts de build)...',
      appliedPatches: [],
      lastRunAt: lastPatchRunAt,
    };
  }

  if (generatedFiles.length > 0) {
    return {
      status: 'fixed',
      summary: `${generatedFiles.length} archivo(s) corregidos o inyectados de forma segura en memoria.`,
      appliedPatches: generatedFiles.map(
        (file) => `${file.path} — ${file.description}`
      ),
      lastRunAt: lastPatchRunAt,
    };
  }

  return {
    status: 'ready',
    summary:
      'Parcheo automático listo. Puedes previsualizar las correcciones ahora o al iniciar la compilación.',
    appliedPatches: [],
    lastRunAt: lastPatchRunAt,
  };
}

function evaluateAgent4(
  pipeline: BuildPipelineState,
  retryCount: number,
  manualLogText: string,
  appliedAutoFixes: string[]
): CoordinatedAgentsReport['agent4'] {
  const canRetry = retryCount < MAX_AUTO_RETRIES;
  const combinedLogs = [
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

  const hasFailure =
    pipeline.phase === 'failed' ||
    (pipeline.phase === 'completed' && pipeline.runConclusion !== 'success') ||
    Boolean(manualLogText.trim());

  if (!hasFailure) {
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
      summary: `Vigilancia activa. Analiza logs de fallo (APK o EXE) y aplica arreglos puntuales (límite: ${MAX_AUTO_RETRIES} reintentos).`,
      diagnoses: [],
      retryCount,
      maxRetries: MAX_AUTO_RETRIES,
      canRetry,
    };
  }

  const diagnoses: ErrorDiagnosisSuggestion[] = [];
  const lower = combinedLogs.toLowerCase();

  if (/duplicate class|kotlin-stdlib/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-kotlin-dup',
      platform: 'android',
      cause: 'Conflicto de clases duplicadas de Kotlin (kotlin-stdlib-jdk7 / jdk8).',
      recommendedFix:
        'Asegurar resolución forzada de kotlin-stdlib:1.8.22 en android/build.gradle y reintentar.',
      canAutoApply: true,
      autoFixAction: 'retry_cloud_build',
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
      applied: appliedAutoFixes.includes('retry_cloud_build'),
    });
  }

  if (/electron-builder|makensis|nsis|electron\.exe|win32|ia32/i.test(combinedLogs)) {
    diagnoses.push({
      id: 'diag-electron-nsis',
      platform: 'windows',
      cause: 'Fallo durante el empaquetado de Electron / instalador NSIS para Windows.',
      recommendedFix:
        'Cambiar a perfil de compatibilidad amplia Windows 7 (Electron 22 LTS) o re-parchear electron/icon.png y reintentar.',
      canAutoApply: true,
      autoFixAction: 'switch_win7_compat',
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
      canAutoApply: false,
    });
  }

  if (diagnoses.length === 0) {
    const failedStepText = pipeline.errorDiagnostics
      .flatMap((d) => d.failedSteps.map((s) => `${d.jobName} → ${s.name}`))
      .slice(0, 3)
      .join('; ');

    diagnoses.push({
      id: 'diag-generic',
      platform: lower.includes('apk') || lower.includes('android') ? 'android' : lower.includes('exe') || lower.includes('windows') ? 'windows' : 'general',
      cause: failedStepText
        ? `Fallo detectado en: ${failedStepText}.`
        : 'Fallo reportado en la compilación remota sin línea específica en el extracto del navegador.',
      recommendedFix:
        'Pega el fragmento de error del log de GitHub abajo para un diagnóstico exacto o fuerza rutas relativas "./" y reintenta.',
      canAutoApply: true,
      autoFixAction: 'force_relative_base',
      applied: appliedAutoFixes.includes('force_relative_base'),
    });
  }

  return {
    status: 'error',
    summary: canRetry
      ? `${diagnoses.length} causa(s) probable(s) identificada(s). Reintentos usados: ${retryCount}/${MAX_AUTO_RETRIES}.`
      : `Límite de reintentos alcanzado (${retryCount}/${MAX_AUTO_RETRIES}) para evitar bucles infinitos. Revisa la causa abajo.`,
    diagnoses,
    retryCount,
    maxRetries: MAX_AUTO_RETRIES,
    canRetry,
  };
}

export function evaluateCoordinatedAgents(
  params: EvaluateAgentsParams
): CoordinatedAgentsReport {
  return {
    agent1: evaluateAgent1(params.analysis, params.identity),
    agent2: evaluateAgent2(
      params.analysis,
      params.identity,
      params.platforms,
      params.generatedFiles
    ),
    agent3: evaluateAgent3(
      params.analysis,
      params.generatedFiles,
      params.lastPatchRunAt ?? null,
      Boolean(params.isPatchingPreview)
    ),
    agent4: evaluateAgent4(
      params.pipeline,
      params.retryCount,
      params.manualLogText ?? '',
      params.appliedAutoFixes ?? []
    ),
  };
}
