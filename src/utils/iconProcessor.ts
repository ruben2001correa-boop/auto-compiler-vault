export interface ProcessedIconAssets {
  previewDataUrl: string;
  fileName: string;
  iconBgHex: string;
  sourceWidth: number;
  sourceHeight: number;
  safeZoneApplied: boolean;
  png512: Uint8Array;
  androidMipmaps: Record<string, Uint8Array>;
}

const LEGACY_ANDROID_DENSITY_SIZES: Array<{
  folder: string;
  px: number;
  innerRatio: number;
  roundInnerRatio: number;
}> = [
  { folder: 'mipmap-mdpi', px: 48, innerRatio: 0.82, roundInnerRatio: 0.70 },
  { folder: 'mipmap-hdpi', px: 72, innerRatio: 0.82, roundInnerRatio: 0.70 },
  { folder: 'mipmap-xhdpi', px: 96, innerRatio: 0.82, roundInnerRatio: 0.70 },
  { folder: 'mipmap-xxhdpi', px: 144, innerRatio: 0.82, roundInnerRatio: 0.70 },
  { folder: 'mipmap-xxxhdpi', px: 192, innerRatio: 0.82, roundInnerRatio: 0.70 },
];

// Android Adaptive Icon foreground grid is 108dp with ~66dp safe zone (~62% inner area)
const ADAPTIVE_FOREGROUND_DENSITY_SIZES: Array<{ folder: string; px: number; innerRatio: number }> = [
  { folder: 'mipmap-mdpi', px: 108, innerRatio: 0.62 },
  { folder: 'mipmap-hdpi', px: 162, innerRatio: 0.62 },
  { folder: 'mipmap-xhdpi', px: 216, innerRatio: 0.62 },
  { folder: 'mipmap-xxhdpi', px: 324, innerRatio: 0.62 },
  { folder: 'mipmap-xxxhdpi', px: 432, innerRatio: 0.62 },
];

function detectEdgeBackgroundHex(source: HTMLImageElement): string {
  try {
    const probe = document.createElement('canvas');
    probe.width = 16;
    probe.height = 16;
    const ctx = probe.getContext('2d');
    if (!ctx) return '#FFFFFF';
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(source, 0, 0, 16, 16);

    const corners: Array<[number, number]> = [
      [0, 0],
      [15, 0],
      [0, 15],
      [15, 15],
    ];
    const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
    for (const [x, y] of corners) {
      const data = ctx.getImageData(x, y, 1, 1).data;
      if (data[3] >= 245) {
        return `#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`;
      }
    }
  } catch {
    // Fallback cleanly
  }
  return '#FFFFFF';
}

async function renderSquarePng(
  source: HTMLImageElement,
  sizePx: number,
  contentFillRatio = 0.86
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('El navegador no soporta renderizado Canvas 2D.');
  }

  ctx.clearRect(0, 0, sizePx, sizePx);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const sw = source.naturalWidth || source.width || sizePx;
  const sh = source.naturalHeight || source.height || sizePx;
  const maxBox = Math.max(1, Math.round(sizePx * contentFillRatio));
  const scale = Math.min(maxBox / sw, maxBox / sh);
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const dx = Math.round((sizePx - dw) / 2);
  const dy = Math.round((sizePx - dh) / 2);

  ctx.drawImage(source, dx, dy, dw, dh);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), 'image/png')
  );
  if (!blob) {
    throw new Error('No se pudo convertir el ícono a PNG.');
  }
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    img.src = src;
  });
}

export async function processAppIconFile(
  file: File
): Promise<ProcessedIconAssets> {
  const lower = file.name.toLowerCase();
  const isAllowedType =
    file.type === 'image/png' ||
    file.type === 'image/jpeg' ||
    file.type === 'image/webp' ||
    /\.(png|jpe?g|webp)$/i.test(lower);

  if (!isAllowedType) {
    throw new Error('El ícono debe ser una imagen PNG, JPG o WEBP.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const sourceWidth = img.naturalWidth || img.width || 512;
    const sourceHeight = img.naturalHeight || img.height || 512;
    if (sourceWidth < 1 || sourceHeight < 1) {
      throw new Error('La imagen del ícono no tiene dimensiones válidas.');
    }

    const iconBgHex = detectEdgeBackgroundHex(img);
    const png512 = await renderSquarePng(img, 512, 0.86);

    const androidMipmaps: Record<string, Uint8Array> = {};
    for (const density of LEGACY_ANDROID_DENSITY_SIZES) {
      const legacyPng = await renderSquarePng(img, density.px, density.innerRatio);
      const roundPng = await renderSquarePng(img, density.px, density.roundInnerRatio);
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher.png`
      ] = legacyPng;
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher_round.png`
      ] = roundPng;
    }

    for (const density of ADAPTIVE_FOREGROUND_DENSITY_SIZES) {
      const foregroundPng = await renderSquarePng(img, density.px, density.innerRatio);
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher_foreground.png`
      ] = foregroundPng;
    }

    const previewBlob = new Blob([png512.slice().buffer], { type: 'image/png' });
    const previewDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la vista previa del ícono.'));
      reader.readAsDataURL(previewBlob);
    });

    return {
      previewDataUrl,
      fileName: file.name,
      iconBgHex,
      sourceWidth,
      sourceHeight,
      safeZoneApplied: true,
      png512,
      androidMipmaps,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
