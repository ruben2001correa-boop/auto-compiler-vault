import { computeMultiplayerPatchPlan } from './networkAuditor';
import {
  buildUniqueApkFileName,
  type RepoSigningSecretStatus,
} from './githubCompiler';
import type {
  AgentCorrectedTarget,
  AgentStatus,
  AppIdentityOverride,
  AuditFinding,
  BuildPipelineState,
  CoordinatedAgentsReport,
  CrossStageCheckItem,
  ErrorDiagnosisSuggestion,
  GeneratedArtifactFile,
  MultiplayerAuditConfig,
  PreventionAppliedItem,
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
  signingSecretStatus?: RepoSigningSecretStatus;
  zipErrorMessage?: string | null;
  isOutOfSync?: boolean;
  resolvedHistory?: ResolvedIssueRecord[];
  gradleMemoryBoost?: boolean;
  useLegacyNpmPeerDeps?: boolean;
  forceRelativeBase?: boolean;
  hardenAndroidSdkJava?: boolean;
  multiplayerConfig?: MultiplayerAuditConfig | null;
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
  generatedFiles: GeneratedArtifactFile[],
  hasSourceBlob: boolean
): CoordinatedAgentsReport['agent1'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Sin proyecto cargado. Esperando archivo .zip real del usuario.',
      details: [
        'Inicio limpio garantizado: sube tu propio archivo .zip (hasta 1 GB / 1024 MB).',
        'Lectura por fragmentos con estado activo visible y respaldo en IndexedDB.',
      ],
      correctedTargets: [],
    };
  }

  const effectiveName = identity?.appName.trim() || '';
  const effectiveDesc = identity?.description.trim() || '';
  const effectiveAppId = (identity?.appId ?? analysis.existingAppId ?? '').trim();
  const effectiveVersionName = (identity?.versionName ?? analysis.projectVersion ?? '1.0.0').trim() || '1.0.0';
  const effectiveVersionCode = Math.max(
    1,
    Math.floor(Number(identity?.versionCode ?? analysis.existingVersionCode ?? 1) || 1)
  );
  const hasNameIssue = !effectiveName || isGenericOrUnsafeAppName(effectiveName);
  const hasDescIssue = effectiveDesc.length < 8;

  const iconSummary = identity?.iconDataUrl
    ? `Ícono sin recortes listo (${identity.iconFileName || 'PNG 512×512'} + mipmaps legacy + adaptive foreground safe zone 62%).`
    : analysis.existingIconPath
    ? `Ícono detectado en el paquete (${analysis.existingIconPath}); puedes reemplazarlo arriba.`
    : 'Sin ícono personalizado cargado (opcional: sube PNG, JPG o WEBP).';

  const binarySummary = hasSourceBlob
    ? `Archivo binario activo listo para parchar y compilar (${analysis.archiveName}).`
    : `Sesión recuperada sin Blob binario (${analysis.archiveName}): vuelve a seleccionar el .zip antes de compilar.`;

  const correctedTargets: AgentCorrectedTarget[] = [];
  const identityTargets = [
    'package.json',
    'metadata.json',
    'index.html',
    `${analysis.viteOutDir || 'dist'}/index.html`,
    'public/icon.png',
    'android/version.properties',
    'android/app/src/main/res/values/strings.xml',
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  ];
  for (const f of generatedFiles) {
    if (identityTargets.includes(f.path)) {
      correctedTargets.push({ file: f.path, change: f.description });
    }
  }

  const status: AgentStatus = !hasSourceBlob || hasNameIssue || hasDescIssue
    ? 'warning'
    : correctedTargets.length > 0
    ? 'fixed'
    : 'ready';

  return {
    status,
    summary: !hasSourceBlob
      ? `Sesión recuperada para "${effectiveName || analysis.projectName}", falta re-vincular el .zip.`
      : hasNameIssue || hasDescIssue
      ? `Revisa la identidad de "${effectiveName || analysis.projectName}" (nombre o descripción incompleta).`
      : correctedTargets.length > 0
      ? `Identidad inyectada en ${correctedTargets.length} archivo(s) para "${effectiveName}".`
      : `Origen verificado e identidad lista para "${effectiveName}".`,
    details: [
      `Origen: ${analysis.sourceOriginLabel}`,
      binarySummary,
      `Nombre activo: ${effectiveName || '(vacío)'} · ID Android: ${effectiveAppId || '(automático)'} · Versión: v${effectiveVersionName} (build ${effectiveVersionCode})`,
      iconSummary,
    ],
    correctedTargets,
  };
}

function evaluateAgent2(
  analysis: ProjectAnalysis | null,
  identity: AppIdentityOverride | null,
  platforms: TargetPlatforms,
  generatedFiles: GeneratedArtifactFile[],
  hasGitHubConfig: boolean,
  multiplayerConfig: MultiplayerAuditConfig | null,
  signingSecretStatus: RepoSigningSecretStatus = 'unknown'
): CoordinatedAgentsReport['agent2'] {
  if (!analysis) {
    return {
      status: 'idle',
      summary: 'En espera de un .zip para auditar dependencias, metadatos, rutas y configuraciones.',
      findings: [],
      correctedTargets: [],
    };
  }

  const findings: AuditFinding[] = [];
  const hasPatchedSet = generatedFiles.length > 0;

  // 1. Human identity oversights (name / description / appId / version)
  const currentName = identity?.appName.trim() || '';
  const currentDesc = identity?.description.trim() || '';
  const currentAppId = (identity?.appId ?? analysis.existingAppId ?? '').trim();
  const currentVersionName = (identity?.versionName ?? analysis.projectVersion ?? '1.0.0').trim();
  const currentVersionCode = Number(identity?.versionCode ?? analysis.existingVersionCode ?? 1);
  const isAppIdValid =
    !currentAppId ||
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(currentAppId);
  const isGenericTemplateAppId =
    /^(com\.example\.|io\.ionic\.starter$|com\.capacitorjs\.|com\.getcapacitor\.)/i.test(
      currentAppId
    );
  const hasLocalKeystoreInZip = analysis.allFiles.some((f) =>
    /^(android\/keystore\.properties|.*\.(jks|keystore))$/i.test(f.path)
  );
  const expectedApkName = buildUniqueApkFileName({
    appName: currentName || analysis.projectName,
    versionName: currentVersionName || '1.0.0',
    versionCode: Math.max(1, Math.floor(currentVersionCode || 1)),
    buildType:
      hasLocalKeystoreInZip || signingSecretStatus === 'configured'
        ? 'release'
        : 'debug',
  });

  if (!currentName || isGenericOrUnsafeAppName(currentName)) {
    findings.push({
      id: 'incomplete-identity-name',
      target: 'identity',
      severity: 'inconsistent',
      title: !currentName
        ? 'Falta nombre de la aplicación'
        : `Nombre genérico o con símbolos ("${currentName}")`,
      detail: 'Un nombre vacío o con caracteres inválidos afecta strings.xml de Android, el nombre único del APK y el instalador .exe.',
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

  if (
    platforms.android &&
    (!isAppIdValid ||
      isGenericTemplateAppId ||
      !Number.isFinite(currentVersionCode) ||
      currentVersionCode < 1)
  ) {
    findings.push({
      id: 'invalid-android-package-version',
      target: 'android',
      severity: 'inconsistent',
      title: !isAppIdValid
        ? `applicationId inválido ("${currentAppId}")`
        : isGenericTemplateAppId
        ? `applicationId de plantilla genérico ("${currentAppId}")`
        : 'versionCode Android inválido',
      detail: 'Usa un applicationId propio en formato dominio inverso en minúsculas y versionCode entero ascendente >= 1 para evitar colisiones entre proyectos y permitir actualizaciones sin desinstalar.',
      plannedFix: 'Normalizar applicationId único y fijar versionName/versionCode en android/version.properties y Gradle.',
      resolved: false,
      quickFixAction: 'normalize_identity_defaults',
      quickFixLabel: 'Asignar ID único',
    });
  } else if (platforms.android) {
    findings.push({
      id: 'android-unique-apk-update-ready',
      target: 'android',
      severity: 'ok',
      title: `APK único: ${expectedApkName}`,
      detail: `applicationId aislado (${currentAppId || 'automático'}), versionCode=${Math.max(1, Math.floor(currentVersionCode || 1))} ascendente y renombrado automático en Gradle/workflows (nunca solo app-debug.apk).`,
      plannedFix: 'Sincronizar android/version.properties, android/app/build.gradle y workflow APK.',
      resolved: true,
    });

    if (hasGitHubConfig && !hasLocalKeystoreInZip && signingSecretStatus === 'missing') {
      findings.push({
        id: 'missing-persistent-keystore',
        target: 'android',
        severity: 'inconsistent',
        title: 'Firma persistente ANDROID_KEYSTORE_BASE64 no detectada en Secrets del repo',
        detail:
          'Los workflows sobre main/master guardan keystore en caché, pero en compilaciones por ramas nuevas (build/*) sin ANDROID_KEYSTORE_BASE64 ni keystore.properties cada build firmará con clave distinta y Android pedirá desinstalar la versión previa.',
        plannedFix:
          'Añade ANDROID_KEYSTORE_BASE64 (+ ANDROID_KEYSTORE_PASSWORD / ALIAS) en Settings → Secrets del repositorio compilador o ejecuta npm run android:keystore.',
        resolved: false,
      });
    } else if (hasLocalKeystoreInZip || signingSecretStatus === 'configured') {
      findings.push({
        id: 'android-persistent-signing-ready',
        target: 'android',
        severity: 'ok',
        title:
          signingSecretStatus === 'configured'
            ? 'Firma persistente activa (ANDROID_KEYSTORE_BASE64 en Secrets)'
            : 'Keystore local detectado en el proyecto ZIP',
        detail:
          'Todas las compilaciones release compartirán la misma firma y applicationId para actualizar sobre versiones previas sin desinstalar.',
        plannedFix: 'Usar signingConfigs.release y assembleRelease automáticamente.',
        resolved: true,
      });
    }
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
      quickFixAction: 'reapply_patches',
      quickFixLabel: 'Crear package.json',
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
      quickFixAction: 'reapply_patches',
      quickFixLabel: 'Inyectar script build',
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
      quickFixAction: 'reapply_patches',
      quickFixLabel: 'Normalizar rutas ./',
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
        quickFixAction: 'reapply_patches',
        quickFixLabel: 'Generar capacitor.config.json',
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
        quickFixAction: 'reapply_patches',
        quickFixLabel: 'Preparar script Android',
      });
    } else {
      findings.push({
        id: 'android-folder-present',
        target: 'android',
        severity: 'ok',
        title: 'Carpeta android/ detectada',
        detail: 'Se aplicarán permisos, Kotlin stdlib fix, gradle.properties, noCompress y strings.xml.',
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
        quickFixAction: 'reapply_patches',
        quickFixLabel: 'Inyectar Capacitor',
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
        quickFixAction: 'reapply_patches',
        quickFixLabel: 'Generar Electron',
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
      plannedFix: 'Opcional: sube un PNG/JPG/WEBP en "Identidad de la Aplicación" para cuadrarlo sin recortes.',
      resolved: false,
    });
  } else {
    findings.push({
      id: 'identity-icon-ready',
      target: 'identity',
      severity: 'ok',
      title: 'Ícono cuadrado sin recortes (Adaptive Safe Zone)',
      detail: identity?.iconPng512
        ? 'Ícono cuadrado con relación de aspecto preservada: 512×512 + mipmaps legacy + adaptive foreground safe zone 62%.'
        : `Se conservará ícono existente (${analysis.existingIconPath}).`,
      plannedFix: 'Aplicar metadatos e íconos adaptativos en todos los destinos.',
      resolved: true,
    });
  }

  // 10. Multiplayer URL, TITÁN-free check & local fallback gate
  const titanRefs = analysis.networkScan?.detectedTitanRefs ?? [];
  if (titanRefs.length > 0) {
    const pkgCleaned = Boolean(multiplayerConfig?.approvedForBuild) && hasGeneratedPath(generatedFiles, 'package.json');
    findings.push({
      id: 'titan-refs-detected',
      target: 'web',
      severity: 'inconsistent',
      title: `Se detectaron ${titanRefs.length} referencia(s) a TITÁN en el paquete`,
      detail: `Archivos/paquetes con mención a TITÁN: ${titanRefs.slice(0, 3).join(', ')}. AutoBuilder opera 100% sin TITÁN ni servidores pesados.`,
      plannedFix: 'Limpiar dependencias TITÁN en package.json al aprobar la configuración ligera (P2P / JSON / Local).',
      resolved: pkgCleaned,
      quickFixAction: 'audit_multiplayer_network',
      quickFixLabel: 'Auditar red sin TITÁN',
    });
  }

  if (multiplayerConfig?.enabled || analysis.networkScan?.hasMultiplayerSignals) {
    const publicAudit = multiplayerConfig?.publicUrlAudit ?? null;
    const isApproved = Boolean(multiplayerConfig?.approvedForBuild);
    const strictPlan = computeMultiplayerPatchPlan(analysis, multiplayerConfig);
    const neededReady =
      (!strictPlan.needsNetworkGuard ||
        hasGeneratedPath(generatedFiles, 'public/autobuilder-network-guard.js')) &&
      (!strictPlan.needsManagerModule ||
        hasGeneratedPath(generatedFiles, 'public/autobuilder-multiplayer-manager.js'));

    if (multiplayerConfig?.publicUrlInput.trim() && !publicAudit) {
      findings.push({
        id: 'multiplayer-url-unaudited',
        target: 'web',
        severity: 'inconsistent',
        title: 'URL pública sin auditar para multijugador',
        detail: `Se detectó "${multiplayerConfig.publicUrlInput.trim()}". Debe verificarse Content-Type/HTTP antes de asumir que es endpoint de salas.`,
        plannedFix: 'Auditar URL pública, verificar canal WebRTC/JSON o elegir Un Jugador (Local).',
        resolved: isApproved,
        quickFixAction: 'audit_multiplayer_network',
        quickFixLabel: 'Auditar URL pública',
      });
    } else if (publicAudit?.isHtmlResponse) {
      findings.push({
        id: 'multiplayer-url-html-ui',
        target: 'web',
        severity: isApproved ? 'ok' : 'inconsistent',
        title: 'URL de interfaz/web — no apta como endpoint directo de salas',
        detail: `La URL ${publicAudit.url} respondió HTML (HTTP ${publicAudit.httpStatus ?? '?'}); se bloquea JSON.parse() sobre HTML.`,
        plannedFix: 'Usar canal específico WebRTC/PeerJS, JSON/WebSocket verificado o Un Jugador (Local) con respaldo automático.',
        resolved: isApproved,
        quickFixAction: 'audit_multiplayer_network',
        quickFixLabel: isApproved ? 'Ver resumen de red' : 'Elegir canal y aprobar',
      });
    }

    const targetsList = strictPlan.toCreateOrModify.map((item) => item.target).join(', ');
    const intactCount = strictPlan.keptIntact.length;

    findings.push({
      id: 'multiplayer-approval-gate',
      target: platforms.android ? 'android' : 'pipeline',
      severity: isApproved ? 'ok' : 'missing',
      title: isApproved
        ? `Red/multijugador aprobada (${multiplayerConfig?.selectedMode ?? 'single-player-local'}) + respaldo local`
        : 'Aprobación explícita pendiente para conexión de red/multijugador',
      detail:
        strictPlan.toCreateOrModify.length === 0
          ? `Todo lo necesario ya existe en el paquete (${intactCount} componente(s) intactos). No se sobrescribirá ningún módulo existente.`
          : isApproved
          ? `Solo se generan/ajustan: ${targetsList}. Se dejan intactos ${intactCount} componente(s) existentes.`
          : `Necesario tocar/crear: ${targetsList} (se dejan intactos ${intactCount} módulo(s) ya listos). Revisa y aprueba antes de inyectar o compilar APK.`,
      plannedFix: 'Revisar plan estricto (qué se crea/toca vs qué queda intacto) y aprobar antes de compilar.',
      resolved: isApproved && (!hasPatchedSet || neededReady),
      quickFixAction: 'audit_multiplayer_network',
      quickFixLabel: isApproved ? 'Ver plan aprobado' : 'Revisar y aprobar',
    });
  }

  // 11. Cloud compiler connection check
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

  const missingEntryFiles = new Set([
    'package.json',
    'capacitor.config.json',
    'capacitor.plugins.json',
    'android/version.properties',
    'public/autobuilder-network.json',
    'public/autobuilder-network-guard.js',
    'public/autobuilder-multiplayer-manager.js',
    'electron/main.js',
    'electron/preload.js',
    'scripts/preserve-game-assets.cjs',
    'scripts/configure-android-game.cjs',
    '.github/workflows/build-release.yml',
    '.github/workflows/build-apk.yml',
    '.github/workflows/build-exe.yml',
  ]);
  const correctedTargets: AgentCorrectedTarget[] = generatedFiles
    .filter((f) => missingEntryFiles.has(f.path))
    .map((f) => ({ file: f.path, change: f.description }));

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
    summary = `${totalMissing} entrada(s) faltante(s) o inconsistente(s) ya fueron completadas en los parches.`;
  } else {
    status = 'warning';
    summary = `${unresolvedMissing} entrada(s) o configuración(es) por completar antes de compilar.`;
  }

  return { status, summary, findings, correctedTargets };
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
      correctedTargets: [],
      lastRunAt: null,
      isOutOfSync: false,
    };
  }

  if (isPatchingPreview) {
    return {
      status: 'running',
      summary: 'Aplicando parches reales en memoria (Gradle, workflows, rutas, Electron e íconos)...',
      appliedPatches: [],
      correctedTargets: [],
      lastRunAt: lastPatchRunAt,
      isOutOfSync: false,
    };
  }

  const correctedTargets: AgentCorrectedTarget[] = generatedFiles.map((file) => ({
    file: file.path,
    change: file.description,
  }));

  if (generatedFiles.length > 0 && isOutOfSync) {
    return {
      status: 'warning',
      summary: 'Editaste la identidad, plataformas o ajustes después del último parcheo. Re-aplica los parches para sincronizar.',
      appliedPatches: generatedFiles.map(
        (file) => `${file.path} — ${file.description}`
      ),
      correctedTargets,
      lastRunAt: lastPatchRunAt,
      isOutOfSync: true,
    };
  }

  if (generatedFiles.length > 0) {
    return {
      status: 'fixed',
      summary: `${generatedFiles.length} archivo(s) de proyecto, Gradle y workflows corregidos.`,
      appliedPatches: generatedFiles.map(
        (file) => `${file.path} — ${file.description}`
      ),
      correctedTargets,
      lastRunAt: lastPatchRunAt,
      isOutOfSync: false,
    };
  }

  return {
    status: 'ready',
    summary:
      'Parcheo automático listo. Pulsa "Auditar y corregir paquete ahora" para aplicar y ver cada archivo corregido.',
    appliedPatches: [],
    correctedTargets: [],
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
  multiplayerConfig: MultiplayerAuditConfig | null;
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
    multiplayerConfig,
  } = params;

  if (!analysis) {
    return {
      status: 'idle',
      summary: 'Esperando carga de proyecto para revisar coherencia entre etapas.',
      checks: [],
    };
  }

  const checks: CrossStageCheckItem[] = [];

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

  const appName = identity?.appName.trim() || '';
  const desc = identity?.description.trim() || '';
  const appId = (identity?.appId ?? analysis.existingAppId ?? '').trim();
  const verName = (identity?.versionName ?? analysis.projectVersion ?? '1.0.0').trim() || '1.0.0';
  const verCode = Math.max(1, Math.floor(Number(identity?.versionCode ?? analysis.existingVersionCode ?? 1) || 1));
  const validAppId = !appId || /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(appId);

  if (!appName || isGenericOrUnsafeAppName(appName) || desc.length < 8 || !validAppId) {
    checks.push({
      id: 'cross-identity-coherence',
      stagePair: 'Identidad → Parcheo',
      status: 'warning',
      summary: !validAppId
        ? `applicationId inválido ("${appId}")`
        : 'Identidad incompleta o con nombre genérico',
      detail: 'Define un nombre válido, ID Android único (dominio inverso) y descripción clara para package.json, APK y Electron.',
      fixAction: 'normalize_identity_defaults',
      fixLabel: 'Completar identidad',
    });
  } else {
    checks.push({
      id: 'cross-identity-coherence',
      stagePair: 'Identidad → Parcheo',
      status: 'ok',
      summary: `Identidad lista para inyección ("${appName}" · v${verName} b${verCode})`,
      detail: identity?.iconPng512
        ? `Nombre, ${appId || 'applicationId automático'}, versión e ícono cuadrado adaptive safe zone sincronizables.`
        : `Nombre, ${appId || 'applicationId automático'} y versión listos para inyectar en APK único/EXE.`,
    });
  }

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
      detail: 'Ejecuta el parcheo para completar entradas faltantes y generar workflows antes de compilar.',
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
      detail: 'Sincroniza nuevamente los parches para que el APK/EXE y workflows reflejen los ajustes actuales.',
      fixAction: 'reapply_patches',
      fixLabel: 'Sincronizar parches',
    });
  } else {
    checks.push({
      id: 'cross-patch-readiness',
      stagePair: 'Parcheo → Pipeline',
      status: 'ok',
      summary: 'Parches y workflows sincronizados',
      detail: `${generatedFiles.length} archivos preparados para ${platforms.android && platforms.windows ? 'APK y EXE' : platforms.android ? 'APK' : 'EXE'}.`,
    });
  }

  if (multiplayerConfig?.enabled || analysis.networkScan?.hasMultiplayerSignals) {
    if (platforms.android && !multiplayerConfig?.approvedForBuild) {
      checks.push({
        id: 'cross-network-apk-gate',
        stagePair: 'Red → Compilación',
        status: 'warning',
        summary: 'Aprobación explícita pendiente para red/multijugador antes de APK',
        detail:
          'Revisa la URL pública auditada, el canal WebRTC/JSON propuesto o Un Jugador (Local) y confirma antes de inyectar en el APK.',
        fixAction: 'audit_multiplayer_network',
        fixLabel: 'Auditar y aprobar red',
      });
    } else if (multiplayerConfig?.approvedForBuild) {
      checks.push({
        id: 'cross-network-apk-gate',
        stagePair: 'Red → Compilación',
        status: 'ok',
        summary: `Red aprobada (${multiplayerConfig.selectedMode}) con respaldo Un Jugador`,
        detail:
          'Guardia anti-HTML, sin TITÁN y fallback automático a Un Jugador (Local) aprobados explícitamente.',
      });
    }
  }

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
      detail: 'Puedes corregir y descargar el ZIP ensamblado localmente o conectar tu token para compilar en la nube.',
      fixAction: 'open_github_config',
      fixLabel: 'Conectar GitHub',
    });
  } else {
    checks.push({
      id: 'cross-pipeline-targets',
      stagePair: 'Plataformas → Compilación',
      status: 'ok',
      summary: 'Pipeline listo para compilar en la nube',
      detail: 'Destinos, repositorio GitHub y workflows validados de extremo a extremo.',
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

interface FailedStepContext {
  jobName: string;
  stepNumber: number;
  stepName: string;
  conclusion: string;
  platform: 'android' | 'windows' | 'general';
  label: string;
}

interface DiagnosticMatchContext {
  combinedLogs: string;
  lower: string;
  failedStepContexts: FailedStepContext[];
  failedDepStep: FailedStepContext | null;
  failedGradleStep: FailedStepContext | null;
  failedElectronStep: FailedStepContext | null;
  primaryFailedStep: FailedStepContext | null;
  shouldConsumeRetry: boolean;
  appliedAutoFixes: string[];
  useLegacyNpmPeerDeps: boolean;
  gradleMemoryBoost: boolean;
  forceRelativeBase: boolean;
  hardenAndroidSdkJava: boolean;
  zipErrorMessage: string | null;
  validationErrors: string[];
  hasBuildFailure: boolean;
  manualLogText: string;
  hasExplicitGradleLog: boolean;
  hasNodeOomError: boolean;
  hasEresolveError: boolean;
  hasLockfileOrPkgManagerError: boolean;
  isDependencyInstallFailure: boolean;
  formatStepPrefix: (step: FailedStepContext | null) => string;
}

interface DiagnosticRuleDefinition {
  id: string;
  priority: number;
  evaluate: (
    ctx: DiagnosticMatchContext,
    existing: ErrorDiagnosisSuggestion[]
  ) => ErrorDiagnosisSuggestion[];
}

const DIAGNOSTIC_RULES: DiagnosticRuleDefinition[] = [
  {
    id: 'rule-zip-upload',
    priority: 10,
    evaluate: (ctx) => {
      if (!ctx.zipErrorMessage) return [];
      const msg = ctx.zipErrorMessage;
      if (/excede el límite máximo|1 gb/i.test(msg)) {
        return [
          {
            id: 'diag-zip-limit',
            ruleId: 'rule-zip-upload',
            platform: 'upload',
            cause: 'El paquete supera el máximo soportado de 1 GB (1024 MB).',
            recommendedFix:
              'Excluye node_modules/, .git/, android/app/build/ o dist/ antes de comprimir y vuelve a subirlo.',
            canAutoApply: false,
          },
        ];
      }
      if (/InvalidZipSignature|MissingEOCD|InvalidCentralDirectory|EmptyFile/i.test(msg)) {
        return [
          {
            id: 'diag-zip-corrupt',
            ruleId: 'rule-zip-upload',
            platform: 'upload',
            cause: 'Archivo inválido, vacío o con directorio ZIP truncado.',
            recommendedFix:
              'Verifica que sea un .zip real completo en Descargas locales (no un acceso directo en la nube) y vuelve a comprimirlo si está truncado.',
            canAutoApply: false,
          },
        ];
      }
      if (/recargó|descartó la selección|files\[0\]|memoria|oom|rangeerror|quota/i.test(msg)) {
        return [
          {
            id: 'diag-zip-memory-reload',
            ruleId: 'rule-zip-upload',
            platform: 'upload',
            cause:
              'El navegador móvil o iframe del Preview recargó la pestaña o interrumpió la lectura.',
            recommendedFix:
              'Para paquetes mayores a 20–30 MB en móvil, abre AutoBuilder Studio en una pestaña/ventana completa fuera del Preview o usa escritorio.',
            canAutoApply: false,
          },
        ];
      }
      return [
        {
          id: 'diag-zip-generic',
          ruleId: 'rule-zip-upload',
          platform: 'upload',
          cause: `Fallo al leer el paquete: ${msg}`,
          recommendedFix:
            'Selecciona nuevamente el archivo .zip desde almacenamiento interno del dispositivo.',
          canAutoApply: false,
        },
      ];
    },
  },
  {
    id: 'rule-validation',
    priority: 20,
    evaluate: (ctx) => {
      if (ctx.validationErrors.length === 0) return [];
      return ctx.validationErrors.map((valErr, index) => {
        if (/package\.json contiene json inválido/i.test(valErr)) {
          return {
            id: `diag-val-pkg-json-${index}`,
            ruleId: 'rule-validation',
            platform: 'validation',
            cause: 'Error de sintaxis en package.json dentro del .zip.',
            recommendedFix:
              'Corrige comas finales o comillas en package.json y vuelve a subir el .zip.',
            canAutoApply: false,
          };
        }
        return {
          id: `diag-val-${index}`,
          ruleId: 'rule-validation',
          platform: 'validation',
          cause: `Validación estructural fallida: ${valErr}`,
          recommendedFix:
            'Asegúrate de comprimir la carpeta raíz del proyecto (donde están package.json o index.html) y no una carpeta vacía.',
          canAutoApply: false,
        };
      });
    },
  },
  {
    id: 'rule-npm-eresolve',
    priority: 30,
    evaluate: (ctx) => {
      if (!ctx.hasEresolveError) return [];
      const depStep = ctx.failedDepStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-npm-eresolve',
          ruleId: 'rule-npm-eresolve',
          platform: depStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(depStep)}Conflicto de peerDependencies (ERESOLVE) durante la instalación de dependencias npm.`,
          recommendedFix:
            'Inyectar .npmrc con legacy-peer-deps=true y actualizar los workflows a npm install --legacy-peer-deps.',
          canAutoApply: true,
          autoFixAction: 'fix_npm_peer_deps',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Inyectar .npmrc y reintentar'
            : 'Inyectar .npmrc + workflows',
          targetFiles: [
            '.npmrc',
            '.github/workflows/build-release.yml',
            '.github/workflows/build-apk.yml',
            '.github/workflows/build-exe.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.useLegacyNpmPeerDeps ||
            ctx.appliedAutoFixes.includes('fix_npm_peer_deps'),
        },
      ];
    },
  },
  {
    id: 'rule-node-dep-oom',
    priority: 35,
    evaluate: (ctx, existing) => {
      if (existing.some((d) => d.ruleId === 'rule-npm-eresolve')) return [];
      const hasGenericExit137OrOom =
        /outofmemoryerror|exited with non-zero exit value 137|exit code 137|killed/i.test(
          ctx.combinedLogs
        );
      const hasNodeExit137InDepStep =
        Boolean(ctx.failedDepStep) &&
        hasGenericExit137OrOom &&
        !ctx.hasExplicitGradleLog;
      if (!ctx.hasNodeOomError && !hasNodeExit137InDepStep) return [];

      const depStep = ctx.failedDepStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-node-dep-oom',
          ruleId: 'rule-node-dep-oom',
          platform: depStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(depStep)}Node.js / npm agotó la memoria RAM (OOM en Node) al instalar dependencias o compilar la web, antes de llegar a Gradle.`,
          recommendedFix:
            'Aplica .npmrc (legacy-peer-deps=true) y NODE_OPTIONS=--max-old-space-size=4096 en workflows; evita incluir node_modules/ dentro del .zip.',
          canAutoApply: true,
          autoFixAction: 'fix_npm_peer_deps',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Aplicar .npmrc / Node 4 GB y reintentar'
            : 'Aplicar fix de instalación npm',
          targetFiles: [
            '.npmrc',
            '.github/workflows/build-release.yml',
            '.github/workflows/build-apk.yml',
            '.github/workflows/build-exe.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.useLegacyNpmPeerDeps ||
            ctx.appliedAutoFixes.includes('fix_npm_peer_deps'),
        },
      ];
    },
  },
  {
    id: 'rule-dep-install-step',
    priority: 40,
    evaluate: (ctx, existing) => {
      if (
        existing.some(
          (d) =>
            d.ruleId === 'rule-npm-eresolve' ||
            d.ruleId === 'rule-node-dep-oom'
        )
      ) {
        return [];
      }
      if (
        !ctx.isDependencyInstallFailure ||
        /cannot find module|syntaxerror|error ts\d+|typeerror/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      const depStep = ctx.failedDepStep ?? ctx.primaryFailedStep;
      const lockHint = /bun/i.test(ctx.combinedLogs)
        ? 'bun / lockfile'
        : /npm ci|package-lock|lockfile/i.test(ctx.combinedLogs)
        ? 'npm ci / package-lock.json'
        : 'npm install / dependencias';
      return [
        {
          id: 'diag-dep-install-step',
          ruleId: 'rule-dep-install-step',
          platform: depStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(depStep)}Fallo en la instalación de dependencias (${lockHint}) antes de sincronizar Capacitor o ejecutar Gradle.`,
          recommendedFix:
            'Inyectar .npmrc (legacy-peer-deps=true) y usar npm install --legacy-peer-deps en los workflows para resolver árboles sin bloqueos de lockfile.',
          canAutoApply: true,
          autoFixAction: 'fix_npm_peer_deps',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Activar --legacy-peer-deps y reintentar'
            : 'Aplicar .npmrc + --legacy-peer-deps',
          targetFiles: [
            '.npmrc',
            '.github/workflows/build-release.yml',
            '.github/workflows/build-apk.yml',
            '.github/workflows/build-exe.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.useLegacyNpmPeerDeps ||
            ctx.appliedAutoFixes.includes('fix_npm_peer_deps'),
        },
      ];
    },
  },
  {
    id: 'rule-android-sdk-java',
    priority: 45,
    evaluate: (ctx) => {
      const sdkJavaRegex =
        /unsupported class file major version|requires java \d+|invalid source release|sourcecompatibility|targetcompatibility|inconsistent jvm-target|jvmtarget|compilesdk|minsdkversion|targetsdkversion|sdk location not found|android_home|failed to install the following android sdk|ndkversion|no toolchains found in the ndk/i;
      if (!sdkJavaRegex.test(ctx.combinedLogs)) return [];
      const gStep = ctx.failedGradleStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-android-sdk-java',
          ruleId: 'rule-android-sdk-java',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Desajuste de versión Java / JVM target o configuración de Android SDK/NDK en Gradle.`,
          recommendedFix:
            'Alinear JavaVersion.VERSION_21 y kotlinOptions.jvmTarget="21" en android/app/build.gradle mediante scripts/configure-android-game.cjs y asegurar JAVA_HOME JDK 21 en workflow.',
          canAutoApply: true,
          autoFixAction: 'harden_android_sdk_java',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Alinear Java 21 / SDK y reintentar'
            : 'Alinear Java 21 / SDK Android',
          targetFiles: [
            'android/app/build.gradle',
            'scripts/configure-android-game.cjs',
            '.github/workflows/build-release.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.hardenAndroidSdkJava ||
            ctx.appliedAutoFixes.includes('harden_android_sdk_java'),
        },
      ];
    },
  },
  {
    id: 'rule-android-update-conflict',
    priority: 48,
    evaluate: (ctx) => {
      if (
        !/install_failed_update_incompatible|install_failed_version_downgrade|signatures do not match|keystore|android_keystore|signingconfig|keytool|versioncode/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      const gStep = ctx.failedGradleStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-android-update-conflict',
          ruleId: 'rule-android-update-conflict',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Conflicto de firma Android (keystore distinto), password faltante o versionCode igual/menor al instalar actualización.`,
          recommendedFix:
            'Usa el mismo applicationId y keystore persistente (ANDROID_KEYSTORE_BASE64 / android/keystore.properties / caché CI) e incrementa versionCode (+1) en Identidad o con npm run android:bump.',
          canAutoApply: true,
          autoFixAction: 'normalize_identity_defaults',
          actionLabel: 'Verificar ID / versionCode',
          targetFiles: [
            'android/version.properties',
            'android/app/build.gradle',
            '.github/workflows/build-apk.yml',
            'scripts/android-package-agent.mjs',
          ],
          requiresRetryBudget: false,
        },
      ];
    },
  },
  {
    id: 'rule-gradle-oom',
    priority: 50,
    evaluate: (ctx) => {
      const hasOomPattern =
        /outofmemoryerror|java heap space|metaspace|gc overhead|exited with non-zero exit value 137|daemon disappeared/i.test(
          ctx.combinedLogs
        );
      const shouldTrigger =
        (ctx.hasExplicitGradleLog && hasOomPattern) ||
        (!ctx.isDependencyInstallFailure &&
          !ctx.hasNodeOomError &&
          hasOomPattern);
      if (!shouldTrigger) return [];

      const gStep =
        ctx.failedGradleStep ?? (!ctx.failedDepStep ? ctx.primaryFailedStep : null);
      return [
        {
          id: 'diag-gradle-oom',
          ruleId: 'rule-gradle-oom',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Gradle o el daemon de Kotlin agotó la memoria RAM durante la compilación Android.`,
          recommendedFix:
            'Elevar heap Gradle a -Xmx4096m + MaxMetaspaceSize=1024m, limitar workers=2 en android/gradle.properties y reforzar GRADLE_OPTS en workflows.',
          canAutoApply: true,
          autoFixAction: 'harden_gradle_memory',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Aplicar Gradle 4 GB y reintentar'
            : 'Aplicar fix Gradle 4 GB ahora',
          targetFiles: [
            'android/gradle.properties',
            'scripts/configure-android-game.cjs',
            '.github/workflows/build-release.yml',
            '.github/workflows/build-apk.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.gradleMemoryBoost ||
            ctx.appliedAutoFixes.includes('harden_gradle_memory'),
        },
      ];
    },
  },
  {
    id: 'rule-android-icon-resource',
    priority: 58,
    evaluate: (ctx) => {
      if (
        !/ic_launcher|mipmap-|adaptive-icon|aapt.*failed processing|error: resource mipmap/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      const gStep = ctx.failedGradleStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-android-icon-resource',
          ruleId: 'rule-android-icon-resource',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Recurso de ícono Android (mipmap / ic_launcher_foreground) faltante o corrupto al compilar con AAPT.`,
          recommendedFix:
            'Reaplica los íconos proporcionales sin recortes (npm run android:icons o vuelve a subir el ícono en Identidad) y regenera adaptive-icon XML.',
          canAutoApply: true,
          autoFixAction: 'reapply_patches',
          actionLabel: 'Regenerar mipmaps y XML',
          targetFiles: [
            'src/utils/iconProcessor.ts',
            'scripts/android-package-agent.mjs',
            'scripts/configure-android-game.cjs',
          ],
          requiresRetryBudget: false,
        },
      ];
    },
  },
  {
    id: 'rule-kotlin-dup',
    priority: 55,
    evaluate: (ctx) => {
      if (!/duplicate class|kotlin-stdlib/i.test(ctx.combinedLogs)) return [];
      const gStep = ctx.failedGradleStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-kotlin-dup',
          ruleId: 'rule-kotlin-dup',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Conflicto de clases duplicadas de Kotlin (kotlin-stdlib-jdk7 / jdk8).`,
          recommendedFix:
            'Inyectar exclusión de jdk7/jdk8 y resolución forzada kotlin-stdlib:1.8.22 en android/build.gradle y configure-android-game.cjs.',
          canAutoApply: true,
          autoFixAction: ctx.shouldConsumeRetry
            ? 'retry_cloud_build'
            : 'reapply_patches',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Aplicar fix Kotlin y reintentar'
            : 'Aplicar fix Kotlin en Gradle',
          targetFiles: [
            'android/build.gradle',
            'scripts/configure-android-game.cjs',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied: ctx.appliedAutoFixes.includes('retry_cloud_build'),
        },
      ];
    },
  },
  {
    id: 'rule-broken-paths',
    priority: 60,
    evaluate: (ctx) => {
      if (
        !/could not find the web assets directory|enoent.*index\.html|err_file_not_found|vite\.config|failed to load resource.*\/assets\//i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-webdir-base',
          ruleId: 'rule-broken-paths',
          platform: ctx.primaryFailedStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(ctx.primaryFailedStep)}Ruta de salida web (webDir) o base relativa desincronizada al compilar.`,
          recommendedFix:
            'Forzar normalización de rutas relativas "./" en HTML/Vite y regenerar capacitor.config.json.',
          canAutoApply: true,
          autoFixAction: 'force_relative_base',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Forzar rutas ./ y reintentar'
            : 'Corregir rutas ./ ahora',
          targetFiles: ['vite.config.*', 'index.html', 'capacitor.config.json'],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.forceRelativeBase ||
            ctx.appliedAutoFixes.includes('force_relative_base'),
        },
      ];
    },
  },
  {
    id: 'rule-electron-nsis',
    priority: 65,
    evaluate: (ctx) => {
      if (!/electron-builder|makensis|nsis|electron\.exe|win32|ia32/i.test(ctx.combinedLogs)) {
        return [];
      }
      const eStep = ctx.failedElectronStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-electron-nsis',
          ruleId: 'rule-electron-nsis',
          platform: 'windows',
          cause: `${ctx.formatStepPrefix(eStep)}Fallo durante el empaquetado de Electron / instalador NSIS para Windows.`,
          recommendedFix:
            'Cambiar a perfil de compatibilidad amplia Windows 7 (Electron 22.3.27 LTS x64+ia32) en package.json y workflows.',
          canAutoApply: true,
          autoFixAction: 'switch_win7_compat',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Cambiar a Win7 LTS y reintentar'
            : 'Aplicar perfil Win7 LTS',
          targetFiles: [
            'package.json',
            '.github/workflows/build-release.yml',
            '.github/workflows/build-exe.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied: ctx.appliedAutoFixes.includes('switch_win7_compat'),
        },
      ];
    },
  },
  {
    id: 'rule-android-manifest',
    priority: 70,
    evaluate: (ctx) => {
      if (
        !/apptheme\.noactionbar|screenorientation|androidmanifest\.xml|manifest merger/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      const gStep = ctx.failedGradleStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-android-manifest',
          ruleId: 'rule-android-manifest',
          platform: 'android',
          cause: `${ctx.formatStepPrefix(gStep)}Inconsistencia en atributos de AndroidManifest.xml (tema o screenOrientation).`,
          recommendedFix:
            'Desactivar tema NoActionBar forzado / usar orientación libre en AndroidManifest.xml y scripts/configure-android-game.cjs.',
          canAutoApply: true,
          autoFixAction: 'ensure_android_no_fullscreen',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Ajustar manifiesto y reintentar'
            : 'Corregir AndroidManifest.xml',
          targetFiles: [
            'android/app/src/main/AndroidManifest.xml',
            'scripts/configure-android-game.cjs',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied: ctx.appliedAutoFixes.includes('ensure_android_no_fullscreen'),
        },
      ];
    },
  },
  {
    id: 'rule-missing-workflow-files',
    priority: 75,
    evaluate: (ctx) => {
      if (
        !/cannot find.*(configure-android-game|preserve-game-assets|capacitor\.config\.json|electron\/main\.js|build-release\.yml)|workflow.*not found/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-missing-patched-file',
          ruleId: 'rule-missing-workflow-files',
          platform: ctx.primaryFailedStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(ctx.primaryFailedStep)}Archivo de soporte o workflow faltante/desactualizado en el repositorio.`,
          recommendedFix:
            'Regenerar y reinyectar el paquete completo de scripts, configuración Capacitor/Electron y workflows.',
          canAutoApply: true,
          autoFixAction: ctx.shouldConsumeRetry
            ? 'retry_cloud_build'
            : 'reapply_patches',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Re-generar archivos y reintentar'
            : 'Re-generar archivos faltantes',
          targetFiles: [
            'capacitor.config.json',
            'electron/main.js',
            'scripts/configure-android-game.cjs',
            '.github/workflows/build-release.yml',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied: ctx.appliedAutoFixes.includes('reapply_patches'),
        },
      ];
    },
  },
  {
    id: 'rule-github-rate-limit',
    priority: 80,
    evaluate: (ctx) => {
      if (
        !/secondary rate limit|límite secundario|límite horario|subida detenida en el archivo|faltaron \d+ archivo|http 429/i.test(
          ctx.lower
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-github-rate-limit',
          ruleId: 'rule-github-rate-limit',
          platform: 'general',
          cause:
            'GitHub aplicó un límite secundario de velocidad (HTTP 403/429) durante la subida masiva de archivos.',
          recommendedFix:
            'El motor usa deduplicación por hash, micro-lotes de 20 blobs y backoff progresivo. Se puede reintentar automáticamente tras enfriamiento.',
          canAutoApply: ctx.shouldConsumeRetry,
          autoFixAction: ctx.shouldConsumeRetry ? 'retry_cloud_build' : undefined,
          actionLabel: ctx.shouldConsumeRetry
            ? 'Reintentar subida por lotes'
            : undefined,
          requiresRetryBudget: ctx.shouldConsumeRetry,
        },
      ];
    },
  },
  {
    id: 'rule-workflow-yaml-parse',
    priority: 82,
    evaluate: (ctx) => {
      if (
        !/failed to parse workflow|unrecognized named-value:\s*['"]?secrets|expresión inválida.*secrets\.|"secrets\.\*" dentro de "if:"|validación rechazada por github \(http 422\)/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-workflow-yaml-parse',
          ruleId: 'rule-workflow-yaml-parse',
          platform: 'general',
          cause:
            'GitHub Actions rechazó el workflow YAML (HTTP 422) porque se usó "secrets.*" dentro de una expresión "if:" (contexto no permitido).',
          recommendedFix:
            'Re-aplica los parches del workflow para mapear ANDROID_KEYSTORE_BASE64 y credenciales en "env:" del step, evaluarlas con "if [ -n \\"$ANDROID_KEYSTORE_BASE64\\" ]" en bash y usar solo outputs del step en "if:".',
          canAutoApply: true,
          autoFixAction: ctx.shouldConsumeRetry
            ? 'retry_cloud_build'
            : 'reapply_patches',
          actionLabel: ctx.shouldConsumeRetry
            ? 'Regenerar workflow válido y reintentar'
            : 'Regenerar workflow válido',
          targetFiles: [
            '.github/workflows/build-release.yml',
            '.github/workflows/build-apk.yml',
            'src/utils/packagePatcher.ts',
          ],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied: ctx.appliedAutoFixes.includes('reapply_patches'),
        },
      ];
    },
  },
  {
    id: 'rule-github-auth',
    priority: 85,
    evaluate: (ctx, existing) => {
      if (
        existing.some(
          (d) =>
            d.ruleId === 'rule-github-rate-limit' ||
            d.ruleId === 'rule-workflow-yaml-parse'
        )
      ) {
        return [];
      }
      if (
        !/http 401|http 403|http 404|http 422|permisos insuficientes|token de github/i.test(
          ctx.lower
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-github-auth',
          ruleId: 'rule-github-auth',
          platform: 'general',
          cause:
            'Error de autenticación, permisos (scopes repo/workflow) o rama en la API de GitHub.',
          recommendedFix:
            'Abre "Conectar Motor de Compilación" y verifica tu token PAT y repositorio compilador.',
          canAutoApply: true,
          autoFixAction: 'open_github_config',
          actionLabel: 'Revisar conexión GitHub',
          requiresRetryBudget: false,
        },
      ];
    },
  },
  {
    id: 'rule-html-json-parse',
    priority: 88,
    evaluate: (ctx) => {
      if (
        !/unexpected token ['"`]?<|is not valid json|syntaxerror:.*json/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      return [
        {
          id: 'diag-html-json-parse',
          ruleId: 'rule-html-json-parse',
          platform: 'general',
          cause:
            'El juego intentó ejecutar JSON.parse() sobre una respuesta HTML (ej. index.html de una URL web pública).',
          recommendedFix:
            'Usa el panel de Auditoría Multijugador/URL para asignar una URL real de señalización WebRTC/JSON o Un Jugador (Local) con guardia anti-HTML.',
          canAutoApply: true,
          autoFixAction: 'audit_multiplayer_network',
          actionLabel: 'Auditar URL y activar guardia',
          targetFiles: [
            'public/autobuilder-network.json',
            'public/autobuilder-network-guard.js',
          ],
          requiresRetryBudget: false,
        },
      ];
    },
  },
  {
    id: 'rule-source-ts-error',
    priority: 90,
    evaluate: (ctx, existing) => {
      if (
        existing.some(
          (d) =>
            d.ruleId === 'rule-npm-eresolve' ||
            d.ruleId === 'rule-node-dep-oom' ||
            d.ruleId === 'rule-dep-install-step' ||
            d.ruleId === 'rule-html-json-parse'
        )
      ) {
        return [];
      }
      if (
        !/cannot find module|syntaxerror|error ts\d+|typeerror|npm err!/i.test(
          ctx.combinedLogs
        )
      ) {
        return [];
      }
      const targetStep = ctx.failedDepStep ?? ctx.primaryFailedStep;
      return [
        {
          id: 'diag-npm-ts',
          ruleId: 'rule-source-ts-error',
          platform: targetStep?.platform ?? 'general',
          cause: `${ctx.formatStepPrefix(targetStep)}Error de módulo faltante o compilación TypeScript/Vite en el código fuente del .zip.`,
          recommendedFix:
            'Revisa el archivo y línea exactos del error en el log (dependencia faltante o error de sintaxis TS en el proyecto origen).',
          canAutoApply: false,
        },
      ];
    },
  },
  {
    id: 'rule-generic-fallback',
    priority: 100,
    evaluate: (ctx, existing) => {
      if (
        existing.length > 0 ||
        (!ctx.hasBuildFailure && !ctx.manualLogText.trim())
      ) {
        return [];
      }
      const failedStepText = ctx.failedStepContexts
        .map((s) => s.label)
        .slice(0, 3)
        .join('; ');
      return [
        {
          id: 'diag-generic',
          ruleId: 'rule-generic-fallback',
          platform:
            ctx.primaryFailedStep?.platform ??
            (ctx.lower.includes('apk') || ctx.lower.includes('android')
              ? 'android'
              : ctx.lower.includes('exe') || ctx.lower.includes('windows')
              ? 'windows'
              : 'general'),
          cause: failedStepText
            ? `Fallo exacto detectado en ${failedStepText}.`
            : 'Fallo reportado en la compilación remota sin línea específica en el extracto del navegador.',
          recommendedFix:
            'Pega el fragmento de error del log de GitHub abajo para diagnóstico preciso o verifica tus dependencias/código fuente.',
          canAutoApply: !ctx.forceRelativeBase,
          autoFixAction: !ctx.forceRelativeBase ? 'force_relative_base' : undefined,
          actionLabel: !ctx.forceRelativeBase
            ? ctx.shouldConsumeRetry
              ? 'Forzar rutas ./ y reintentar'
              : 'Forzar rutas ./ ahora'
            : undefined,
          targetFiles: ['vite.config.*', 'index.html', 'capacitor.config.json'],
          requiresRetryBudget: ctx.shouldConsumeRetry,
          applied:
            ctx.forceRelativeBase ||
            ctx.appliedAutoFixes.includes('force_relative_base'),
        },
      ];
    },
  },
];

function buildPreventiveShields(params: {
  gradleMemoryBoost: boolean;
  useLegacyNpmPeerDeps: boolean;
  forceRelativeBase: boolean;
  hardenAndroidSdkJava: boolean;
}): PreventionAppliedItem[] {
  const shields: PreventionAppliedItem[] = [
    {
      id: 'shield-npm-peer-deps',
      title: 'Blindaje npm (.npmrc + --legacy-peer-deps)',
      detail:
        'Inyecta .npmrc (legacy-peer-deps=true) y fuerza npm install --legacy-peer-deps en APK y EXE para evitar fallos ERESOLVE en el Paso 7.',
      files: [
        '.npmrc',
        '.github/workflows/build-release.yml',
        '.github/workflows/build-apk.yml',
        '.github/workflows/build-exe.yml',
      ],
      active: params.useLegacyNpmPeerDeps,
    },
    {
      id: 'shield-memory-oom',
      title: 'Blindaje de Memoria Gradle 4 GB + Node 4 GB',
      detail:
        'Configura -Xmx4096m, MaxMetaspaceSize=1024m, org.gradle.workers.max=2 y NODE_OPTIONS="--max-old-space-size=4096" contra OutOfMemoryError.',
      files: [
        'android/gradle.properties',
        'scripts/configure-android-game.cjs',
        '.github/workflows/build-release.yml',
        '.github/workflows/build-apk.yml',
        '.github/workflows/build-exe.yml',
      ],
      active: params.gradleMemoryBoost,
    },
    {
      id: 'shield-relative-paths',
      title: 'Rutas Relativas "./" en WebView y Electron',
      detail:
        'Normaliza base: "./" en Vite y rutas locales en index.html / dist/index.html para prevenir pantallas en blanco o assets rotos.',
      files: ['index.html', 'vite.config.*', 'capacitor.config.json'],
      active: params.forceRelativeBase,
    },
    {
      id: 'shield-github-anti-403',
      title: 'Subida Anti-403 / Secondary Rate Limit',
      detail:
        'Deduplicación SHA-256 de blobs, micro-lotes de 20 archivos con pausas de 2.5s y backoff automático hasta 9 reintentos.',
      files: ['src/utils/githubCompiler.ts'],
      active: true,
    },
    {
      id: 'shield-android-packaging',
      title: 'Íconos Safe Zone, APK Único y Actualizaciones Limpias',
      detail:
        'Cuadra cualquier ícono proporcionalmente (62% adaptive foreground + 70% round), renombra APK/EXE con slug+versión+build, aísla applicationId y reutiliza firma persistente.',
      files: [
        'src/utils/iconProcessor.ts',
        'android/app/build.gradle',
        'android/version.properties',
        '.github/workflows/build-apk.yml',
        'scripts/android-package-agent.mjs',
        'src/utils/packagePatcher.ts',
      ],
      active: true,
    },
  ];

  if (params.hardenAndroidSdkJava) {
    shields.push({
      id: 'shield-android-sdk-java',
      title: 'Alineación Java 21 / SDK Android',
      detail:
        'Fuerza JavaVersion.VERSION_21 y kotlinOptions.jvmTarget="21" en android/app/build.gradle.',
      files: ['android/app/build.gradle', 'scripts/configure-android-game.cjs'],
      active: true,
    });
  }

  return shields;
}

function evaluateAgent4(
  analysis: ProjectAnalysis | null,
  platforms: TargetPlatforms,
  pipeline: BuildPipelineState,
  retryCount: number,
  manualLogText: string,
  appliedAutoFixes: string[],
  zipErrorMessage: string | null,
  hasGitHubConfig: boolean,
  gradleMemoryBoost: boolean,
  useLegacyNpmPeerDeps: boolean,
  forceRelativeBase: boolean,
  hardenAndroidSdkJava: boolean
): CoordinatedAgentsReport['agent4'] {
  const canRetry = retryCount < MAX_AUTO_RETRIES;
  const validationErrors = analysis?.validationErrors ?? [];

  const correctedTargets: AgentCorrectedTarget[] = [];
  if (gradleMemoryBoost) {
    correctedTargets.push(
      {
        file: 'android/gradle.properties',
        change:
          'Heap Gradle 4 GB (-Xmx4096m), Metaspace 1 GB, workers=2 y kotlin.daemon=-Xmx2048m.',
      },
      {
        file: '.github/workflows/*.yml',
        change:
          'GRADLE_OPTS/JAVA_OPTS -Xmx4096m, NODE_OPTIONS=--max-old-space-size=4096 y ./gradlew --max-workers=2.',
      }
    );
  }
  if (useLegacyNpmPeerDeps) {
    correctedTargets.push(
      {
        file: '.npmrc',
        change: 'Inyectado legacy-peer-deps=true para evitar fallos ERESOLVE.',
      },
      {
        file: '.github/workflows/*.yml',
        change: 'Instalación preventiva con npm install --legacy-peer-deps.',
      }
    );
  }
  if (forceRelativeBase) {
    correctedTargets.push({
      file: 'index.html / vite.config.*',
      change:
        'Normalización preventiva de rutas relativas "./" para WebView y Electron.',
    });
  }
  if (hardenAndroidSdkJava) {
    correctedTargets.push({
      file: 'android/app/build.gradle + scripts/configure-android-game.cjs',
      change: 'Alineado JavaVersion.VERSION_21 y jvmTarget="21" en Gradle Android.',
    });
  }
  if (
    appliedAutoFixes.includes('switch_win7_compat') &&
    platforms.windowsTarget === 'win7'
  ) {
    correctedTargets.push({
      file: 'package.json',
      change: 'Ajustado target Windows a Electron 22.3.27 LTS (x64 + ia32).',
    });
  }
  if (
    appliedAutoFixes.includes('ensure_android_no_fullscreen') ||
    appliedAutoFixes.includes('android_orientation_free')
  ) {
    correctedTargets.push({
      file: 'android/app/src/main/AndroidManifest.xml + scripts/configure-android-game.cjs',
      change: 'Ajustado tema y orientación Android para compatibilidad de manifiesto.',
    });
  }

  const failedStepContexts: FailedStepContext[] = [];
  const seenStepKeys = new Set<string>();

  const registerStep = (
    jobName: string,
    stepNumber: number,
    stepName: string,
    conclusion: string
  ) => {
    const key = `${jobName}::${stepNumber}::${stepName}`;
    if (seenStepKeys.has(key)) return;
    seenStepKeys.add(key);
    const lowerJob = jobName.toLowerCase();
    const platform: FailedStepContext['platform'] =
      lowerJob.includes('android') || lowerJob.includes('apk')
        ? 'android'
        : lowerJob.includes('windows') || lowerJob.includes('exe')
        ? 'windows'
        : 'general';
    failedStepContexts.push({
      jobName,
      stepNumber,
      stepName,
      conclusion: conclusion || 'failure',
      platform,
      label: `Paso ${stepNumber}: ${stepName} (${jobName})`,
    });
  };

  for (const d of pipeline.errorDiagnostics) {
    for (const s of d.failedSteps) {
      registerStep(d.jobName, s.number, s.name, s.conclusion || 'failure');
    }
  }
  for (const job of pipeline.jobs) {
    for (const s of job.steps) {
      if (
        s.conclusion === 'failure' ||
        (job.conclusion === 'cancelled' && s.conclusion === 'cancelled') ||
        (s.conclusion !== null &&
          s.conclusion !== 'success' &&
          s.conclusion !== 'skipped')
      ) {
        registerStep(job.name, s.number, s.name, s.conclusion || 'failure');
      }
    }
  }

  const combinedLogs = [
    zipErrorMessage || '',
    ...validationErrors,
    pipeline.errorMessage || '',
    ...pipeline.errorDiagnostics.flatMap((d) => [
      d.jobName,
      d.jobConclusion,
      d.logExcerpt || '',
      d.logErrorNote || '',
      ...d.failedSteps.map(
        (s) => `Paso ${s.number}: ${s.name} (${s.conclusion || ''})`
      ),
    ]),
    ...failedStepContexts.map((s) => `${s.label} [${s.conclusion}]`),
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

  const shouldConsumeRetry = hasGitHubConfig && hasBuildFailure;

  if (!hasAnyError) {
    if (pipeline.phase === 'completed' && pipeline.runConclusion === 'success') {
      return {
        status: 'ready',
        summary: 'Compilación completada sin errores detectados.',
        diagnoses: [],
        correctedTargets,
        retryCount,
        maxRetries: MAX_AUTO_RETRIES,
        canRetry,
      };
    }

    if (correctedTargets.length > 0) {
      return {
        status: 'fixed',
        summary: `${correctedTargets.length} blindaje(s) y corrección(es) preventivas activas en Gradle, npm, Node y rutas.`,
        diagnoses: [],
        correctedTargets,
        retryCount,
        maxRetries: MAX_AUTO_RETRIES,
        canRetry,
      };
    }

    return {
      status: 'idle',
      summary: `Vigilancia activa con blindaje preventivo y auto-reparación (límite: ${MAX_AUTO_RETRIES} reintentos).`,
      diagnoses: [],
      correctedTargets: [],
      retryCount,
      maxRetries: MAX_AUTO_RETRIES,
      canRetry,
    };
  }

  const lower = combinedLogs.toLowerCase();
  const depInstallStepRegex =
    /instalar dependencias|install dependencies|npm (install|ci)|yarn|pnpm|bun|dependencias y preparar|node_modules/i;
  const gradleStepRegex =
    /compilar apk|gradle|assembledebug|sincronizar capacitor|android/i;
  const electronStepRegex = /empaquetar instalador|electron|nsis|windows/i;

  const failedDepStep =
    failedStepContexts.find((s) => depInstallStepRegex.test(s.stepName)) ?? null;
  const failedGradleStep =
    failedStepContexts.find(
      (s) => gradleStepRegex.test(s.stepName) && !depInstallStepRegex.test(s.stepName)
    ) ?? null;
  const failedElectronStep =
    failedStepContexts.find(
      (s) => electronStepRegex.test(s.stepName) && !depInstallStepRegex.test(s.stepName)
    ) ?? null;
  const primaryFailedStep = failedStepContexts[0] ?? null;

  const formatStepPrefix = (step: FailedStepContext | null): string =>
    step ? `Falló ${step.label} — ` : '';

  const hasEresolveError =
    /eresolve|could not resolve dependency|peer dep|unable to resolve dependency tree/i.test(
      combinedLogs
    );
  const hasNodeOomError =
    /javascript heap out of memory|ineffective mark-compacts|allocation failed - javascript heap|reached heap limit/i.test(
      combinedLogs
    );
  const hasLockfileOrPkgManagerError =
    /npm ci|package-lock\.json|yarn\.lock|pnpm-lock|bun\.lock|bun (install|add)|frozen-lockfile|ebadengine|etimedout.*registry|enotfound.*registry|econnreset.*registry|404 not found - get https:\/\/registry\.npmjs\.org|npm err!.*code e|npm error/i.test(
      combinedLogs
    );
  const hasExplicitGradleLog =
    /org\.gradle|gradlew|gradle daemon|java heap space|metaspace|gc overhead|daemon disappeared|execution failed for task|task :app:|dexbuilder|r8/i.test(
      combinedLogs
    );

  const isDependencyInstallFailure =
    Boolean(failedDepStep) ||
    hasEresolveError ||
    hasNodeOomError ||
    hasLockfileOrPkgManagerError;

  const matchCtx: DiagnosticMatchContext = {
    combinedLogs,
    lower,
    failedStepContexts,
    failedDepStep,
    failedGradleStep,
    failedElectronStep,
    primaryFailedStep,
    shouldConsumeRetry,
    appliedAutoFixes,
    useLegacyNpmPeerDeps,
    gradleMemoryBoost,
    forceRelativeBase,
    hardenAndroidSdkJava,
    zipErrorMessage,
    validationErrors,
    hasBuildFailure,
    manualLogText,
    hasExplicitGradleLog,
    hasNodeOomError,
    hasEresolveError,
    hasLockfileOrPkgManagerError,
    isDependencyInstallFailure,
    formatStepPrefix,
  };

  const sortedRules = [...DIAGNOSTIC_RULES].sort((a, b) => a.priority - b.priority);
  const diagnoses: ErrorDiagnosisSuggestion[] = [];
  for (const rule of sortedRules) {
    const matched = rule.evaluate(matchCtx, diagnoses);
    if (matched.length > 0) {
      diagnoses.push(...matched);
    }
  }

  const stepHighlight = primaryFailedStep
    ? ` (${primaryFailedStep.label})`
    : '';

  return {
    status: 'error',
    summary: canRetry
      ? `${diagnoses.length} problema(s) diagnosticado(s)${stepHighlight}. Reintentos automáticos: ${retryCount}/${MAX_AUTO_RETRIES}.`
      : `Límite de reintentos alcanzado (${retryCount}/${MAX_AUTO_RETRIES})${stepHighlight}. Aplica correcciones locales o revisa las causas detectadas.`,
    diagnoses,
    correctedTargets,
    retryCount,
    maxRetries: MAX_AUTO_RETRIES,
    canRetry,
  };
}

export function selectSafeAutoHealFix(params: {
  report: CoordinatedAgentsReport;
  appliedAutoFixes: string[];
  retryCount: number;
  maxRetries?: number;
}): ErrorDiagnosisSuggestion | null {
  const limit = params.maxRetries ?? MAX_AUTO_RETRIES;
  if (params.retryCount >= limit) {
    return null;
  }

  for (const diag of params.report.agent4.diagnoses) {
    if (!diag.canAutoApply || !diag.autoFixAction) continue;
    if (diag.autoFixAction === 'open_github_config') continue;
    if (diag.requiresRetryBudget === false) continue;

    if (diag.autoFixAction === 'retry_cloud_build') {
      return diag;
    }

    if (!params.appliedAutoFixes.includes(diag.autoFixAction) && !diag.applied) {
      return diag;
    }
  }

  return null;
}

export function evaluateCoordinatedAgents(
  params: EvaluateAgentsParams
): CoordinatedAgentsReport {
  const hasSourceBlob = params.hasSourceBlob ?? true;
  const hasGitHubConfig = params.hasGitHubConfig ?? true;
  const isOutOfSync = params.isOutOfSync ?? false;
  const gradleMemoryBoost = params.gradleMemoryBoost ?? true;
  const useLegacyNpmPeerDeps = params.useLegacyNpmPeerDeps ?? true;
  const forceRelativeBase = params.forceRelativeBase ?? true;
  const hardenAndroidSdkJava = params.hardenAndroidSdkJava ?? false;
  const multiplayerConfig = params.multiplayerConfig ?? null;

  const crossStage = evaluateCrossStageChecks({
    analysis: params.analysis,
    identity: params.identity,
    platforms: params.platforms,
    generatedFiles: params.generatedFiles,
    hasSourceBlob,
    hasGitHubConfig,
    isOutOfSync,
    multiplayerConfig,
  });

  return {
    agent1: evaluateAgent1(
      params.analysis,
      params.identity,
      params.generatedFiles,
      hasSourceBlob
    ),
    agent2: evaluateAgent2(
      params.analysis,
      params.identity,
      params.platforms,
      params.generatedFiles,
      hasGitHubConfig,
      multiplayerConfig,
      params.signingSecretStatus ?? 'unknown'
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
      params.platforms,
      params.pipeline,
      params.retryCount,
      params.manualLogText ?? '',
      params.appliedAutoFixes ?? [],
      params.zipErrorMessage ?? null,
      hasGitHubConfig,
      gradleMemoryBoost,
      useLegacyNpmPeerDeps,
      forceRelativeBase,
      hardenAndroidSdkJava
    ),
    preventiveShields: buildPreventiveShields({
      gradleMemoryBoost,
      useLegacyNpmPeerDeps,
      forceRelativeBase,
      hardenAndroidSdkJava,
    }),
    crossStageStatus: crossStage.status,
    crossStageSummary: crossStage.summary,
    crossStageChecks: crossStage.checks,
    resolvedHistory: params.resolvedHistory ?? [],
  };
}
