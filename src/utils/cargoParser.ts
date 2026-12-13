import { WindowsSysFeature } from '../data/win7Shims';

export interface ParsedCargoManifest {
  packageName: string;
  version: string;
  edition: string;
  crateTypes: string[];
  windowsSysVersion: string;
  features: WindowsSysFeature[];
  warnings: string[];
  wasSingleLine: boolean;
  isPartialSnippet: boolean;
}

const KNOWN_FEATURES: WindowsSysFeature[] = [
  'Win32_Foundation',
  'Win32_Graphics_Gdi',
  'Win32_Devices_DeviceAndDriverInstallation',
  'Win32_Security',
  'Win32_Storage_FileSystem',
  'Win32_System_LibraryLoader',
  'Win32_System_Threading',
  'Win32_System_SystemInformation',
  'Win32_System_Diagnostics_ToolHelp',
  'Win32_System_Performance',
  'Win32_System_Memory',
  'Win32_System_Registry',
  'Win32_System_Com',
  'Win32_System_Ole',
  'Win32_UI_Controls',
  'Win32_UI_Shell',
  'Win32_UI_WindowsAndMessaging',
];

export function parseCargoToml(rawInput: string): ParsedCargoManifest {
  const warnings: string[] = [];
  const trimmed = rawInput.trim();
  const wasSingleLine = !trimmed.includes('\n') && trimmed.length > 0;
  const isPartialSnippet = trimmed.length > 0 && !/\[package\]/i.test(trimmed);

  if (wasSingleLine) {
    warnings.push(
      'Se detectó un Cargo.toml en una sola línea (sin saltos de línea). Se reparó automáticamente al formato TOML estándar.'
    );
  }

  if (isPartialSnippet) {
    warnings.push(
      'Se detectó un fragmento TOML parcial (faltan [package] / [lib]). Se aplicaron los metadatos cdylib predeterminados de win7_bridge junto a tu bloque [dependencies].'
    );
  }

  const nameMatch = trimmed.match(/name\s*=\s*"([^"]+)"/);
  const versionMatch = trimmed.match(/version\s*=\s*"([^"]+)"/);
  const editionMatch = trimmed.match(/edition\s*=\s*"([^"]+)"/);
  const crateTypeMatch = trimmed.match(/crate-type\s*=\s*\[([^\]]*)\]/);
  const winSysVerMatch = trimmed.match(/windows-sys\s*=\s*\{[^}]*version\s*=\s*"([^"]+)"/);
  const featuresMatch = trimmed.match(/features\s*=\s*\[([^\]]*)\]/);

  const packageName = nameMatch?.[1] || 'win7_bridge';
  const version = versionMatch?.[1] || '0.1.0';
  const edition = editionMatch?.[1] || '2021';

  const crateTypes = crateTypeMatch
    ? Array.from(crateTypeMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1])
    : ['cdylib'];

  if (crateTypes.length === 0) {
    crateTypes.push('cdylib');
  }

  const windowsSysVersion = winSysVerMatch?.[1] || '0.59';

  const extractedFeatures = featuresMatch
    ? Array.from(featuresMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1])
    : [];

  const features = extractedFeatures.filter((f): f is WindowsSysFeature =>
    KNOWN_FEATURES.includes(f as WindowsSysFeature)
  );

  const unknownFeatures = extractedFeatures.filter(
    (f) => !KNOWN_FEATURES.includes(f as WindowsSysFeature)
  );
  if (unknownFeatures.length > 0) {
    warnings.push(`Features no reconocidas conservadas en la salida: ${unknownFeatures.join(', ')}`);
  }

  if (!crateTypes.includes('cdylib')) {
    warnings.push('El campo crate-type no incluye "cdylib"; exportar una DLL requiere cdylib.');
  }

  return {
    packageName,
    version,
    edition,
    crateTypes,
    windowsSysVersion,
    features: features.length > 0 ? features : ['Win32_Foundation'],
    warnings,
    wasSingleLine,
    isPartialSnippet,
  };
}

export function formatCargoToml(
  manifest: ParsedCargoManifest,
  activeFeatures: WindowsSysFeature[],
  includeStdNoStdNote = false,
  includeRegistryCtlBin = false
): string {
  const mergedFeatures = Array.from(new Set(activeFeatures));
  const crateTypesFormatted = manifest.crateTypes.map((c) => `"${c}"`).join(', ');
  const featuresLines = mergedFeatures.map((feat) => `    "${feat}",`).join('\n');

  const lines = [
    '[package]',
    `name = "${manifest.packageName}"`,
    `version = "${manifest.version}"`,
    `edition = "${manifest.edition}"`,
    'authors = ["María Mutante Estudio — Director: Rubén Correa"]',
    'description = "Win7 Bridge v0.1.0 — Puente de compatibilidad en modo usuario para Windows 7 SP1"',
    '',
    '[lib]',
    `crate-type = [${crateTypesFormatted}]`,
  ];

  if (includeRegistryCtlBin) {
    lines.push(
      '',
      '[[bin]]',
      `name = "${manifest.packageName}_ctl"`,
      `path = "src/bin/${manifest.packageName}_ctl.rs"`,
      '',
      '[[bin]]',
      'name = "win7_agente_local"',
      'path = "src/bin/win7_agente_local.rs"'
    );
  }

  lines.push(
    '',
    '[dependencies]',
    `windows-sys = { version = "${manifest.windowsSysVersion}", features = [`,
    featuresLines,
    '] }',
    '',
    '[build-dependencies]',
    'winres = "0.1"'
  );

  if (includeStdNoStdNote) {
    lines.push(
      '',
      '[profile.release]',
      'opt-level = "z"',
      'lto = true',
      'codegen-units = 1',
      'panic = "abort"',
      'strip = true'
    );
  }

  return lines.join('\n') + '\n';
}
