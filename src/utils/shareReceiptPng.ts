import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { generateReceiptPngBlob, ReceiptPngPayload } from './receiptPng';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function shareReceiptPng(payload: ReceiptPngPayload): Promise<void> {
  const blob = await generateReceiptPngBlob(payload);
  const safeCode = payload.cardCode.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileName = `comprobante-${safeCode}-${Date.now()}.png`;

  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: `Comprobante ${payload.cardCode}`,
      text: `Comprobante de pago - ${payload.clientName}`,
      files: [saved.uri],
      dialogTitle: 'Enviar comprobante PNG',
    });
    return;
  }

  const w = window as unknown as {
    AndroidFileBridge?: {
      sharePngFile?: (
        filename: string,
        base64Data: string,
        captionText: string,
        targetMode: string
      ) => boolean;
    };
  };
  if (w.AndroidFileBridge?.sharePngFile) {
    const base64Data = await blobToBase64(blob);
    const sent = w.AndroidFileBridge.sharePngFile(
      fileName,
      base64Data,
      `Comprobante de pago - ${payload.clientName}`,
      ''
    );
    if (sent) return;
  }

  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: `Comprobante ${payload.cardCode}`,
      files: [file],
    });
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
