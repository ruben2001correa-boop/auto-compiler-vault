export interface ProcessedIconAssets {
  previewDataUrl: string;
  fileName: string;
  png512: Uint8Array;
  androidMipmaps: Record<string, Uint8Array>;
}

const ANDROID_DENSITY_SIZES: Array<{ folder: string; px: number }> = [
  { folder: 'mipmap-mdpi', px: 48 },
  { folder: 'mipmap-hdpi', px: 72 },
  { folder: 'mipmap-xhdpi', px: 96 },
  { folder: 'mipmap-xxhdpi', px: 144 },
  { folder: 'mipmap-xxxhdpi', px: 192 },
];

async function renderSquarePng(
  source: HTMLImageElement,
  sizePx: number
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
  const scale = Math.min(sizePx / sw, sizePx / sh);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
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
    const png512 = await renderSquarePng(img, 512);

    const androidMipmaps: Record<string, Uint8Array> = {};
    for (const density of ANDROID_DENSITY_SIZES) {
      const sizedPng = await renderSquarePng(img, density.px);
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher.png`
      ] = sizedPng;
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher_round.png`
      ] = sizedPng;
      androidMipmaps[
        `android/app/src/main/res/${density.folder}/ic_launcher_foreground.png`
      ] = sizedPng;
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
      png512,
      androidMipmaps,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
