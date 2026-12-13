/**
 * CÓDEC ZIP LIGERO E ISOMÓRFICO PARA TITÁN (Navegador, APK, .exe y Servidor)
 * (src/titan/titanZipCodec.ts)
 *
 * Implementa lectura y escritura estándar PKZIP (métodos STORE 0 y DEFLATE 8 vía
 * Web Streams `CompressionStream` / `DecompressionStream`, nativos en Node 22 y navegadores)
 * sin dependencias externas pesadas y con protección estricta contra:
 *   - Zip bombs (límites de tamaño comprimido, descomprimido, entradas y ratio)
 *   - Path traversal (`..`, rutas absolutas, bytes nulos, unidades)
 *   - Carga innecesaria de binarios/scripts (permite saltar `og-image.jpg`, `.js`, etc.)
 */

export interface TitanZipInputEntry {
  path: string;
  content: string | Uint8Array;
}

export interface TitanZipParsedEntry {
  path: string;
  bytes: Uint8Array;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
}

export interface TitanZipParseResult {
  entries: TitanZipParsedEntry[];
  skippedPaths: Array<{ path: string; reason: string }>;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
}

export interface TitanZipParseOptions {
  maxArchiveBytes?: number;
  maxEntries?: number;
  maxSingleEntryBytes?: number;
  maxTotalUncompressedBytes?: number;
  maxCompressionRatio?: number;
  allowedExtensions?: string[];
}

export const DEFAULT_ZIP_MAX_ARCHIVE_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_ZIP_MAX_ENTRIES = 80;
export const DEFAULT_ZIP_MAX_SINGLE_ENTRY_BYTES = 1024 * 1024; // 1 MB
export const DEFAULT_ZIP_MAX_TOTAL_UNCOMPRESSED_BYTES = 3 * 1024 * 1024; // 3 MB
export const DEFAULT_ZIP_MAX_COMPRESSION_RATIO = 40;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Valida y normaliza rutas dentro de un `.zip` bloqueando traversal y caracteres inválidos.
 */
export function sanitizeZipEntryPath(rawPath: string): {
  valid: boolean;
  normalized?: string;
  reason?: string;
} {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return { valid: false, reason: 'Ruta vacía dentro del archivo ZIP.' };
  }
  if (rawPath.includes('\0')) {
    return { valid: false, reason: 'Ruta con byte nulo bloqueada.' };
  }
  const slashNorm = rawPath.replace(/\\/g, '/').trim();
  if (slashNorm.startsWith('/') || /^[a-z]:/i.test(slashNorm)) {
    return { valid: false, reason: 'No se permiten rutas absolutas ni letras de unidad en el ZIP.' };
  }
  const clean = slashNorm.replace(/\/+/g, '/').replace(/^\/+/, '');
  if (!clean || clean.length > 200) {
    return { valid: false, reason: 'Longitud de ruta fuera de rango en el ZIP.' };
  }
  const segments = clean.split('/').filter(Boolean);
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return { valid: false, reason: 'Ruta con segmentos relativos inseguros (".." o ".") bloqueada.' };
  }
  return { valid: true, normalized: clean };
}

function toDosTimeAndDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function' || bytes.length < 48) {
    return null;
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    await writer.write(copy);
    await writer.close();
    const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    return compressed.length < bytes.length ? compressed : null;
  } catch {
    return null;
  }
}

async function decompressDeflateRawBounded(
  compressed: Uint8Array,
  maxBytes: number
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Este entorno no soporta descompresión deflate-raw nativa.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.length);
  copy.set(compressed);
  const writePromise = writer.write(copy).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalRead = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalRead += value.byteLength;
      if (totalRead > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(
          `Entrada ZIP supera el límite máximo permitido (${maxBytes} bytes descomprimidos).`
        );
      }
      chunks.push(value);
    }
  }

  await writePromise;

  const out = new Uint8Array(totalRead);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Empaqueta múltiples archivos en un `.zip` estándar (UTF-8, CRC32 y compresión deflate-raw).
 */
export async function buildTitanZipArchive(
  entries: TitanZipInputEntry[],
  options: { compress?: boolean; now?: Date } = {}
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = toDosTimeAndDate(options.now ?? new Date());
  const useDeflate = options.compress !== false;

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let currentOffset = 0;
  let centralSize = 0;
  let count = 0;
  const seenPaths = new Set<string>();

  for (const rawEntry of entries) {
    const pathCheck = sanitizeZipEntryPath(rawEntry.path);
    if (!pathCheck.valid || !pathCheck.normalized) {
      throw new Error(pathCheck.reason || `Ruta inválida en exportación ZIP: ${rawEntry.path}`);
    }
    const entryPath = pathCheck.normalized;
    if (entryPath.endsWith('/') || seenPaths.has(entryPath)) continue;
    seenPaths.add(entryPath);

    const nameBytes = encoder.encode(entryPath);
    const rawBytes =
      typeof rawEntry.content === 'string'
        ? encoder.encode(rawEntry.content)
        : rawEntry.content;
    const crc32 = computeCrc32(rawBytes);

    const deflated = useDeflate ? await compressDeflateRaw(rawBytes) : null;
    const method = deflated ? 8 : 0;
    const payloadBytes = deflated ?? rawBytes;

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed: 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc32, true);
    lv.setUint32(18, payloadBytes.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc32, true);
    cv.setUint32(20, payloadBytes.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, currentOffset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, payloadBytes);
    centralParts.push(centralHeader);

    currentOffset += localHeader.length + payloadBytes.length;
    centralSize += centralHeader.length;
    count += 1;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, currentOffset, true);
  ev.setUint16(20, 0, true);

  const totalSize = currentOffset + centralSize + eocd.length;
  const archive = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    archive.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, pos);
    pos += part.length;
  }
  archive.set(eocd, pos);
  return archive;
}

/**
 * Lee y valida un `.zip` desde Central Directory protegiendo memoria, rutas y CRC32.
 */
export async function parseTitanZipArchive(
  zipBytes: Uint8Array,
  options: TitanZipParseOptions = {}
): Promise<TitanZipParseResult> {
  const maxArchiveBytes = options.maxArchiveBytes ?? DEFAULT_ZIP_MAX_ARCHIVE_BYTES;
  const maxEntries = options.maxEntries ?? DEFAULT_ZIP_MAX_ENTRIES;
  const maxSingleEntryBytes = options.maxSingleEntryBytes ?? DEFAULT_ZIP_MAX_SINGLE_ENTRY_BYTES;
  const maxTotalUncompressedBytes =
    options.maxTotalUncompressedBytes ?? DEFAULT_ZIP_MAX_TOTAL_UNCOMPRESSED_BYTES;
  const maxRatio = options.maxCompressionRatio ?? DEFAULT_ZIP_MAX_COMPRESSION_RATIO;
  const allowedExts = Array.isArray(options.allowedExtensions)
    ? options.allowedExtensions.map((e) => e.toLowerCase())
    : null;

  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength < 22) {
    throw new Error('El archivo no corresponde a un paquete .zip válido.');
  }
  if (zipBytes.byteLength > maxArchiveBytes) {
    throw new Error(
      `El paquete .zip (${zipBytes.byteLength} bytes) supera el límite permitido (${maxArchiveBytes} bytes).`
    );
  }

  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  // Localiza EOCD (0x06054b50) buscando desde el final hasta 65KB atrás
  const minScanOffset = Math.max(0, zipBytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = zipBytes.byteLength - 22; i >= minScanOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === zipBytes.byteLength) {
        eocdOffset = i;
        break;
      }
    }
  }

  if (eocdOffset < 0) {
    throw new Error('Estructura .zip corrupta o incompleta (sin directorio central).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries > maxEntries) {
    throw new Error(
      `El archivo .zip contiene ${totalEntries} entradas (límite seguro: ${maxEntries}).`
    );
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error('El directorio central del .zip apunta fuera de los límites del archivo.');
  }

  const entries: TitanZipParsedEntry[] = [];
  const skippedPaths: Array<{ path: string; reason: string }> = [];
  let cursor = cdOffset;
  let runningUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (cursor + 46 > eocdOffset || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Entrada inválida en el directorio central del .zip.');
    }

    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nextCursor = nameStart + nameLen + extraLen + commentLen;
    if (nextCursor > cdOffset + cdSize) {
      throw new Error('Cabecera del directorio central truncada.');
    }

    const rawName = decoder.decode(zipBytes.subarray(nameStart, nameStart + nameLen));
    cursor = nextCursor;

    // Ignora directorios vacíos
    if (rawName.endsWith('/')) continue;

    // Rechaza entradas cifradas
    if ((flags & 0x0001) !== 0) {
      skippedPaths.push({ path: rawName, reason: 'Entrada cifrada omitida.' });
      continue;
    }

    const safePath = sanitizeZipEntryPath(rawName);
    if (!safePath.valid || !safePath.normalized) {
      throw new Error(safePath.reason || `Ruta bloqueada dentro del .zip: ${rawName}`);
    }
    const cleanPath = safePath.normalized;

    // Filtra extensiones antes de descomprimir (ej. omite og-image.jpg o scripts CLI .js/.sh)
    if (allowedExts) {
      const lowerPath = cleanPath.toLowerCase();
      const allowed = allowedExts.some((ext) => lowerPath.endsWith(ext));
      if (!allowed) {
        skippedPaths.push({
          path: cleanPath,
          reason: 'Extensión no requerida para skills/catálogos declarativos.',
        });
        continue;
      }
    }

    if (uncompressedSize > maxSingleEntryBytes) {
      throw new Error(
        `El archivo "${cleanPath}" (${uncompressedSize} bytes) supera el límite por entrada (${maxSingleEntryBytes} bytes).`
      );
    }

    if (
      compressedSize > 0 &&
      uncompressedSize / compressedSize > maxRatio &&
      uncompressedSize > 32 * 1024
    ) {
      throw new Error(
        `Ratio de compresión sospechoso en "${cleanPath}" (protección anti zip-bomb).`
      );
    }

    if (runningUncompressed + uncompressedSize > maxTotalUncompressedBytes) {
      throw new Error(
        `El contenido descomprimido supera el máximo seguro (${maxTotalUncompressedBytes} bytes).`
      );
    }

    if (
      localHeaderOffset + 30 > cdOffset ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      throw new Error(`Cabecera local inválida para "${cleanPath}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > cdOffset) {
      throw new Error(`Datos comprimidos fuera de rango para "${cleanPath}".`);
    }

    const compressedSlice = zipBytes.subarray(dataStart, dataEnd);
    let plainBytes: Uint8Array;
    if (method === 0) {
      if (compressedSlice.byteLength > maxSingleEntryBytes) {
        throw new Error(`Archivo "${cleanPath}" excede el tamaño máximo permitido.`);
      }
      plainBytes = new Uint8Array(compressedSlice);
    } else if (method === 8) {
      plainBytes = await decompressDeflateRawBounded(compressedSlice, maxSingleEntryBytes);
    } else {
      throw new Error(
        `Método de compresión ZIP no soportado (${method}) en "${cleanPath}". Usa STORE (0) o DEFLATE (8).`
      );
    }

    runningUncompressed += plainBytes.byteLength;
    if (runningUncompressed > maxTotalUncompressedBytes) {
      throw new Error(
        `El tamaño total descomprimido supera el límite seguro (${maxTotalUncompressedBytes} bytes).`
      );
    }

    const actualCrc = computeCrc32(plainBytes);
    if (actualCrc !== expectedCrc) {
      throw new Error(`Fallo de integridad CRC32 al leer "${cleanPath}".`);
    }

    entries.push({
      path: cleanPath,
      bytes: plainBytes,
      compressedSize,
      uncompressedSize: plainBytes.byteLength,
      compressionMethod: method,
    });
  }

  return {
    entries,
    skippedPaths,
    totalCompressedBytes: zipBytes.byteLength,
    totalUncompressedBytes: runningUncompressed,
  };
}
