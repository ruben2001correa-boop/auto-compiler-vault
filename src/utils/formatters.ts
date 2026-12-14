import { LoanEntity } from '../types/models';

export function roundCop(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n + Number.EPSILON);
}

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parseCopAmount(input: string | number): number {
  if (typeof input === 'number') {
    return roundCop(input);
  }
  const raw = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/\bcop\b|\bpesos?\b|\$/gi, '')
    .trim();
  if (!raw) return 0;

  const parseNumericPart = (numStr: string, hasMultiplier: boolean): number => {
    const clean = numStr.replace(/\s+/g, '');
    if (!clean) return 0;
    // Standard Colombian thousands with dots: 240.000 or 1.250.000 (and optional ,dec)
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(clean)) {
      return parseFloat(clean.replace(/\./g, '').replace(',', '.')) || 0;
    }
    // US-style thousands with commas: 240,000 or 1,250,000
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(clean)) {
      return parseFloat(clean.replace(/,/g, '')) || 0;
    }
    // Single dot with 3 trailing digits without multiplier in COP context (e.g. 240.000, 12.000)
    if (!hasMultiplier && /^-?\d+\.\d{3}$/.test(clean)) {
      return parseFloat(clean.replace(/\./g, '')) || 0;
    }
    // Comma as decimal separator (e.g. "1,5 millones")
    const normalized = clean.replace(/,/g, '.');
    return parseFloat(normalized) || 0;
  };

  // Million / millones
  const millionMatch = raw.match(
    /(-?[\d.,\s]+)\s*(?:millones|millón|millon|m\b)/i
  );
  if (millionMatch) {
    const num = parseNumericPart(millionMatch[1], true);
    return Math.max(0, roundCop(num * 1_000_000));
  }

  // Mil / k
  const milMatch = raw.match(/(-?[\d.,\s]+)\s*(?:mil\b|k\b)/i);
  if (milMatch) {
    const num = parseNumericPart(milMatch[1], true);
    return Math.max(0, roundCop(num * 1_000));
  }

  const tokenMatch = raw.match(/-?[\d.,]+/);
  if (!tokenMatch) return 0;
  return Math.max(0, roundCop(parseNumericPart(tokenMatch[0], false)));
}

export function loanTotalBalance(loan: LoanEntity): number {
  return Math.max(
    0,
    roundCop(loan.capitalRemaining + loan.interestRemaining + loan.moraRemaining)
  );
}

export function formatMoney(value: number): string {
  const rounded = roundCop(value || 0);
  const abs = Math.abs(rounded);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-$${formatted}` : `$${formatted}`;
}

export const formatCOP = formatMoney;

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
  const digits = phone.replace(/\D/g, '').replace(/^00+/, '');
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
  const w = window as unknown as {
    AndroidFileBridge?: {
      saveTextFile?: (name: string, body: string, mime: string) => void;
    };
  };
  if (w.AndroidFileBridge?.saveTextFile) {
    w.AndroidFileBridge.saveTextFile(filename, content, mimeType);
    return;
  }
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
    /(?:prestamo|préstamo|monto|capital)\s+(?:de\s+)?\$?\s*([\d.,]+(?:\s*(?:millones|millón|millon|mil|k))?)/i
  );
  const interestMatch = text.match(
    /(?:al|interes|interés)\s+(\d+(?:[.,]\d+)?)\s*(?:%|por ciento)/i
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

  const parsedCapital = capitalMatch?.[1] ? parseCopAmount(capitalMatch[1]) : 0;

  return {
    name: extractedName || 'CLIENTE VOZ',
    identification:
      idMatch?.[1] || String(10000000 + (Date.now() % 89999999)),
    idType: lower.includes('nit') ? 'NIT' : 'DNI',
    phone: phoneMatch?.[1] || '3000000000',
    address: addressMatch?.[1]?.trim() || 'Dirección dictada por voz',
    capital: parsedCapital > 0 ? parsedCapital : 200000,
    rate:
      parseFloat((interestMatch?.[1] || '').replace(',', '.')) || 20,
    installments: Math.max(1, parseInt(installmentsMatch?.[1] || '20', 10) || 20),
    modality,
  };
}
