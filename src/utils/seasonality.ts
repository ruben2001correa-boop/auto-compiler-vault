/**
 * Ruta Cobro — Sistema de Temporada y Mensajes Contextuales
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import { ClientWithLoans } from '../types/models';
import { formatMoney } from './formatters';

export type SeasonId =
  | 'NAVIDAD'
  | 'ANO_NUEVO'
  | 'DIA_DE_REYES'
  | 'SEMANA_SANTA'
  | 'ESTANDAR';

export interface SeasonTheme {
  headerBgClass: string;
  headerAccentBorderClass: string;
  headerSubtextClass: string;
  headerBadgeClass: string;
  heroGradientClass: string;
  bannerBgClass: string;
  bannerBorderClass: string;
  bannerTextClass: string;
  bannerButtonClass: string;
  receiptHeaderBgClass: string;
  receiptPillClass: string;
}

export interface SeasonInfo {
  id: SeasonId;
  key: string;
  label: string;
  badgeLabel: string;
  shortSubtitle: string;
  isSeasonal: boolean;
  theme: SeasonTheme;
}

export interface ClientBehaviorInfo {
  tier: 'EXCELENTE' | 'BUENO' | 'ATENCION';
  isGoodClient: boolean;
  badgeLabel: string;
}

export interface ContextualMessageTemplate {
  id: string;
  title: string;
  body: string;
  isSeasonal: boolean;
  audience: 'BUEN_CLIENTE' | 'GENERAL' | 'ATRASO';
}

export interface SeasonalGreetingRecord {
  sentAt: number;
  note?: string;
}

export type SeasonalGreetingsMap = Record<
  string,
  Record<number, SeasonalGreetingRecord>
>;

export const STORAGE_SEASONAL_GREETINGS_KEY =
  'rutacobro_seasonal_greetings_v1';

export function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function dayIndex(d: Date): number {
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  );
}

const STANDARD_THEME: SeasonTheme = {
  headerBgClass: 'bg-[#C62828]',
  headerAccentBorderClass: 'border-b border-[#B71C1C]',
  headerSubtextClass: 'text-red-100',
  headerBadgeClass: 'bg-white/20 text-white',
  heroGradientClass: 'bg-gradient-to-b from-[#C62828] to-[#D32F2F]',
  bannerBgClass: 'bg-white',
  bannerBorderClass: 'border-neutral-200',
  bannerTextClass: 'text-neutral-900',
  bannerButtonClass: 'bg-[#C62828] text-white',
  receiptHeaderBgClass: 'bg-gradient-to-b from-red-50/60 to-white',
  receiptPillClass: 'bg-[#C62828] text-white',
};

export function getActiveSeason(now: Date = new Date()): SeasonInfo {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  const day = now.getDate();

  // Año Nuevo: 29 dic al 3 ene (comparten misma clave de temporada anual)
  if ((month === 11 && day >= 29) || (month === 0 && day <= 3)) {
    const celebrationYear = month === 11 ? year + 1 : year;
    return {
      id: 'ANO_NUEVO',
      key: `ANO_NUEVO_${celebrationYear}`,
      label: 'Año Nuevo',
      badgeLabel: `Año Nuevo ${celebrationYear}`,
      shortSubtitle:
        'Saludos de cierre e inicio de año para tus buenos clientes',
      isSeasonal: true,
      theme: {
        headerBgClass: 'bg-[#0F172A]',
        headerAccentBorderClass: 'border-b-2 border-amber-400',
        headerSubtextClass: 'text-amber-100',
        headerBadgeClass: 'bg-amber-400 text-neutral-950',
        heroGradientClass: 'bg-gradient-to-b from-[#0F172A] to-[#1E293B]',
        bannerBgClass: 'bg-amber-50',
        bannerBorderClass: 'border-amber-300',
        bannerTextClass: 'text-neutral-900',
        bannerButtonClass: 'bg-[#0F172A] text-amber-300',
        receiptHeaderBgClass: 'bg-gradient-to-b from-amber-50/80 to-white',
        receiptPillClass: 'bg-[#0F172A] text-amber-300',
      },
    };
  }

  // Día de Reyes: 4 al 12 de enero (cubre el 6 de enero y puente de Reyes)
  if (month === 0 && day >= 4 && day <= 12) {
    return {
      id: 'DIA_DE_REYES',
      key: `DIA_DE_REYES_${year}`,
      label: 'Día de Reyes',
      badgeLabel: 'Día de Reyes',
      shortSubtitle: 'Saludos cercanos y respetuosos para tu ruta en Reyes',
      isSeasonal: true,
      theme: {
        headerBgClass: 'bg-[#312E81]',
        headerAccentBorderClass: 'border-b-2 border-amber-300',
        headerSubtextClass: 'text-indigo-100',
        headerBadgeClass: 'bg-amber-300 text-indigo-950',
        heroGradientClass: 'bg-gradient-to-b from-[#312E81] to-[#3730A3]',
        bannerBgClass: 'bg-indigo-50',
        bannerBorderClass: 'border-indigo-300',
        bannerTextClass: 'text-indigo-950',
        bannerButtonClass: 'bg-[#312E81] text-white',
        receiptHeaderBgClass: 'bg-gradient-to-b from-indigo-50/75 to-white',
        receiptPillClass: 'bg-[#312E81] text-white',
      },
    };
  }

  // Navidad: 1 al 28 de diciembre
  if (month === 11 && day <= 28) {
    return {
      id: 'NAVIDAD',
      key: `NAVIDAD_${year}`,
      label: 'Navidad',
      badgeLabel: 'Navidad',
      shortSubtitle:
        'Agradecimiento navideño y saludos para tus clientes cumplidos',
      isSeasonal: true,
      theme: {
        headerBgClass: 'bg-[#B71C1C]',
        headerAccentBorderClass: 'border-b-2 border-[#1B5E20]',
        headerSubtextClass: 'text-amber-100',
        headerBadgeClass: 'bg-[#1B5E20] text-amber-200',
        heroGradientClass: 'bg-gradient-to-b from-[#B71C1C] to-[#8E1515]',
        bannerBgClass: 'bg-emerald-50',
        bannerBorderClass: 'border-emerald-300',
        bannerTextClass: 'text-emerald-950',
        bannerButtonClass: 'bg-[#1B5E20] text-white',
        receiptHeaderBgClass: 'bg-gradient-to-b from-emerald-50/75 to-white',
        receiptPillClass: 'bg-[#1B5E20] text-white',
      },
    };
  }

  // Semana Santa: Domingo de Ramos (Pascua - 7 días) al Domingo de Resurrección
  const easter = getEasterSunday(year);
  const currentIdx = dayIndex(now);
  const easterIdx = dayIndex(easter);
  if (currentIdx >= easterIdx - 7 && currentIdx <= easterIdx) {
    return {
      id: 'SEMANA_SANTA',
      key: `SEMANA_SANTA_${year}`,
      label: 'Semana Santa',
      badgeLabel: 'Semana Santa',
      shortSubtitle:
        'Mensajes cordiales y respetuosos para la semana de descanso',
      isSeasonal: true,
      theme: {
        headerBgClass: 'bg-[#4A1D5A]',
        headerAccentBorderClass: 'border-b-2 border-amber-200',
        headerSubtextClass: 'text-purple-100',
        headerBadgeClass: 'bg-amber-100 text-[#4A1D5A]',
        heroGradientClass: 'bg-gradient-to-b from-[#4A1D5A] to-[#3B1549]',
        bannerBgClass: 'bg-stone-50',
        bannerBorderClass: 'border-purple-200',
        bannerTextClass: 'text-neutral-900',
        bannerButtonClass: 'bg-[#4A1D5A] text-white',
        receiptHeaderBgClass: 'bg-gradient-to-b from-purple-50/60 to-white',
        receiptPillClass: 'bg-[#4A1D5A] text-white',
      },
    };
  }

  return {
    id: 'ESTANDAR',
    key: `ESTANDAR_${year}`,
    label: 'Operación Estándar',
    badgeLabel: '',
    shortSubtitle: '',
    isSeasonal: false,
    theme: STANDARD_THEME,
  };
}

export function evaluateClientBehavior(
  item: ClientWithLoans,
  confirmedPaymentsCount: number
): ClientBehaviorInfo {
  const hasNoArrears =
    item.totalOverdueCount === 0 &&
    item.maxDaysOverdue === 0 &&
    item.totalMora === 0;
  const paidInstallments = item.primaryLoan?.paidInstallments ?? 0;

  if (
    hasNoArrears &&
    (item.client.isFavorite ||
      item.client.isRenewed ||
      paidInstallments >= 3 ||
      confirmedPaymentsCount >= 3)
  ) {
    return {
      tier: 'EXCELENTE',
      isGoodClient: true,
      badgeLabel: 'Buen cliente',
    };
  }

  if (
    hasNoArrears &&
    (paidInstallments >= 1 || confirmedPaymentsCount >= 1 || item.totalBalance === 0)
  ) {
    return {
      tier: 'BUENO',
      isGoodClient: true,
      badgeLabel: 'Al día',
    };
  }

  if (hasNoArrears) {
    return {
      tier: 'BUENO',
      isGoodClient: true,
      badgeLabel: 'Al día',
    };
  }

  return {
    tier: 'ATENCION',
    isGoodClient: false,
    badgeLabel: 'Con atraso',
  };
}

export function getContextualTemplates(
  season: SeasonInfo,
  behavior: ClientBehaviorInfo
): {
  seasonalTemplates: ContextualMessageTemplate[];
  standardTemplates: ContextualMessageTemplate[];
  recommendedId: string;
} {
  const standardTemplates: ContextualMessageTemplate[] = [
    {
      id: 'std-day',
      title: 'Buenos días · Cuota y saldo',
      body: 'Hola {nombre}, buenos días. Te recordamos tu cuota de {cuota} y tu saldo actual de {saldo}. ¡Gracias por tu atención!',
      isSeasonal: false,
      audience: 'GENERAL',
    },
    {
      id: 'std-afternoon',
      title: 'Buenas tardes · Recordatorio',
      body: 'Hola {nombre}, buenas tardes. Te saludamos para recordarte tu cuota de {cuota}. Saldo pendiente: {saldo}.',
      isSeasonal: false,
      audience: 'GENERAL',
    },
    {
      id: 'std-night',
      title: 'Buenas noches · Estado',
      body: 'Hola {nombre}, buenas noches. Te compartimos el estado de tu cuenta: cuota {cuota} y saldo actual {saldo}.',
      isSeasonal: false,
      audience: 'GENERAL',
    },
    {
      id: 'std-good',
      title: 'Agradecimiento buen pago',
      body: 'Hola {nombre}, muchas gracias por tu cumplimiento y puntualidad. Tu crédito va al día con saldo actual de {saldo}. ¡Seguimos a tu orden!',
      isSeasonal: false,
      audience: 'BUEN_CLIENTE',
    },
    {
      id: 'std-reminder',
      title: 'Recordatorio amable',
      body: 'Hola {nombre}, recordatorio cordial de tu crédito: valor cuota {cuota}, saldo total {saldo}. Quedamos atentos.',
      isSeasonal: false,
      audience: 'GENERAL',
    },
  ];

  let seasonalTemplates: ContextualMessageTemplate[] = [];

  if (season.id === 'NAVIDAD') {
    seasonalTemplates = [
      {
        id: 'nav-buen-cliente',
        title: 'Saludo Navidad · Buen Cliente',
        body: 'Hola {nombre}, en esta Navidad queremos agradecerte de corazón por tu cumplimiento y confianza durante el año. ¡Te deseamos una Feliz Navidad llena de paz, salud y alegría junto a tu familia!',
        isSeasonal: true,
        audience: 'BUEN_CLIENTE',
      },
      {
        id: 'nav-saldo',
        title: 'Navidad + Estado de cuenta',
        body: 'Hola {nombre}, ¡Feliz Navidad! Pasamos a dejarte un saludo especial y recordarte tu cuenta: cuota {cuota}, saldo actual {saldo}. ¡Felices fiestas!',
        isSeasonal: true,
        audience: 'GENERAL',
      },
      {
        id: 'nav-atraso',
        title: 'Navidad · Recordatorio respetuoso',
        body: 'Hola {nombre}, deseamos que tengas una tranquila Navidad en familia. Con aprecio te recordamos tu cuota de {cuota} (saldo {saldo}) para ponernos al día cuando puedas.',
        isSeasonal: true,
        audience: 'ATRASO',
      },
    ];
  } else if (season.id === 'ANO_NUEVO') {
    seasonalTemplates = [
      {
        id: 'anu-buen-cliente',
        title: 'Saludo Año Nuevo · Buen Cliente',
        body: 'Hola {nombre}, ¡Feliz Año Nuevo! Muchas gracias por tu excelente cumplimiento y confianza. Te deseamos un año próspero, con salud, trabajo y muchas bendiciones.',
        isSeasonal: true,
        audience: 'BUEN_CLIENTE',
      },
      {
        id: 'anu-saldo',
        title: 'Año Nuevo + Estado de cuenta',
        body: 'Hola {nombre}, ¡próspero Año Nuevo! Te enviamos un saludo cordial y el resumen de tu crédito: cuota {cuota} y saldo actual {saldo}.',
        isSeasonal: true,
        audience: 'GENERAL',
      },
      {
        id: 'anu-atraso',
        title: 'Año Nuevo · Recordatorio cordial',
        body: 'Hola {nombre}, te deseamos un bendecido inicio de año. Cordialmente te recordamos revisar tu cuota de {cuota} (saldo {saldo}) para arrancar el año al día.',
        isSeasonal: true,
        audience: 'ATRASO',
      },
    ];
  } else if (season.id === 'DIA_DE_REYES') {
    seasonalTemplates = [
      {
        id: 'rey-buen-cliente',
        title: 'Saludo Día de Reyes · Buen Cliente',
        body: 'Hola {nombre}, ¡feliz Día de Reyes! Agradecemos mucho tu cumplimiento y confianza. Que este nuevo año llegue lleno de tranquilidad y bendiciones para tu hogar.',
        isSeasonal: true,
        audience: 'BUEN_CLIENTE',
      },
      {
        id: 'rey-saldo',
        title: 'Reyes + Recordatorio',
        body: 'Hola {nombre}, esperamos que disfrutes este Día de Reyes en familia. Te recordamos tu cuota de {cuota} y saldo actual de {saldo}. ¡Un saludo cordial!',
        isSeasonal: true,
        audience: 'GENERAL',
      },
    ];
  } else if (season.id === 'SEMANA_SANTA') {
    seasonalTemplates = [
      {
        id: 'ss-buen-cliente',
        title: 'Semana Santa · Saludo respetuoso',
        body: 'Hola {nombre}, te deseamos unos días de mucha paz, descanso y reflexión en esta Semana Santa. Agradecemos sinceramente tu confianza y cumplimiento.',
        isSeasonal: true,
        audience: 'BUEN_CLIENTE',
      },
      {
        id: 'ss-saldo',
        title: 'Semana Santa + Estado de cuenta',
        body: 'Hola {nombre}, esperamos que estés muy bien en esta Semana Santa. Con respeto te compartimos tu estado de cuenta: cuota {cuota}, saldo {saldo}. Quedamos atentos.',
        isSeasonal: true,
        audience: 'GENERAL',
      },
    ];
  }

  let recommendedId = 'std-day';
  if (season.isSeasonal && seasonalTemplates.length > 0) {
    if (behavior.isGoodClient) {
      recommendedId =
        seasonalTemplates.find((t) => t.audience === 'BUEN_CLIENTE')?.id ||
        seasonalTemplates[0].id;
    } else {
      recommendedId =
        seasonalTemplates.find((t) => t.audience === 'ATRASO')?.id ||
        seasonalTemplates.find((t) => t.audience === 'GENERAL')?.id ||
        seasonalTemplates[0].id;
    }
  } else if (behavior.tier === 'EXCELENTE') {
    recommendedId = 'std-good';
  }

  return { seasonalTemplates, standardTemplates, recommendedId };
}

export function formatTemplateBody(
  body: string,
  clientItem: ClientWithLoans
): string {
  const quota = clientItem.primaryLoan?.installmentAmount ?? 0;
  return body
    .replace(/\{nombre\}/g, clientItem.client.name)
    .replace(/\{saldo\}/g, formatMoney(clientItem.totalBalance))
    .replace(/\{cuota\}/g, formatMoney(quota))
    .replace(/\{capital\}/g, formatMoney(clientItem.totalCapital))
    .replace(/\{mora\}/g, formatMoney(clientItem.totalMora));
}

export function loadSeasonalGreetingsMap(
  storageKey: string = STORAGE_SEASONAL_GREETINGS_KEY
): SeasonalGreetingsMap {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SeasonalGreetingsMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSeasonalGreetingsMap(
  map: SeasonalGreetingsMap,
  storageKey: string = STORAGE_SEASONAL_GREETINGS_KEY
): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}
