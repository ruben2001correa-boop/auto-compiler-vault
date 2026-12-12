import { LoanEntity } from '../types/models';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function loanTotalBalance(loan: LoanEntity): number {
  return Math.max(
    0,
    round2(loan.capitalRemaining + loan.interestRemaining + loan.moraRemaining)
  );
}

export function formatMoney(value: number): string {
  const rounded = round2(value || 0);
  if (Math.abs(rounded % 1) < 0.001) {
    return `$${Math.round(rounded)}`;
  }
  return `$${rounded.toFixed(2)}`;
}

export function todayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayOfWeekName(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const names = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
  ];
  return names[d.getDay()] ?? 'Hoy';
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized =
    digits.length === 10 && !digits.startsWith('57') ? `57${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function openExternalUrl(url: string): void {
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    window.location.href = url;
  }
}

export function openWhatsApp(phone: string, message: string): void {
  openExternalUrl(buildWhatsAppUrl(phone, message));
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function readClipboardText(): Promise<string> {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      return await navigator.clipboard.readText();
    }
  } catch {
    // Clipboard permissions may fail in some browsers
  }
  return '';
}

export async function shareOrCopyText(
  title: string,
  text: string
): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch {
      // User cancelled or share failed; copy fallback
    }
  }
  await copyToClipboard(text);
  return 'copied';
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function openGoogleMaps(
  lat: number | null,
  lng: number | null,
  address: string
): void {
  const query =
    lat !== null && lng !== null
      ? `${lat},${lng}`
      : encodeURIComponent(address || 'Bogota');
  openExternalUrl(`https://www.google.com/maps/search/?api=1&query=${query}`);
}

export function openWaze(
  lat: number | null,
  lng: number | null,
  address: string
): void {
  const url =
    lat !== null && lng !== null
      ? `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(address || 'Centro')}&navigate=yes`;
  openExternalUrl(url);
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
}

export interface ParsedVoiceClient {
  name: string;
  identification: string;
  idType: string;
  phone: string;
  address: string;
  capital: number;
  rate: number;
  installments: number;
  modality: string;
}

export function parseVoiceClientText(rawText: string): ParsedVoiceClient {
  const text = rawText.trim();
  const nameMatch = text.match(
    /(?:nombre|cliente)\s+([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,40}?)(?=,|\.|\bcedula|\bcédula|\bdni|\bnit|\bcelular|\btelefono|\bteléfono|\bdireccion|\bdirección|\bprestamo|\bpréstamo|$)/i
  );
  const idMatch = text.match(
    /(?:cedula|cédula|dni|nit|identificacion|identificación)\s+(\d{4,15})/i
  );
  const phoneMatch = text.match(
    /(?:celular|telefono|teléfono|tel|whatsapp)\s+(\d{6,15})/i
  );
  const addressMatch = text.match(
    /(?:direccion|dirección|dir)\s+([^,]+?)(?=,|\bprestamo|\bpréstamo|\bciudad|$)/i
  );
  const capitalMatch = text.match(
    /(?:prestamo|préstamo|monto|capital)\s+(?:de\s+)?(\d+(?:\.\d+)?)/i
  );
  const interestMatch = text.match(
    /(?:al|interes|interés)\s+(\d+(?:\.\d+)?)\s*(?:%|por ciento)/i
  );
  const installmentsMatch = text.match(
    /(?:en\s+)?(\d+)\s+(?:cuotas|dias|días|pagos)/i
  );

  const lower = text.toLowerCase();
  const modality = lower.includes('semanal')
    ? 'SEMANAL'
    : lower.includes('quincenal')
    ? 'QUINCENAL'
    : lower.includes('mensual')
    ? 'MENSUAL'
    : lower.includes('cada 5')
    ? 'CADA 5 DÍAS'
    : 'DIARIO';

  const extractedName = (
    nameMatch?.[1]?.trim() ||
    text.split(',')[0]?.trim().slice(0, 35) ||
    'CLIENTE VOZ'
  )
    .toUpperCase()
    .trim();

  return {
    name: extractedName || 'CLIENTE VOZ',
    identification:
      idMatch?.[1] || String(10000000 + (Date.now() % 89999999)),
    idType: lower.includes('nit') ? 'NIT' : 'DNI',
    phone: phoneMatch?.[1] || '3000000000',
    address: addressMatch?.[1]?.trim() || 'Dirección dictada por voz',
    capital: parseFloat(capitalMatch?.[1] || '') || 200,
    rate: parseFloat(interestMatch?.[1] || '') || 20,
    installments: Math.max(1, parseInt(installmentsMatch?.[1] || '20', 10) || 20),
    modality,
  };
}
