/**
 * Ruta Cobro — Analítica por Día, Semana, Mes, Año y Tabla de Estadísticas
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 */
import { PaymentEntity, RutaCobroDb } from '../types/models';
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
  anchorDate: string;
  label: string;
  shortLabel: string;
  start: string;
  end: string;
  collectedTotal: number;
  collectedCount: number;
  capitalRecovered: number;
  interestAndMora: number;
  loansCount: number;
  lentCapital: number;
  salesCount: number;
  cashSales: number;
  creditSales: number;
  totalPlaced: number;
  totalIncome: number;
  movementsCount: number;
  expensesTotal: number;
  netFlow: number;
  netProfit: number;
}

export interface PortfolioSnapshotStats {
  activeClients: number;
  clientsWithBalance: number;
  upToDateClients: number;
  overdueClients: number;
  upToDatePercent: number;
  recoveryPercent: number;
  totalPortfolioBalance: number;
  totalCapitalRemaining: number;
  totalInterestRemaining: number;
  totalMoraRemaining: number;
  totalCollectedAllTime: number;
  totalCashSalesAllTime: number;
  totalCreditSalesAllTime: number;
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
): PeriodBounds & { shortLabel: string } {
  const dt = parseIsoDate(anchorDate);
  const y = dt.getFullYear();
  const m = dt.getMonth();

  if (granularity === 'DAY') {
    const iso = toIsoDate(dt);
    const dayName = SHORT_DAYS[dt.getDay()] || '';
    const dayNum = String(dt.getDate()).padStart(2, '0');
    return {
      granularity,
      start: iso,
      end: iso,
      label: `${dayName} ${dayNum} ${SHORT_MONTHS[m]} ${y}`,
      shortLabel: `${dayName} ${dayNum} ${SHORT_MONTHS[m]}`,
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
    const monDay = String(monday.getDate()).padStart(2, '0');
    const sunDay = String(sunday.getDate()).padStart(2, '0');
    return {
      granularity,
      start,
      end,
      label: `Sem ${monDay} ${SHORT_MONTHS[monday.getMonth()]} - ${sunDay} ${SHORT_MONTHS[sunday.getMonth()]}`,
      shortLabel: `${monDay}/${String(monday.getMonth() + 1).padStart(2, '0')}-${sunDay}/${String(sunday.getMonth() + 1).padStart(2, '0')}`,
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
      shortLabel: `${SHORT_MONTHS[m]} ${String(y).slice(-2)}`,
    };
  }

  return {
    granularity: 'YEAR',
    start: `${y}-01-01`,
    end: `${y}-12-31`,
    label: `Año ${y}`,
    shortLabel: `${y}`,
  };
}

function inRange(rawDate: string | undefined, start: string, end: string): boolean {
  const d = String(rawDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return d >= start && d <= end;
}

function matchesAllowedRoutes(
  routeCode: string | undefined,
  allowedRoutes?: Set<string> | null
): boolean {
  if (!allowedRoutes || allowedRoutes.size === 0) return true;
  return allowedRoutes.has((routeCode || '').trim().toUpperCase());
}

export function computePeriodMetrics(
  db: RutaCobroDb,
  bounds: PeriodBounds & { shortLabel?: string; anchorDate?: string },
  allowedClientIds?: Set<number> | null,
  allowedRoutes?: Set<string> | null,
  paymentFilter?: ((p: PaymentEntity) => boolean) | null
): PeriodMetrics {
  const { start, end, label } = bounds;

  const payments = db.payments.filter(
    (p) =>
      !p.isTemporary &&
      (!allowedClientIds || allowedClientIds.has(p.clientId)) &&
      (!paymentFilter || paymentFilter(p)) &&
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
      matchesAllowedRoutes(e.routeCode, allowedRoutes) &&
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
  const totalIncome = roundCop(collectedTotal + cashSales);
  const totalPlaced = roundCop(lentCapital + creditSales);
  const netFlow = roundCop(totalIncome - expensesTotal);
  const netProfit = roundCop(
    interestAndMora + cashSales + creditSales - expensesTotal
  );

  return {
    key: `${start}_${end}`,
    anchorDate: bounds.anchorDate || start,
    label,
    shortLabel: bounds.shortLabel || label,
    start,
    end,
    collectedTotal,
    collectedCount: payments.length,
    capitalRecovered,
    interestAndMora,
    loansCount: loans.length,
    lentCapital,
    salesCount: sales.length,
    cashSales,
    creditSales,
    totalPlaced,
    totalIncome,
    movementsCount: payments.length + loans.length + sales.length,
    expensesTotal,
    netFlow,
    netProfit,
  };
}

export function computeComparativeSeries(
  db: RutaCobroDb,
  granularity: StatsGranularity,
  anchorDate: string,
  allowedClientIds?: Set<number> | null,
  allowedRoutes?: Set<string> | null,
  paymentFilter?: ((p: PaymentEntity) => boolean) | null
): PeriodMetrics[] {
  const count =
    granularity === 'DAY'
      ? 7
      : granularity === 'WEEK'
      ? 4
      : granularity === 'MONTH'
      ? 6
      : 4;
  const rows: PeriodMetrics[] = [];
  for (let offset = 0; offset < count; offset++) {
    const shifted = shiftAnchorDate(granularity, anchorDate, -offset);
    const bounds = getPeriodBounds(granularity, shifted);
    rows.push(
      computePeriodMetrics(
        db,
        { ...bounds, anchorDate: shifted },
        allowedClientIds,
        allowedRoutes,
        paymentFilter
      )
    );
  }
  return rows;
}

export function computePortfolioSnapshotStats(
  db: RutaCobroDb,
  allowedClientIds?: Set<number> | null,
  allowedRoutes?: Set<string> | null,
  paymentFilter?: ((p: PaymentEntity) => boolean) | null
): PortfolioSnapshotStats {
  const clients = db.clients.filter(
    (c) => !c.isHidden && (!allowedClientIds || allowedClientIds.has(c.id))
  );
  const activeClientIds = new Set(clients.map((c) => c.id));
  const loans = db.loans.filter(
    (l) => !allowedClientIds || allowedClientIds.has(l.clientId)
  );
  const confirmedPays = db.payments.filter(
    (p) =>
      !p.isTemporary &&
      (!allowedClientIds || allowedClientIds.has(p.clientId)) &&
      (!paymentFilter || paymentFilter(p))
  );
  const tempPays = db.payments.filter(
    (p) =>
      p.isTemporary &&
      (!allowedClientIds || allowedClientIds.has(p.clientId)) &&
      (!paymentFilter || paymentFilter(p))
  );
  const bases = db.capitalBases.filter((b) =>
    matchesAllowedRoutes(b.routeCode, allowedRoutes)
  );
  const scopedSales = db.sales.filter(
    (s) => !allowedClientIds || allowedClientIds.has(s.clientId)
  );
  const cashSales = scopedSales
    .filter((s) => s.saleType === 'CONTADO')
    .reduce((sum, s) => sum + s.total, 0);
  const creditSales = scopedSales
    .filter((s) => s.saleType !== 'CONTADO')
    .reduce((sum, s) => sum + s.total, 0);

  const clientBalanceMap = new Map<number, number>();
  const overdueClientSet = new Set<number>();
  for (const loan of loans) {
    if (!activeClientIds.has(loan.clientId)) continue;
    const bal = loanTotalBalance(loan);
    clientBalanceMap.set(
      loan.clientId,
      (clientBalanceMap.get(loan.clientId) || 0) + bal
    );
    if (bal > 0 && loan.overdueInstallments > 0) {
      overdueClientSet.add(loan.clientId);
    }
  }

  let clientsWithBalance = 0;
  for (const [, bal] of clientBalanceMap) {
    if (bal > 0) clientsWithBalance += 1;
  }

  const overdueClients = overdueClientSet.size;
  const upToDateClients = Math.max(0, clientsWithBalance - overdueClients);
  const upToDatePercent =
    clientsWithBalance > 0
      ? Math.round((upToDateClients / clientsWithBalance) * 100)
      : 100;

  const totalPortfolioBalance = roundCop(
    loans.reduce((s, l) => s + loanTotalBalance(l), 0)
  );
  const basesTotal = roundCop(bases.reduce((s, b) => s + b.amount, 0));
  const collectedAll = roundCop(confirmedPays.reduce((s, p) => s + p.amount, 0));
  const expensesAll = roundCop(
    db.expenses
      .filter((e) => matchesAllowedRoutes(e.routeCode, allowedRoutes))
      .reduce((s, e) => s + e.amount, 0)
  );

  const recoveryDenominator = collectedAll + totalPortfolioBalance;
  const recoveryPercent =
    recoveryDenominator > 0
      ? Math.min(100, Math.round((collectedAll / recoveryDenominator) * 100))
      : 0;

  return {
    activeClients: clients.length,
    clientsWithBalance,
    upToDateClients,
    overdueClients,
    upToDatePercent,
    recoveryPercent,
    totalPortfolioBalance,
    totalCapitalRemaining: roundCop(
      loans.reduce((s, l) => s + l.capitalRemaining, 0)
    ),
    totalInterestRemaining: roundCop(
      loans.reduce((s, l) => s + l.interestRemaining, 0)
    ),
    totalMoraRemaining: roundCop(
      loans.reduce((s, l) => s + l.moraRemaining, 0)
    ),
    totalCollectedAllTime: collectedAll,
    totalCashSalesAllTime: roundCop(cashSales),
    totalCreditSalesAllTime: roundCop(creditSales),
    tempPaymentsCount: tempPays.length,
    tempPaymentsTotal: roundCop(tempPays.reduce((s, p) => s + p.amount, 0)),
    basesTotal,
    cashAvailableAllTime: roundCop(
      basesTotal + collectedAll + cashSales - expensesAll
    ),
  };
}
