/**
 * Ruta Cobro — Analítica por Día, Semana, Mes, Año y Tabla de Estadísticas
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import { RutaCobroDb } from '../types/models';
import { loanTotalBalance, roundCop } from './formatters';

export type StatsGranularity = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';

export interface PeriodBounds {
  granularity: StatsGranularity;
  start: string;
  end: string;
  label: string;
}

export interface PeriodMetrics {
  key: string;
  label: string;
  start: string;
  end: string;
  collectedTotal: number;
  collectedCount: number;
  capitalRecovered: number;
  interestAndMora: number;
  loansCount: number;
  lentCapital: number;
  cashSales: number;
  creditSales: number;
  expensesTotal: number;
  netFlow: number;
  netProfit: number;
}

export interface PortfolioSnapshotStats {
  activeClients: number;
  overdueClients: number;
  totalPortfolioBalance: number;
  totalCapitalRemaining: number;
  totalInterestRemaining: number;
  totalMoraRemaining: number;
  tempPaymentsCount: number;
  tempPaymentsTotal: number;
  basesTotal: number;
  cashAvailableAllTime: number;
}

const SHORT_MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const FULL_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function parseIsoDate(dateStr: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((dateStr || '').trim());
  if (!m) return new Date();
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

export function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftAnchorDate(
  granularity: StatsGranularity,
  anchorDate: string,
  delta: number
): string {
  const dt = parseIsoDate(anchorDate);
  if (granularity === 'DAY') {
    dt.setDate(dt.getDate() + delta);
  } else if (granularity === 'WEEK') {
    dt.setDate(dt.getDate() + delta * 7);
  } else if (granularity === 'MONTH') {
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + delta);
  } else {
    dt.setFullYear(dt.getFullYear() + delta);
  }
  return toIsoDate(dt);
}

export function getPeriodBounds(
  granularity: StatsGranularity,
  anchorDate: string
): PeriodBounds {
  const dt = parseIsoDate(anchorDate);
  const y = dt.getFullYear();
  const m = dt.getMonth();

  if (granularity === 'DAY') {
    const iso = toIsoDate(dt);
    const dayName = SHORT_DAYS[dt.getDay()] || '';
    return {
      granularity,
      start: iso,
      end: iso,
      label: `${dayName} ${String(dt.getDate()).padStart(2, '0')} ${SHORT_MONTHS[m]} ${y}`,
    };
  }

  if (granularity === 'WEEK') {
    const dayOfWeek = dt.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(dt);
    monday.setDate(dt.getDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const start = toIsoDate(monday);
    const end = toIsoDate(sunday);
    return {
      granularity,
      start,
      end,
      label: `Sem ${start.slice(5)} al ${end.slice(5)}`,
    };
  }

  if (granularity === 'MONTH') {
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    return {
      granularity,
      start: toIsoDate(first),
      end: toIsoDate(last),
      label: `${FULL_MONTHS[m]} ${y}`,
    };
  }

  return {
    granularity: 'YEAR',
    start: `${y}-01-01`,
    end: `${y}-12-31`,
    label: `Año ${y}`,
  };
}

function inRange(rawDate: string | undefined, start: string, end: string): boolean {
  const d = String(rawDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return d >= start && d <= end;
}

export function computePeriodMetrics(
  db: RutaCobroDb,
  bounds: PeriodBounds,
  allowedClientIds?: Set<number> | null,
  allowedRoutes?: Set<string> | null
): PeriodMetrics {
  const { start, end, label } = bounds;

  const payments = db.payments.filter(
    (p) =>
      !p.isTemporary &&
      (!allowedClientIds || allowedClientIds.has(p.clientId)) &&
      inRange(p.date, start, end)
  );

  const loans = db.loans.filter(
    (l) =>
      (!allowedClientIds || allowedClientIds.has(l.clientId)) &&
      inRange(l.startDate, start, end)
  );

  const sales = db.sales.filter(
    (s) =>
      (!allowedClientIds || allowedClientIds.has(s.clientId)) &&
      inRange(s.date, start, end)
  );

  const expenses = db.expenses.filter(
    (e) =>
      (!allowedRoutes || allowedRoutes.size === 0 || true) &&
      inRange(e.date, start, end)
  );

  const collectedTotal = roundCop(payments.reduce((s, p) => s + p.amount, 0));
  const capitalRecovered = roundCop(
    payments.reduce((s, p) => s + (p.appliedCapital || 0), 0)
  );
  const interestAndMora = roundCop(
    payments.reduce(
      (s, p) => s + (p.appliedInterest || 0) + (p.appliedMora || 0),
      0
    )
  );
  const lentCapital = roundCop(loans.reduce((s, l) => s + l.capitalInitial, 0));
  const cashSales = roundCop(
    sales
      .filter((s) => s.saleType === 'CONTADO')
      .reduce((sum, s) => sum + s.total, 0)
  );
  const creditSales = roundCop(
    sales
      .filter((s) => s.saleType !== 'CONTADO')
      .reduce((sum, s) => sum + s.total, 0)
  );
  const expensesTotal = roundCop(expenses.reduce((s, e) => s + e.amount, 0));
  const netFlow = roundCop(collectedTotal + cashSales - expensesTotal);
  const netProfit = roundCop(
    interestAndMora + cashSales + creditSales - expensesTotal
  );

  return {
    key: `${start}_${end}`,
    label,
    start,
    end,
    collectedTotal,
    collectedCount: payments.length,
    capitalRecovered,
    interestAndMora,
    loansCount: loans.length,
    lentCapital,
    cashSales,
    creditSales,
    expensesTotal,
    netFlow,
    netProfit,
  };
}

export function computeComparativeSeries(
  db: RutaCobroDb,
  granularity: StatsGranularity,
  anchorDate: string,
  allowedClientIds?: Set<number> | null
): PeriodMetrics[] {
  const count = granularity === 'DAY' ? 7 : granularity === 'WEEK' ? 4 : granularity === 'MONTH' ? 6 : 4;
  const rows: PeriodMetrics[] = [];
  for (let offset = 0; offset < count; offset++) {
    const shifted = shiftAnchorDate(granularity, anchorDate, -offset);
    const bounds = getPeriodBounds(granularity, shifted);
    rows.push(computePeriodMetrics(db, bounds, allowedClientIds));
  }
  return rows;
}

export function computePortfolioSnapshotStats(
  db: RutaCobroDb,
  allowedClientIds?: Set<number> | null,
  allowedRoutes?: Set<string> | null
): PortfolioSnapshotStats {
  const clients = db.clients.filter(
    (c) => !c.isHidden && (!allowedClientIds || allowedClientIds.has(c.id))
  );
  const loans = db.loans.filter(
    (l) => !allowedClientIds || allowedClientIds.has(l.clientId)
  );
  const confirmedPays = db.payments.filter(
    (p) => !p.isTemporary && (!allowedClientIds || allowedClientIds.has(p.clientId))
  );
  const tempPays = db.payments.filter(
    (p) => p.isTemporary && (!allowedClientIds || allowedClientIds.has(p.clientId))
  );
  const bases = db.capitalBases.filter(
    (b) =>
      !allowedRoutes ||
      allowedRoutes.size === 0 ||
      allowedRoutes.has((b.routeCode || '').trim().toUpperCase())
  );
  const cashSales = db.sales
    .filter(
      (s) =>
        s.saleType === 'CONTADO' &&
        (!allowedClientIds || allowedClientIds.has(s.clientId))
    )
    .reduce((sum, s) => sum + s.total, 0);

  const overdueClientSet = new Set(
    loans.filter((l) => l.overdueInstallments > 0).map((l) => l.clientId)
  );

  const basesTotal = roundCop(bases.reduce((s, b) => s + b.amount, 0));
  const collectedAll = roundCop(confirmedPays.reduce((s, p) => s + p.amount, 0));
  const expensesAll = roundCop(db.expenses.reduce((s, e) => s + e.amount, 0));

  return {
    activeClients: clients.length,
    overdueClients: overdueClientSet.size,
    totalPortfolioBalance: roundCop(
      loans.reduce((s, l) => s + loanTotalBalance(l), 0)
    ),
    totalCapitalRemaining: roundCop(
      loans.reduce((s, l) => s + l.capitalRemaining, 0)
    ),
    totalInterestRemaining: roundCop(
      loans.reduce((s, l) => s + l.interestRemaining, 0)
    ),
    totalMoraRemaining: roundCop(
      loans.reduce((s, l) => s + l.moraRemaining, 0)
    ),
    tempPaymentsCount: tempPays.length,
    tempPaymentsTotal: roundCop(tempPays.reduce((s, p) => s + p.amount, 0)),
    basesTotal,
    cashAvailableAllTime: roundCop(
      basesTotal + collectedAll + cashSales - expensesAll
    ),
  };
}
