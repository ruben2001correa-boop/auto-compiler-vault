import JSZip from 'jszip';

export const MAX_ZIP_SIZE_BYTES = 1024 * 1024 * 1024; // 1 GB (1024 MB)
export const MAX_ZIP_SIZE_LABEL = '1 GB (1024 MB)';
export const ZIP_CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB slices for mobile RAM safety

export type ChunkedZipStage = 'reading' | 'indexing' | 'analyzing';

export interface ChunkedZipProgress {
  stage: ChunkedZipStage;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  detail?: string;
}

export type ChunkedZipProgressCallback = (progress: ChunkedZipProgress) => void;

export interface ChunkedZipEntry {
  rawName: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  localHeaderOffset: number;
  crc32: number;
  flags: number;
  isDirectory: boolean;
  isEncrypted: boolean;
}

export interface ChunkedZipIndex {
  entries: ChunkedZipEntry[];
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const UINT32_MAX = 0xffffffff;
const UINT16_MAX = 0xffff;

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function extractBinaryErrorDetails(err: unknown): {
  name: string;
  message: string;
} {
  if (err instanceof Error) {
    return {
      name: err.name || 'Error',
      message: err.message || 'Error sin descripción',
    };
  }
  if (typeof err === 'object' && err !== null) {
    const obj = err as { name?: unknown; message?: unknown };
    return {
      name: typeof obj.name === 'string' && obj.name ? obj.name : 'DOMError',
      message:
        typeof obj.message === 'string' && obj.message
          ? obj.message
          : JSON.stringify(err),
    };
  }
  return {
    name: 'UnknownError',
    message: String(err || 'Error desconocido'),
  };
}

export function yieldToUiFrame(delayMs = 16): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, delayMs);
  });
}

export async function readBlobSliceAsArrayBuffer(
  blobSlice: Blob
): Promise<ArrayBuffer> {
  if (typeof blobSlice.arrayBuffer === 'function') {
    try {
      return await blobSlice.arrayBuffer();
    } catch (primaryErr) {
      console.warn(
        '[AutoBuilder] slice.arrayBuffer() falló, usando FileReader:',
        primaryErr
      );
    }
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader no devolvió un ArrayBuffer válido.'));
      }
    };
    reader.onerror = () => {
      reject(
        reader.error ??
          new Error('FileReader falló al leer un fragmento del archivo.')
      );
    };
    reader.onabort = () => {
      reject(new Error('La lectura del fragmento fue abortada por el navegador.'));
    };
    reader.readAsArrayBuffer(blobSlice);
  });
}

function readUint64AsNumber(view: DataView, byteOffset: number): number {
  const low = view.getUint32(byteOffset, true);
  const high = view.getUint32(byteOffset + 4, true);
  return high * 4294967296 + low;
}

function findEocdOffset(tailView: DataView, tailLen: number): number {
  const minPos = 0;
  for (let pos = tailLen - 22; pos >= minPos; pos--) {
    if (tailView.getUint32(pos, true) === EOCD_SIGNATURE) {
      const commentLen = tailView.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= tailLen) {
        return pos;
      }
    }
  }
  return -1;
}

function decodeZipFilename(bytes: Uint8Array, isUtf8: boolean): string {
  try {
    const decoder = new TextDecoder(isUtf8 ? 'utf-8' : 'utf-8', {
      fatal: false,
    });
    return decoder.decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i]);
    }
    return out;
  }
}

export async function verifyZipHeaderAndLimit(
  file: Blob,
  filename: string
): Promise<void> {
  const size = file.size || 0;
  if (size <= 0) {
    throw new Error(
      `Error de lectura [EmptyFile] en "${filename}": el archivo tiene 0 bytes o no entregó contenido desde el almacenamiento.`
    );
  }

  if (size > MAX_ZIP_SIZE_BYTES) {
    throw new Error(
      `El archivo "${filename}" pesa ${formatBytesReadable(size)} y excede el límite máximo permitido de ${MAX_ZIP_SIZE_LABEL}. Reduce archivos innecesarios (como node_modules/, .git/ o builds anteriores) antes de subirlo.`
    );
  }

  const headBuf = await readBlobSliceAsArrayBuffer(
    file.slice(0, Math.min(4, size))
  );
  const header = new Uint8Array(headBuf);
  const hasZipSignature =
    header.length >= 2 && header[0] === 0x50 && header[1] === 0x4b;
  if (!hasZipSignature) {
    const hex = Array.from(header)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    throw new Error(
      `Error de formato [InvalidZipSignature] en "${filename}" (${formatBytesReadable(size)}): no tiene cabecera ZIP válida (PK). Bytes iniciales: ${hex || 'vacío'}.`
    );
  }
}

export async function indexZipFromBlobChunked(
  file: Blob,
  filename: string,
  onProgress?: ChunkedZipProgressCallback
): Promise<ChunkedZipIndex> {
  const fileSize = file.size;

  onProgress?.({
    stage: 'reading',
    loadedBytes: 0,
    totalBytes: fileSize,
    percent: 2,
    detail: `Verificando cabecera y directorio de ${filename}...`,
  });

  await verifyZipHeaderAndLimit(file, filename);

  // Locate EOCD in the last 65,558 bytes (max comment 65535 + 22 bytes + alignment)
  const tailStart = Math.max(0, fileSize - 65558);
  let tailBuf: ArrayBuffer | null = await readBlobSliceAsArrayBuffer(
    file.slice(tailStart, fileSize)
  );
  let tailView: DataView | null = new DataView(tailBuf);
  const eocdRelPos = findEocdOffset(tailView, tailBuf.byteLength);

  if (eocdRelPos === -1) {
    tailView = null;
    tailBuf = null;
    throw new Error(
      `Error de estructura [MissingEOCD] en "${filename}" (${formatBytesReadable(fileSize)}): no se encontró el registro final del directorio ZIP (End of Central Directory). El archivo podría estar incompleto o truncado.`
    );
  }

  let totalEntries = tailView.getUint16(eocdRelPos + 10, true);
  let cdSize = tailView.getUint32(eocdRelPos + 12, true);
  let cdOffset = tailView.getUint32(eocdRelPos + 16, true);

  // Handle ZIP64 if present
  if (
    eocdRelPos >= 20 &&
    tailView.getUint32(eocdRelPos - 20, true) === ZIP64_EOCD_LOCATOR_SIGNATURE
  ) {
    const zip64EocdOffset = readUint64AsNumber(tailView, eocdRelPos - 12);
    if (zip64EocdOffset >= 0 && zip64EocdOffset + 56 <= fileSize) {
      let z64Buf: ArrayBuffer | null = await readBlobSliceAsArrayBuffer(
        file.slice(zip64EocdOffset, zip64EocdOffset + 56)
      );
      let z64View: DataView | null = new DataView(z64Buf);
      if (z64View.getUint32(0, true) === ZIP64_EOCD_SIGNATURE) {
        if (totalEntries === UINT16_MAX) {
          totalEntries = readUint64AsNumber(z64View, 32);
        }
        if (cdSize === UINT32_MAX) {
          cdSize = readUint64AsNumber(z64View, 40);
        }
        if (cdOffset === UINT32_MAX) {
          cdOffset = readUint64AsNumber(z64View, 48);
        }
      }
      z64View = null;
      z64Buf = null;
    }
  }

  // Release EOCD tail buffer before reading Central Directory
  tailView = null;
  tailBuf = null;

  if (cdOffset < 0 || cdSize <= 0 || cdOffset + cdSize > fileSize) {
    throw new Error(
      `Error de estructura [InvalidCentralDirectory] en "${filename}" (${formatBytesReadable(fileSize)}): rango de directorio inválido (offset ${cdOffset}, tamaño ${cdSize}).`
    );
  }

  // Read Central Directory in 2 MB slices without loading the whole file
  let cdBuffer: Uint8Array | null = new Uint8Array(cdSize);
  let cdBytesRead = 0;
  while (cdBytesRead < cdSize) {
    const chunkEnd = Math.min(cdSize, cdBytesRead + ZIP_CHUNK_SIZE_BYTES);
    const sliceStart = cdOffset + cdBytesRead;
    const sliceEnd = cdOffset + chunkEnd;
    let chunkBuf: ArrayBuffer | null = await readBlobSliceAsArrayBuffer(
      file.slice(sliceStart, sliceEnd)
    );
    const chunkBytes = chunkBuf.byteLength;
    if (chunkBytes > 0) {
      cdBuffer.set(new Uint8Array(chunkBuf), cdBytesRead);
      cdBytesRead += chunkBytes;
    }
    chunkBuf = null;

    const readRatio = cdBytesRead / Math.max(cdSize, 1);
    onProgress?.({
      stage: 'reading',
      loadedBytes: Math.round(fileSize * readRatio),
      totalBytes: fileSize,
      percent: Math.min(99, Math.max(5, Math.round(readRatio * 100))),
      detail: `Leyendo índice por fragmentos de 2 MB (${formatBytesReadable(cdBytesRead)} / ${formatBytesReadable(cdSize)})...`,
    });

    if (chunkBytes === 0) break;
    await yieldToUiFrame();
  }

  let cdView: DataView | null = new DataView(
    cdBuffer.buffer,
    cdBuffer.byteOffset,
    cdBuffer.byteLength
  );

  onProgress?.({
    stage: 'indexing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 10,
    detail: `Indexando ${totalEntries > 0 ? totalEntries : 'las'} entradas (${formatBytesReadable(fileSize)})...`,
  });
  await yieldToUiFrame();

  const entries: ChunkedZipEntry[] = [];
  let cursor = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;
  let parsedCount = 0;

  while (cursor + 46 <= cdBuffer.byteLength) {
    const sig = cdView.getUint32(cursor, true);
    if (sig !== CENTRAL_DIR_SIGNATURE) {
      break;
    }

    const flags = cdView.getUint16(cursor + 8, true);
    const compressionMethod = cdView.getUint16(cursor + 10, true);
    const crc32 = cdView.getUint32(cursor + 16, true);
    let compressedSize = cdView.getUint32(cursor + 20, true);
    let uncompressedSize = cdView.getUint32(cursor + 24, true);
    const fileNameLen = cdView.getUint16(cursor + 28, true);
    const extraLen = cdView.getUint16(cursor + 30, true);
    const commentLen = cdView.getUint16(cursor + 32, true);
    const externalAttr = cdView.getUint32(cursor + 38, true);
    let localHeaderOffset = cdView.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + fileNameLen;
    const extraEnd = nameEnd + extraLen;
    const nextCursor = extraEnd + commentLen;

    if (nextCursor > cdBuffer.byteLength) {
      break;
    }

    const nameBytes = cdBuffer.subarray(nameStart, nameEnd);
    const isUtf8 = (flags & 0x0800) !== 0;
    const rawName = decodeZipFilename(nameBytes, isUtf8);

    // Parse ZIP64 extra field if needed
    if (
      extraLen >= 4 &&
      (uncompressedSize === UINT32_MAX ||
        compressedSize === UINT32_MAX ||
        localHeaderOffset === UINT32_MAX)
    ) {
      let exPos = nameEnd;
      while (exPos + 4 <= extraEnd) {
        const headerId = cdView.getUint16(exPos, true);
        const dataSize = cdView.getUint16(exPos + 2, true);
        exPos += 4;
        if (headerId === 0x0001 && exPos + dataSize <= extraEnd) {
          let fieldOff = exPos;
          if (uncompressedSize === UINT32_MAX && fieldOff + 8 <= exPos + dataSize) {
            uncompressedSize = readUint64AsNumber(cdView, fieldOff);
            fieldOff += 8;
          }
          if (compressedSize === UINT32_MAX && fieldOff + 8 <= exPos + dataSize) {
            compressedSize = readUint64AsNumber(cdView, fieldOff);
            fieldOff += 8;
          }
          if (localHeaderOffset === UINT32_MAX && fieldOff + 8 <= exPos + dataSize) {
            localHeaderOffset = readUint64AsNumber(cdView, fieldOff);
          }
          break;
        }
        exPos += dataSize;
      }
    }

    const isDirectory =
      rawName.endsWith('/') || (externalAttr & 0x10) === 0x10 && uncompressedSize === 0 && compressedSize === 0 && rawName.endsWith('/');
    const isEncrypted = (flags & 0x0001) !== 0;

    entries.push({
      rawName,
      compressedSize,
      uncompressedSize,
      compressionMethod,
      localHeaderOffset,
      crc32,
      flags,
      isDirectory,
      isEncrypted,
    });

    if (!isDirectory) {
      totalCompressedBytes += compressedSize;
      totalUncompressedBytes += uncompressedSize;
    }

    parsedCount += 1;
    if (parsedCount % 500 === 0) {
      const pct = totalEntries > 0 ? Math.min(99, Math.round((parsedCount / totalEntries) * 100)) : 50;
      onProgress?.({
        stage: 'indexing',
        loadedBytes: fileSize,
        totalBytes: fileSize,
        percent: pct,
        detail: `Indexadas ${parsedCount} entradas...`,
      });
      await yieldToUiFrame();
    }

    cursor = nextCursor;
  }

  // Release Central Directory raw buffer right after extracting entry metadata
  cdView = null;
  cdBuffer = null;

  onProgress?.({
    stage: 'indexing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 100,
    detail: `${entries.length} entradas indexadas (${formatBytesReadable(fileSize)}).`,
  });

  return {
    entries,
    totalCompressedBytes,
    totalUncompressedBytes,
  };
}

async function decompressDeflateRawFallbackViaJsZip(
  entry: ChunkedZipEntry,
  compressedBytes: Uint8Array
): Promise<Uint8Array> {
  const nameBytes = new TextEncoder().encode(entry.rawName || 'entry.bin');
  const nameLen = nameBytes.byteLength;
  const dataLen = compressedBytes.byteLength;

  const localLen = 30 + nameLen;
  const cdLen = 46 + nameLen;
  const totalLen = localLen + dataLen + cdLen + 22;

  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);

  // Local file header
  view.setUint32(0, LOCAL_FILE_SIGNATURE, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true);
  view.setUint16(8, 8, true);
  view.setUint32(14, entry.crc32 >>> 0, true);
  view.setUint32(18, dataLen, true);
  view.setUint32(22, entry.uncompressedSize >>> 0, true);
  view.setUint16(26, nameLen, true);
  out.set(nameBytes, 30);
  out.set(compressedBytes, localLen);

  // Central directory header
  const cdStart = localLen + dataLen;
  view.setUint32(cdStart, CENTRAL_DIR_SIGNATURE, true);
  view.setUint16(cdStart + 4, 20, true);
  view.setUint16(cdStart + 6, 20, true);
  view.setUint16(cdStart + 8, 0x0800, true);
  view.setUint16(cdStart + 10, 8, true);
  view.setUint32(cdStart + 16, entry.crc32 >>> 0, true);
  view.setUint32(cdStart + 20, dataLen, true);
  view.setUint32(cdStart + 24, entry.uncompressedSize >>> 0, true);
  view.setUint16(cdStart + 28, nameLen, true);
  out.set(nameBytes, cdStart + 46);

  // EOCD
  const eocdStart = cdStart + cdLen;
  view.setUint32(eocdStart, EOCD_SIGNATURE, true);
  view.setUint16(eocdStart + 8, 1, true);
  view.setUint16(eocdStart + 10, 1, true);
  view.setUint32(eocdStart + 12, cdLen, true);
  view.setUint32(eocdStart + 16, cdStart, true);

  const zip = await JSZip.loadAsync(out);
  const obj = zip.file(entry.rawName || 'entry.bin');
  if (!obj) {
    throw new Error(`No se pudo extraer "${entry.rawName}".`);
  }
  return obj.async('uint8array');
}

export async function readChunkedZipEntryBytes(
  file: Blob,
  entry: ChunkedZipEntry
): Promise<Uint8Array> {
  if (entry.isDirectory) {
    return new Uint8Array(0);
  }
  if (entry.isEncrypted) {
    throw new Error(
      `El archivo "${entry.rawName}" está protegido con contraseña dentro del ZIP.`
    );
  }

  const localBuf = await readBlobSliceAsArrayBuffer(
    file.slice(entry.localHeaderOffset, entry.localHeaderOffset + 30)
  );
  if (localBuf.byteLength < 30) {
    throw new Error(
      `Cabecera local incompleta para "${entry.rawName}" (offset ${entry.localHeaderOffset}).`
    );
  }

  const localView = new DataView(localBuf);
  if (localView.getUint32(0, true) !== LOCAL_FILE_SIGNATURE) {
    throw new Error(`Firma local inválida en "${entry.rawName}".`);
  }

  const localNameLen = localView.getUint16(26, true);
  const localExtraLen = localView.getUint16(28, true);
  const dataOffset = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataOffset + entry.compressedSize;

  if (entry.compressedSize === 0) {
    return new Uint8Array(0);
  }

  const compressedBuf = await readBlobSliceAsArrayBuffer(
    file.slice(dataOffset, dataEnd)
  );

  if (entry.compressionMethod === 0) {
    return new Uint8Array(compressedBuf);
  }

  if (entry.compressionMethod === 8) {
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([compressedBuf]).stream().pipeThrough(ds);
        const decompressed = await new Response(stream).arrayBuffer();
        return new Uint8Array(decompressed);
      } catch (nativeErr) {
        console.warn(
          `[AutoBuilder] DecompressionStream falló en "${entry.rawName}", usando fallback JSZip:`,
          nativeErr
        );
      }
    }

    return decompressDeflateRawFallbackViaJsZip(
      entry,
      new Uint8Array(compressedBuf)
    );
  }

  throw new Error(
    `Método de compresión ZIP no soportado (${entry.compressionMethod}) en "${entry.rawName}".`
  );
}

export async function readChunkedZipEntryText(
  file: Blob,
  entry: ChunkedZipEntry
): Promise<string> {
  const bytes = await readChunkedZipEntryBytes(file, entry);
  return new TextDecoder().decode(bytes);
}
