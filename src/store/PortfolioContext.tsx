/**
 * Ruta Cobro — Estado global de cartera, sesión por celular y sincronización D1
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 * Nota operativa: la demo de 3 días nunca restringe la compra/renovación de 30 días ni la sincronización D1.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccountEntity,
  ClientEntity,
  ClientWithLoans,
  DisplaySettings,
  DrawerFilterMode,
  DuplicateCheckResult,
  LoanEntity,
  MessageTemplateEntity,
  PaymentEntity,
  PositionSort,
  ProductEntity,
  RaffleEntity,
  RutaCobroDb,
  SaleCartItem,
  SaleEntity,
} from '../types/models';
import {
  COLOMBIA_HOLIDAYS_2026,
  DEFAULT_DISPLAY_SETTINGS,
  MEXICO_HOLIDAYS_2026,
  PERU_HOLIDAYS_2026,
  createSeedDb,
} from '../data/seedData';
import {
  dayOfWeekName,
  formatMoney,
  loanTotalBalance,
  parseVoiceClientText,
  roundCop,
  todayString,
} from '../utils/formatters';
import {
  STORAGE_KEY_PENDING_SYNC,
  STORAGE_KEY_PRE_RESTORE,
  buildMovimientosPayload,
  cleanColombianPhone,
  getStoredCollectorName,
  getStoredPhone,
  isValidColombianMobile,
  sanitizePlainText,
  setStoredCollectorName,
  setStoredPhone,
  syncCarteraToD1,
} from '../services/workerApi';

export interface PreRestoreBackupMeta {
  savedAt: string;
  clientsCount: number;
  loansCount: number;
  paymentsCount: number;
}

const STORAGE_DB_KEY = 'rutacobro_db_v1';
const STORAGE_SESSION_KEY = 'rutacobro_session_v1';
const STORAGE_SETTINGS_KEY = 'rutacobro_settings_v1';

interface SessionState {
  loggedInUser: string | null;
  routeCode: string;
}

function nextId(items: Array<{ id: number }>): number {
  return items.reduce((max, x) => (x.id > max ? x.id : max), 0) + 1;
}

function loadInitialDb(): RutaCobroDb {
  try {
    const raw = localStorage.getItem(STORAGE_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RutaCobroDb>;
      if (
        Array.isArray(parsed.clients) &&
        Array.isArray(parsed.loans) &&
        Array.isArray(parsed.accounts)
      ) {
        const seed = createSeedDb();
        const merged: RutaCobroDb = {
          ...seed,
          ...parsed,
        };
        // Migrate unscaled legacy non-COP seed records if user has not switched to COP yet
        const hasLegacySeed =
          merged.loans.some(
            (l) => l.code === 'CR-1001' && l.capitalInitial === 200
          ) && !merged.loans.some((l) => l.capitalInitial >= 10000);
        if (hasLegacySeed) {
          return {
            ...merged,
            loans: merged.loans.map((l) => ({
              ...l,
              capitalInitial: roundCop(l.capitalInitial * 1000),
              capitalRemaining: roundCop(l.capitalRemaining * 1000),
              interestRemaining: roundCop(l.interestRemaining * 1000),
              moraRemaining: roundCop(l.moraRemaining * 1000),
              installmentAmount: roundCop(l.installmentAmount * 1000),
            })),
            payments: merged.payments.map((p) => ({
              ...p,
              amount: roundCop(p.amount * 1000),
              appliedMora: roundCop(p.appliedMora * 1000),
              appliedInterest: roundCop(p.appliedInterest * 1000),
              appliedCapital: roundCop(p.appliedCapital * 1000),
              balanceAfter: roundCop(p.balanceAfter * 1000),
            })),
            products: merged.products.map((pr) =>
              pr.price < 1000
                ? {
                    ...pr,
                    price: roundCop(pr.price * 1000),
                    costPrice: roundCop(pr.costPrice * 1000),
                  }
                : pr
            ),
            sales: merged.sales.map((s) =>
              s.total < 1000
                ? {
                    ...s,
                    subtotal: roundCop(s.subtotal * 1000),
                    additional: roundCop(s.additional * 1000),
                    discount: roundCop(s.discount * 1000),
                    tax: roundCop(s.tax * 1000),
                    total: roundCop(s.total * 1000),
                  }
                : s
            ),
            expenses: merged.expenses.map((e) =>
              e.amount < 1000 ? { ...e, amount: roundCop(e.amount * 1000) } : e
            ),
            capitalBases: merged.capitalBases.map((b) =>
              b.amount < 10000
                ? { ...b, amount: roundCop(b.amount * 1000) }
                : b
            ),
            raffles: merged.raffles.map((r) =>
              r.ticketPrice < 1000
                ? { ...r, ticketPrice: roundCop(r.ticketPrice * 1000) }
                : r
            ),
          };
        }
        return merged;
      }
    }
  } catch {
    // fallback to seed
  }
  return createSeedDb();
}

function loadInitialSession(): SessionState {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionState>;
      const storedTel = getStoredPhone();
      const storedName = getStoredCollectorName();
      return {
        loggedInUser:
          parsed.loggedInUser ?? (isValidColombianMobile(storedTel) ? storedName || storedTel : null),
        routeCode: parsed.routeCode || 'RUTA-01',
      };
    }
    const storedTel = getStoredPhone();
    if (isValidColombianMobile(storedTel)) {
      return {
        loggedInUser: getStoredCollectorName() || storedTel,
        routeCode: 'RUTA-01',
      };
    }
  } catch {
    // ignore
  }
  return { loggedInUser: null, routeCode: 'RUTA-01' };
}

function loadInitialSettings(): DisplaySettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_DISPLAY_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_DISPLAY_SETTINGS;
}

function allocatePayment(
  loan: LoanEntity,
  amount: number,
  criteria: string
): { mora: number; interest: number; capital: number } {
  let rem = roundCop(amount);
  let appliedMora = 0;
  let appliedInterest = 0;
  let appliedCapital = 0;

  const payMora = () => {
    const pay = Math.min(rem, roundCop(loan.moraRemaining));
    appliedMora = roundCop(appliedMora + pay);
    rem = roundCop(rem - pay);
  };
  const payInterest = () => {
    const pay = Math.min(rem, roundCop(loan.interestRemaining));
    appliedInterest = roundCop(appliedInterest + pay);
    rem = roundCop(rem - pay);
  };
  const payCapital = () => {
    const pay = Math.min(rem, roundCop(loan.capitalRemaining));
    appliedCapital = roundCop(appliedCapital + pay);
    rem = roundCop(rem - pay);
  };

  if (criteria === 'Interes >Capital' || criteria === 'Pagar Intereses') {
    payInterest();
    payCapital();
    payMora();
  } else if (criteria === 'Pagar Capital') {
    payCapital();
    payInterest();
    payMora();
  } else {
    payMora();
    payInterest();
    payCapital();
  }

  return { mora: appliedMora, interest: appliedInterest, capital: appliedCapital };
}

function applyAllocationToLoan(
  loan: LoanEntity,
  amount: number,
  allocation: { mora: number; interest: number; capital: number },
  includeArrears: boolean
): LoanEntity {
  const newMora = Math.max(0, roundCop(loan.moraRemaining - allocation.mora));
  const newInterest = Math.max(
    0,
    roundCop(loan.interestRemaining - allocation.interest)
  );
  const newCapital = Math.max(
    0,
    roundCop(loan.capitalRemaining - allocation.capital)
  );
  const totalAfter = newMora + newInterest + newCapital;
  const cuotasCubiertas =
    loan.installmentAmount > 0
      ? Math.max(1, Math.floor(roundCop(amount) / loan.installmentAmount))
      : 1;
  const newPaid =
    totalAfter <= 0
      ? loan.totalInstallments
      : Math.min(loan.totalInstallments, loan.paidInstallments + cuotasCubiertas);
  const newOverdue =
    totalAfter <= 0
      ? 0
      : includeArrears
      ? Math.max(0, loan.overdueInstallments - cuotasCubiertas)
      : Math.max(0, loan.overdueInstallments - 1);
  const newDaysOverdue =
    newOverdue === 0 ? 0 : Math.max(0, loan.daysOverdue - cuotasCubiertas);

  return {
    ...loan,
    capitalRemaining: newCapital,
    interestRemaining: newInterest,
    moraRemaining: newMora,
    paidInstallments: newPaid,
    overdueInstallments: newOverdue,
    daysOverdue: newDaysOverdue,
  };
}

export interface PortfolioContextValue {
  db: RutaCobroDb;
  session: SessionState;
  settings: DisplaySettings;
  toast: string | null;
  showToast: (msg: string) => void;
  // Route filters
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  showAllClients: boolean;
  setShowAllClients: (v: boolean) => void;
  selectedGroup: string;
  setSelectedGroup: (g: string) => void;
  positionSort: PositionSort;
  setPositionSort: (s: PositionSort) => void;
  drawerFilterMode: DrawerFilterMode;
  minNoPayDays: number;
  setDrawerFilterMode: (mode: DrawerFilterMode, minDays?: number) => void;
  // Derived
  allClientsWithLoans: ClientWithLoans[];
  filteredRouteClients: ClientWithLoans[];
  availableGroups: string[];
  totalPortfolioBalance: number;
  tempPaymentsCount: number;
  // Auth
  login: (username: string, password: string) => { ok: boolean; error?: string };
  loginByPhone: (
    phone: string,
    collectorName?: string,
    routeCode?: string
  ) => { ok: boolean; phone: string; name: string; error?: string };
  quickSocialLogin: (provider: string) => void;
  createAccount: (
    account: Omit<AccountEntity, 'id'>,
    setActive?: boolean
  ) => { ok: boolean; error?: string };
  updateAccount: (account: AccountEntity) => void;
  deleteAccount: (id: number) => void;
  switchUserAccount: (account: AccountEntity) => void;
  logout: () => void;
  // Client actions
  checkDuplicateIdentification: (
    identification: string,
    excludeClientId?: number | null
  ) => DuplicateCheckResult;
  checkDuplicatePhone: (
    phone: string,
    excludeClientId?: number | null
  ) => DuplicateCheckResult;
  saveClient: (params: {
    client: Omit<ClientEntity, 'id' | 'createdAt'> & { id?: number; createdAt?: number };
    initialLoan?: Omit<LoanEntity, 'id' | 'clientId' | 'createdAt'> | null;
    pendingPhotos?: Array<{ uri: string; description: string }>;
    pendingReferences?: Array<{ name: string; phone: string; address: string }>;
  }) => number;
  createClientFromVoice: (rawText: string) => { ok: boolean; clientId?: number; error?: string };
  saveRoutingOrder: (orderedClientIds: number[]) => void;
  setClientHidden: (clientId: number, hidden: boolean) => void;
  toggleFavorite: (clientId: number) => void;
  scheduleClient: (clientId: number, date: string, note: string) => void;
  transferClient: (clientId: number, newRouteCode: string) => void;
  recoverClient: (clientId: number) => void;
  updateClientLocation: (
    clientId: number,
    lat: number,
    lng: number,
    resolvedAddress?: string
  ) => void;
  addClientPhoto: (clientId: number, uri: string, description: string) => void;
  deleteClientPhoto: (photoId: number) => void;
  addClientReference: (
    clientId: number,
    name: string,
    phone: string,
    address: string
  ) => void;
  deleteClientReference: (refId: number) => void;
  addNote: (clientId: number, content: string) => void;
  deleteNote: (noteId: number) => void;
  // Loans & Payments
  addNewLoanForClient: (params: {
    clientId: number;
    capital: number;
    interestRate: number;
    installments: number;
    modality: string;
    note: string;
    startDate?: string;
    nextDueDate?: string;
    insuranceOrPaper?: number;
    customInstallmentAmount?: number | null;
  }) => void;
  addAdditionalToLoan: (
    loanId: number,
    additionalCapital: number,
    interestPercent: number,
    note: string
  ) => void;
  deleteLoan: (loanId: number) => void;
  registerPayment: (params: {
    clientId: number;
    loanId: number;
    amount: number;
    paymentMethod: string;
    paymentType: string;
    criteria: string;
    includeArrears: boolean;
    date: string;
    note: string;
    isTemporary: boolean;
  }) => { ok: boolean; error?: string };
  confirmTemporaryPayment: (paymentId: number) => void;
  updateTemporaryPayment: (
    paymentId: number,
    patch: {
      amount: number;
      paymentMethod: string;
      date: string;
      note: string;
    }
  ) => { ok: boolean; error?: string };
  syncAllTemporaryPayments: () => void;
  deleteTemporaryPayment: (paymentId: number) => void;
  // Sales & Inventory
  registerSale: (params: {
    clientId: number;
    date: string;
    saleType: 'CREDITO' | 'CONTADO';
    periodicity: string;
    installments: number;
    phone: string;
    internalCode: string;
    note: string;
    items: SaleCartItem[];
    additional: number;
    discount: number;
    tax: number;
  }) => void;
  addProduct: (p: Omit<ProductEntity, 'id'>) => void;
  updateProduct: (p: ProductEntity) => void;
  deleteProduct: (id: number) => void;
  restockProduct: (productId: number, qty: number) => void;
  registerInventoryPurchase: (params: {
    productId: number;
    supplier: string;
    quantity: number;
    unitCost: number;
    note: string;
  }) => void;
  addCatalogMeta: (type: 'MARCA' | 'CATEGORIA' | 'PROVEEDOR', name: string) => void;
  deleteCatalogMeta: (id: number) => void;
  // Admin, Cash, Settings, Templates, Holidays, Raffles, Backup
  addCapitalBase: (amount: number, description: string, date: string) => void;
  deleteCapitalBase: (id: number) => void;
  addExpense: (
    description: string,
    amount: number,
    category: string,
    photoUri?: string
  ) => void;
  deleteExpense: (id: number) => void;
  addRaffle: (r: Omit<RaffleEntity, 'id' | 'soldTickets' | 'createdAt'>) => void;
  sellRaffleTicket: (raffleId: number) => void;
  deleteRaffle: (id: number) => void;
  addMessageTemplate: (title: string, body: string) => void;
  updateMessageTemplate: (t: MessageTemplateEntity) => void;
  deleteMessageTemplate: (id: number) => void;
  addHoliday: (date: string, name: string) => void;
  deleteHoliday: (id: number) => void;
  loadPresetHolidays: (country: 'CO' | 'MX' | 'PE') => void;
  updateSettings: (partial: Partial<DisplaySettings>) => void;
  setRouteCode: (code: string) => void;
  cycleFontScale: () => void;
  exportBackupJson: () => string;
  restoreBackupJson: (jsonText: string) => { ok: boolean; message: string };
  // Cloudflare D1 sync & restore
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending' | 'error';
  lastSyncAt: string | null;
  lastSyncError: string | null;
  syncNow: (overridePhone?: string) => Promise<boolean>;
  restoreCloudBackup: (
    clientes: ClientEntity[],
    movimientos: Array<Record<string, unknown>>
  ) => { ok: boolean; message: string };
  preRestoreBackupMeta: PreRestoreBackupMeta | null;
  rollbackPreRestoreBackup: () => { ok: boolean; message: string };
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [db, setDb] = useState<RutaCobroDb>(loadInitialDb);
  const [session, setSession] = useState<SessionState>(loadInitialSession);
  const [settings, setSettings] = useState<DisplaySettings>(loadInitialSettings);
  const [toast, setToast] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [showAllClients, setShowAllClients] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState('TODOS');
  const [positionSort, setPositionSort] = useState<PositionSort>('POSITION_ASC');
  const [drawerFilterMode, setDrawerFilterModeState] =
    useState<DrawerFilterMode>('ALL');
  const [minNoPayDays, setMinNoPayDays] = useState(3);

  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'pending' | 'error'
  >('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [preRestoreBackupMeta, setPreRestoreBackupMeta] =
    useState<PreRestoreBackupMeta | null>(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_PRE_RESTORE);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<PreRestoreBackupMeta & { db?: RutaCobroDb }>;
        if (!parsed?.savedAt || !parsed?.db) return null;
        return {
          savedAt: parsed.savedAt,
          clientsCount: parsed.clientsCount ?? parsed.db.clients?.length ?? 0,
          loansCount: parsed.loansCount ?? parsed.db.loans?.length ?? 0,
          paymentsCount: parsed.paymentsCount ?? parsed.db.payments?.length ?? 0,
        };
      } catch {
        return null;
      }
    });

  const hasHydratedRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  const latestDbRef = useRef(db);
  latestDbRef.current = db;
  const syncTimerRef = useRef<number | null>(null);
  const idleSyncHandleRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const isSyncingRef = useRef(false);

  const performCloudSync = useCallback(async (overridePhone?: string): Promise<boolean> => {
    const phone = cleanColombianPhone(overridePhone || getStoredPhone());
    if (!isValidColombianMobile(phone)) {
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('pending');
      setLastSyncError('Sin conexión. Se sincronizará al recuperar señal.');
      return false;
    }
    if (isSyncingRef.current) return false;

    isSyncingRef.current = true;
    setSyncStatus('syncing');
    setLastSyncError(null);

    const snapshot = latestDbRef.current;
    const res = await syncCarteraToD1({
      telefono: phone,
      clientes: snapshot.clients,
      movimientos: buildMovimientosPayload(snapshot),
    });

    isSyncingRef.current = false;

    if (res.ok) {
      retryAttemptRef.current = 0;
      try {
        localStorage.removeItem(STORAGE_KEY_PENDING_SYNC);
      } catch {
        // ignore
      }
      setSyncStatus('synced');
      setLastSyncAt(res.actualizadoEn || new Date().toISOString());
      setLastSyncError(null);
      return true;
    }

    setSyncStatus('error');
    setLastSyncError(res.error || 'No se pudo sincronizar con la nube.');

    if (retryAttemptRef.current < 3) {
      const delayMs = [12000, 25000, 45000][retryAttemptRef.current] ?? 30000;
      retryAttemptRef.current += 1;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
      retryTimerRef.current = window.setTimeout(() => {
        void performCloudSync();
      }, delayMs);
    }

    return false;
  }, []);

  const manualSyncNow = useCallback(
    (overridePhone?: string): Promise<boolean> => {
      retryAttemptRef.current = 0;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      return performCloudSync(overridePhone);
    },
    [performCloudSync]
  );

  const scheduleIdleCloudSync = useCallback(
    (delayMs: number) => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (idleSyncHandleRef.current !== null && win.cancelIdleCallback) {
        win.cancelIdleCallback(idleSyncHandleRef.current);
        idleSyncHandleRef.current = null;
      }
      syncTimerRef.current = window.setTimeout(() => {
        if (typeof win.requestIdleCallback === 'function') {
          idleSyncHandleRef.current = win.requestIdleCallback(
            () => {
              idleSyncHandleRef.current = null;
              void performCloudSync();
            },
            { timeout: 2500 }
          );
        } else {
          void performCloudSync();
        }
      }, delayMs);
    },
    [performCloudSync]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DB_KEY, JSON.stringify(db));
    } catch {
      // ignore storage quota errors
    }

    if (!hasHydratedRef.current) {
      hasHydratedRef.current = true;
      try {
        if (localStorage.getItem(STORAGE_KEY_PENDING_SYNC) === '1' && getStoredPhone().length === 10) {
          setSyncStatus('pending');
          scheduleIdleCloudSync(1500);
        }
      } catch {
        // ignore
      }
      return;
    }

    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }

    try {
      localStorage.setItem(STORAGE_KEY_PENDING_SYNC, '1');
    } catch {
      // ignore
    }

    if (getStoredPhone().length === 10) {
      setSyncStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
      scheduleIdleCloudSync(1800);
    }
  }, [db, scheduleIdleCloudSync]);

  useEffect(() => {
    const handleOnline = () => {
      try {
        if (localStorage.getItem(STORAGE_KEY_PENDING_SYNC) === '1') {
          retryAttemptRef.current = 0;
          void performCloudSync();
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleSyncHandleRef.current !== null && win.cancelIdleCallback) {
        win.cancelIdleCallback(idleSyncHandleRef.current);
      }
    };
  }, [performCloudSync]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const setDrawerFilterMode = useCallback(
    (mode: DrawerFilterMode, minDays = 3) => {
      setDrawerFilterModeState(mode);
      setMinNoPayDays(minDays);
      if (mode === 'ALL') {
        setShowAllClients(true);
        setSelectedGroup('TODOS');
      }
    },
    []
  );

  const allClientsWithLoans = useMemo<ClientWithLoans[]>(() => {
    const loansByClient = new Map<number, LoanEntity[]>();
    for (const loan of db.loans) {
      const list = loansByClient.get(loan.clientId) || [];
      list.push(loan);
      loansByClient.set(loan.clientId, list);
    }
    return db.clients
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((client) => {
        const loans = loansByClient.get(client.id) || [];
        return {
          client,
          loans,
          totalBalance: roundCop(
            loans.reduce((s, l) => s + loanTotalBalance(l), 0)
          ),
          totalCapital: roundCop(
            loans.reduce((s, l) => s + l.capitalRemaining, 0)
          ),
          totalInterest: roundCop(
            loans.reduce((s, l) => s + l.interestRemaining, 0)
          ),
          totalMora: roundCop(loans.reduce((s, l) => s + l.moraRemaining, 0)),
          totalOverdueCount: loans.reduce((s, l) => s + l.overdueInstallments, 0),
          maxDaysOverdue: loans.reduce(
            (m, l) => (l.daysOverdue > m ? l.daysOverdue : m),
            0
          ),
          primaryLoan: loans[0] || null,
        };
      });
  }, [db.clients, db.loans]);

  const availableGroups = useMemo(() => {
    const set = new Set<string>(['TODOS', 'GENERAL']);
    allClientsWithLoans.forEach((c) => {
      if (c.client.groupName?.trim()) set.add(c.client.groupName.trim());
    });
    return Array.from(set);
  }, [allClientsWithLoans]);

  const filteredRouteClients = useMemo(() => {
    const today = todayString();
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const q = searchQuery.trim().toLowerCase();

    const filtered = allClientsWithLoans.filter((item) => {
      if (item.client.isHidden) return false;
      if (settings.hideClients && item.totalBalance <= 0) return false;

      const matchesQuery =
        !q ||
        item.client.name.toLowerCase().includes(q) ||
        item.client.identification.toLowerCase().includes(q) ||
        item.client.phone.toLowerCase().includes(q);
      if (!matchesQuery) return false;

      const matchesGroup =
        selectedGroup === 'TODOS' ||
        item.client.groupName.toLowerCase() === selectedGroup.toLowerCase();
      if (!matchesGroup) return false;

      const matchesSchedule =
        showAllClients ||
        !item.client.scheduledDate ||
        item.client.scheduledDate <= today ||
        item.totalOverdueCount > 0;
      if (!matchesSchedule) return false;

      switch (drawerFilterMode) {
        case 'FAVORITES':
          return item.client.isFavorite;
        case 'VISIT_BY_DAY':
          return (
            item.client.scheduledDate === today || item.totalOverdueCount > 0
          );
        case 'NO_PAY_DAYS':
          return item.maxDaysOverdue >= minNoPayDays;
        case 'ABOUT_TO_FINISH':
          return item.loans.some((l) => {
            const rem = l.totalInstallments - l.paidInstallments;
            return rem >= 1 && rem <= 3;
          });
        case 'OVERDUE':
          return item.totalOverdueCount > 0;
        case 'SCHEDULED':
          return Boolean(item.client.scheduledDate?.trim());
        case 'NEW_CLIENTS':
          return !item.client.isRenewed && item.client.createdAt >= sevenDaysAgo;
        case 'RENEWED_CLIENTS':
          return item.client.isRenewed || item.loans.length > 1;
        case 'ALL':
        default:
          return true;
      }
    });

    return filtered.slice().sort((a, b) => {
      switch (positionSort) {
        case 'BALANCE_DESC':
          return b.totalBalance - a.totalBalance;
        case 'OVERDUE_DESC':
          return b.totalOverdueCount - a.totalOverdueCount;
        case 'NAME_ASC':
          return a.client.name.localeCompare(b.client.name);
        case 'POSITION_ASC':
        default:
          return a.client.position - b.client.position;
      }
    });
  }, [
    allClientsWithLoans,
    searchQuery,
    selectedGroup,
    showAllClients,
    drawerFilterMode,
    minNoPayDays,
    positionSort,
    settings.hideClients,
  ]);

  const totalPortfolioBalance = useMemo(
    () => roundCop(filteredRouteClients.reduce((s, c) => s + c.totalBalance, 0)),
    [filteredRouteClients]
  );

  const tempPaymentsCount = useMemo(
    () => db.payments.filter((p) => p.isTemporary).length,
    [db.payments]
  );

  // Auth
  const login = useCallback(
    (username: string, password: string) => {
      const u = username.trim();
      const p = password.trim();
      if (!u || !p) {
        return { ok: false, error: 'Ingresa usuario y clave' };
      }
      const existing = db.accounts.find(
        (a) => a.username.toLowerCase() === u.toLowerCase()
      );
      if (existing) {
        if (existing.password === p) {
          setSession({
            loggedInUser: existing.fullName,
            routeCode: existing.routeCode,
          });
          return { ok: true };
        }
        return { ok: false, error: 'Usuario o clave incorrectos' };
      }
      if (u.toLowerCase() === 'demo' || u.toLowerCase() === 'cobrador') {
        const created: AccountEntity = {
          id: nextId(db.accounts),
          username: u,
          password: p,
          fullName: u.charAt(0).toUpperCase() + u.slice(1),
          routeCode: 'RUTA-01',
          canRegisterPayments: true,
          canChangePaymentDate: true,
          canRegisterLoans: true,
          canDeleteLoans: true,
          canModifyClients: true,
          canViewCash: true,
          canCreateClients: true,
          canDeleteClients: true,
        };
        setDb((prev) => ({ ...prev, accounts: [...prev.accounts, created] }));
        setSession({
          loggedInUser: created.fullName,
          routeCode: created.routeCode,
        });
        return { ok: true };
      }
      return {
        ok: false,
        error: "Cuenta no encontrada. Usa 'cobrador' / '1234' o crea una cuenta.",
      };
    },
    [db.accounts]
  );

  const loginByPhone = useCallback(
    (phone: string, collectorName?: string, routeCode?: string) => {
      const cleanTel = cleanColombianPhone(phone);
      if (!isValidColombianMobile(cleanTel)) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          error:
            'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).',
        };
      }
      const cleanName = sanitizePlainText(collectorName || '', 60) || `Cobrador ${cleanTel.slice(-4)}`;
      const cleanRoute =
        sanitizePlainText(routeCode || '', 24).toUpperCase() ||
        session.routeCode ||
        'RUTA-01';

      setStoredPhone(cleanTel);
      setStoredCollectorName(cleanName);
      setSession({
        loggedInUser: cleanName,
        routeCode: cleanRoute,
      });

      return { ok: true, phone: cleanTel, name: cleanName };
    },
    [session.routeCode]
  );

  const quickSocialLogin = useCallback(
    (provider: string) => {
      setSession((prev) => ({
        ...prev,
        loggedInUser: `Cobrador (${provider})`,
      }));
      showToast(`Sesión iniciada con ${provider}`);
    },
    [showToast]
  );

  const createAccount = useCallback(
    (account: Omit<AccountEntity, 'id'>, setActive = false) => {
      const cleanUser = account.username.trim();
      const cleanPass = account.password.trim();
      if (!cleanUser || !cleanPass) {
        return { ok: false, error: 'Completa usuario y clave' };
      }
      if (
        db.accounts.some(
          (a) => a.username.toLowerCase() === cleanUser.toLowerCase()
        )
      ) {
        return { ok: false, error: 'El usuario ya existe' };
      }
      const created: AccountEntity = {
        ...account,
        id: nextId(db.accounts),
        username: cleanUser,
        password: cleanPass,
        fullName: account.fullName.trim() || cleanUser,
      };
      setDb((prev) => ({ ...prev, accounts: [...prev.accounts, created] }));
      if (setActive) {
        setSession({
          loggedInUser: created.fullName,
          routeCode: created.routeCode,
        });
      }
      showToast(`Usuario creado: ${created.username}`);
      return { ok: true };
    },
    [db.accounts, showToast]
  );

  const updateAccount = useCallback(
    (account: AccountEntity) => {
      setDb((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? account : a)),
      }));
      showToast(`Permisos actualizados para ${account.fullName}`);
    },
    [showToast]
  );

  const deleteAccount = useCallback(
    (id: number) => {
      setDb((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
      }));
      showToast('Usuario eliminado');
    },
    [showToast]
  );

  const switchUserAccount = useCallback(
    (account: AccountEntity) => {
      setSession({
        loggedInUser: account.fullName,
        routeCode: account.routeCode,
      });
      showToast(`Usuario activo: ${account.fullName}`);
    },
    [showToast]
  );

  const logout = useCallback(() => {
    setSession((prev) => ({ ...prev, loggedInUser: null }));
  }, []);

  // Duplicate checks
  const checkDuplicateIdentification = useCallback(
    (identification: string, excludeClientId?: number | null): DuplicateCheckResult => {
      const clean = identification.trim();
      if (!clean) return { isDuplicate: false, isInOtherRoute: false };
      const match = db.clients.find(
        (c) => c.identification.trim() === clean && c.id !== excludeClientId
      );
      if (!match) return { isDuplicate: false, isInOtherRoute: false };
      return {
        isDuplicate: true,
        matchedName: match.name,
        matchedRoute: match.routeCode,
        isInOtherRoute:
          match.routeCode.toLowerCase() !== session.routeCode.toLowerCase(),
      };
    },
    [db.clients, session.routeCode]
  );

  const checkDuplicatePhone = useCallback(
    (phone: string, excludeClientId?: number | null): DuplicateCheckResult => {
      const clean = phone.trim();
      if (!clean) return { isDuplicate: false, isInOtherRoute: false };
      const match = db.clients.find(
        (c) => c.phone.trim() === clean && c.id !== excludeClientId
      );
      if (!match) return { isDuplicate: false, isInOtherRoute: false };
      return {
        isDuplicate: true,
        matchedName: match.name,
        matchedRoute: match.routeCode,
        isInOtherRoute:
          match.routeCode.toLowerCase() !== session.routeCode.toLowerCase(),
      };
    },
    [db.clients, session.routeCode]
  );

  const saveClient = useCallback(
    ({
      client,
      initialLoan,
      pendingPhotos = [],
      pendingReferences = [],
    }: {
      client: Omit<ClientEntity, 'id' | 'createdAt'> & {
        id?: number;
        createdAt?: number;
      };
      initialLoan?: Omit<LoanEntity, 'id' | 'clientId' | 'createdAt'> | null;
      pendingPhotos?: Array<{ uri: string; description: string }>;
      pendingReferences?: Array<{
        name: string;
        phone: string;
        address: string;
      }>;
    }) => {
      const isNew = !client.id || client.id === 0;
      const clientId = isNew ? nextId(db.clients) : client.id!;

      setDb((prev) => {
        const now = Date.now();
        const savedClient: ClientEntity = {
          ...client,
          id: clientId,
          name: sanitizePlainText(client.name, 80).toUpperCase(),
          identification: sanitizePlainText(client.identification, 30),
          phone: cleanColombianPhone(client.phone) || sanitizePlainText(client.phone, 20),
          address: sanitizePlainText(client.address, 140),
          city: sanitizePlainText(client.city, 60),
          email: sanitizePlainText(client.email, 80),
          company: sanitizePlainText(client.company, 80),
          groupName: sanitizePlainText(client.groupName, 40).toUpperCase() || 'GENERAL',
          routeCode: sanitizePlainText(client.routeCode, 24).toUpperCase() || 'RUTA-01',
          createdAt: client.createdAt || now,
        };
        const updatedClients = isNew
          ? [...prev.clients, savedClient]
          : prev.clients.map((c) => (c.id === clientId ? savedClient : c));

        let updatedLoans = prev.loans;
        if (isNew && initialLoan) {
          updatedLoans = [
            ...prev.loans,
            {
              ...initialLoan,
              id: nextId(prev.loans),
              clientId,
              createdAt: now,
            },
          ];
        }

        let photoIdCursor = nextId(prev.clientPhotos);
        const newPhotos = pendingPhotos.map((p) => ({
          id: photoIdCursor++,
          clientId,
          uri: p.uri,
          description: p.description,
          createdAt: now,
        }));

        let refIdCursor = nextId(prev.clientReferences);
        const newRefs = pendingReferences.map((r) => ({
          id: refIdCursor++,
          clientId,
          name: r.name,
          phone: r.phone,
          address: r.address,
          createdAt: now,
        }));

        return {
          ...prev,
          clients: updatedClients,
          loans: updatedLoans,
          clientPhotos: [...prev.clientPhotos, ...newPhotos],
          clientReferences: [...prev.clientReferences, ...newRefs],
        };
      });

      showToast('Cliente guardado correctamente');
      return clientId;
    },
    [db.clients, showToast]
  );

  const createClientFromVoice = useCallback(
    (rawText: string) => {
      const text = sanitizePlainText(rawText, 300);
      if (!text) {
        return { ok: false, error: 'Dicta o escribe los datos del cliente' };
      }
      const parsed = parseVoiceClientText(text);
      const nextPos =
        db.clients.reduce((m, c) => (c.position > m ? c.position : m), 0) + 1;
      const newClientId = nextId(db.clients);
      const now = Date.now();
      const capital = roundCop(parsed.capital);
      const interest = roundCop(capital * (parsed.rate / 100));
      const quota = roundCop((capital + interest) / parsed.installments);

      setDb((prev) => ({
        ...prev,
        clients: [
          ...prev.clients,
          {
            id: newClientId,
            name: sanitizePlainText(parsed.name, 80).toUpperCase() || `CLIENTE ${newClientId}`,
            identification: sanitizePlainText(parsed.identification, 30),
            idType: parsed.idType,
            phone: cleanColombianPhone(parsed.phone) || sanitizePlainText(parsed.phone, 20),
            address: sanitizePlainText(parsed.address, 140),
            city: '',
            email: '',
            company: '',
            groupName: 'GENERAL',
            loanLimit: 3,
            routeCode: session.routeCode,
            position: nextPos,
            collectionDays: 'LUNES,MARTES,MIÉRCOLES,JUEVES,VIERNES,SÁBADO',
            referencesText: '',
            photoUris: '',
            latitude: null,
            longitude: null,
            scheduledDate: todayString(),
            scheduledNote: null,
            statusLabel: 'Cobrar Hoy',
            isActive: true,
            isFavorite: false,
            isHidden: false,
            isRenewed: false,
            createdAt: now,
          },
        ],
        loans: [
          ...prev.loans,
          {
            id: nextId(prev.loans),
            clientId: newClientId,
            code: `CR-${now % 10000}`,
            modality: parsed.modality,
            interestRatePercent: parsed.rate,
            capitalInitial: capital,
            capitalRemaining: capital,
            interestRemaining: interest,
            moraRemaining: 0,
            installmentAmount: quota,
            totalInstallments: parsed.installments,
            paidInstallments: 0,
            overdueInstallments: 0,
            daysOverdue: 0,
            startDate: todayString(),
            nextDueDate: todayString(),
            note: `Creado por voz: ${text}`.slice(0, 200),
            isSaleCredit: false,
            createdAt: now,
          },
        ],
      }));
      showToast('Cliente y préstamo creados por voz');
      return { ok: true, clientId: newClientId };
    },
    [db.clients, session.routeCode, showToast]
  );

  const saveRoutingOrder = useCallback(
    (orderedClientIds: number[]) => {
      setDb((prev) => {
        const posMap = new Map<number, number>();
        orderedClientIds.forEach((id, idx) => posMap.set(id, idx + 1));
        return {
          ...prev,
          clients: prev.clients.map((c) =>
            posMap.has(c.id) ? { ...c, position: posMap.get(c.id)! } : c
          ),
        };
      });
      showToast(`Orden de ruta guardado (${orderedClientIds.length} clientes)`);
    },
    [showToast]
  );

  const setClientHidden = useCallback(
    (clientId: number, hidden: boolean) => {
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId ? { ...c, isHidden: hidden } : c
        ),
      }));
      showToast(hidden ? 'Cliente ocultado de ruta' : 'Cliente visible en ruta');
    },
    [showToast]
  );

  const toggleFavorite = useCallback(
    (clientId: number) => {
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId ? { ...c, isFavorite: !c.isFavorite } : c
        ),
      }));
      showToast('Favorito actualizado');
    },
    [showToast]
  );

  const scheduleClient = useCallback(
    (clientId: number, date: string, note: string) => {
      const today = todayString();
      const status =
        date === today
          ? `Cobrar Hoy (${dayOfWeekName(0)})`
          : `Agendado ${date}`;
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                scheduledDate: date,
                scheduledNote: note.trim() || c.scheduledNote,
                statusLabel: status,
              }
            : c
        ),
        clientNotes: note.trim()
          ? [
              {
                id: nextId(prev.clientNotes),
                clientId,
                content: `Agendado para ${date}: ${note.trim()}`,
                date: today,
                createdAt: Date.now(),
              },
              ...prev.clientNotes,
            ]
          : prev.clientNotes,
      }));
      showToast(`Agendado para ${date}`);
    },
    [showToast]
  );

  const transferClient = useCallback(
    (clientId: number, newRouteCode: string) => {
      const cleanCode = newRouteCode.trim().toUpperCase();
      if (!cleanCode) return;
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId ? { ...c, routeCode: cleanCode } : c
        ),
        clientNotes: [
          {
            id: nextId(prev.clientNotes),
            clientId,
            content: `Cliente trasladado a ruta ${cleanCode}`,
            date: todayString(),
            createdAt: Date.now(),
          },
          ...prev.clientNotes,
        ],
      }));
      showToast(`Traslado confirmado a ruta ${cleanCode}`);
    },
    [showToast]
  );

  const recoverClient = useCallback(
    (clientId: number) => {
      const today = todayString();
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                isActive: true,
                isHidden: false,
                statusLabel: 'Recuperado - Cobrar Hoy',
                scheduledDate: today,
              }
            : c
        ),
        clientNotes: [
          {
            id: nextId(prev.clientNotes),
            clientId,
            content: 'Cliente marcado en gestión de recuperación activa.',
            date: today,
            createdAt: Date.now(),
          },
          ...prev.clientNotes,
        ],
      }));
      showToast('Cliente actualizado en Recuperar');
    },
    [showToast]
  );

  const updateClientLocation = useCallback(
    (clientId: number, lat: number, lng: number, resolvedAddress?: string) => {
      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                latitude: lat,
                longitude: lng,
                address: resolvedAddress?.trim() ? resolvedAddress.trim() : c.address,
              }
            : c
        ),
      }));
      showToast(`Geolocalización guardada (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
    },
    [showToast]
  );

  const addClientPhoto = useCallback(
    (clientId: number, uri: string, description: string) => {
      setDb((prev) => ({
        ...prev,
        clientPhotos: [
          {
            id: nextId(prev.clientPhotos),
            clientId,
            uri,
            description: description.trim(),
            createdAt: Date.now(),
          },
          ...prev.clientPhotos,
        ],
      }));
      showToast('Foto guardada');
    },
    [showToast]
  );

  const deleteClientPhoto = useCallback(
    (photoId: number) => {
      setDb((prev) => ({
        ...prev,
        clientPhotos: prev.clientPhotos.filter((p) => p.id !== photoId),
      }));
      showToast('Foto eliminada');
    },
    [showToast]
  );

  const addClientReference = useCallback(
    (clientId: number, name: string, phone: string, address: string) => {
      const line =
        `${name.trim()} - ${phone.trim()}` +
        (address.trim() ? ` (${address.trim()})` : '');
      setDb((prev) => ({
        ...prev,
        clientReferences: [
          {
            id: nextId(prev.clientReferences),
            clientId,
            name: name.trim(),
            phone: phone.trim(),
            address: address.trim(),
            createdAt: Date.now(),
          },
          ...prev.clientReferences,
        ],
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                referencesText: c.referencesText
                  ? `${c.referencesText}\n${line}`
                  : line,
              }
            : c
        ),
      }));
      showToast('Referencia guardada');
    },
    [showToast]
  );

  const deleteClientReference = useCallback(
    (refId: number) => {
      setDb((prev) => ({
        ...prev,
        clientReferences: prev.clientReferences.filter((r) => r.id !== refId),
      }));
      showToast('Referencia eliminada');
    },
    [showToast]
  );

  const addNote = useCallback(
    (clientId: number, content: string) => {
      const cleanContent = sanitizePlainText(content, 240);
      if (!cleanContent) return;
      setDb((prev) => ({
        ...prev,
        clientNotes: [
          {
            id: nextId(prev.clientNotes),
            clientId,
            content: cleanContent,
            date: todayString(),
            createdAt: Date.now(),
          },
          ...prev.clientNotes,
        ],
      }));
      showToast('Nota guardada');
    },
    [showToast]
  );

  const deleteNote = useCallback(
    (noteId: number) => {
      setDb((prev) => ({
        ...prev,
        clientNotes: prev.clientNotes.filter((n) => n.id !== noteId),
      }));
      showToast('Nota eliminada');
    },
    [showToast]
  );

  const addNewLoanForClient = useCallback(
    ({
      clientId,
      capital,
      interestRate,
      installments,
      modality,
      note,
      startDate = todayString(),
      nextDueDate = todayString(),
      insuranceOrPaper = 0,
      customInstallmentAmount = null,
    }: {
      clientId: number;
      capital: number;
      interestRate: number;
      installments: number;
      modality: string;
      note: string;
      startDate?: string;
      nextDueDate?: string;
      insuranceOrPaper?: number;
      customInstallmentAmount?: number | null;
    }) => {
      const capRounded = roundCop(capital);
      const extraRounded = roundCop(insuranceOrPaper);
      if (capRounded <= 0) return;
      const safeInst = Math.max(1, installments);
      const interest = roundCop(capRounded * (interestRate / 100));
      const totalWithExtras = capRounded + interest + extraRounded;
      const quota =
        customInstallmentAmount && customInstallmentAmount > 0
          ? roundCop(customInstallmentAmount)
          : roundCop(totalWithExtras / safeInst);

      setDb((prev) => {
        const hasPrior = prev.loans.some((l) => l.clientId === clientId);
        const now = Date.now();
        return {
          ...prev,
          clients: prev.clients.map((c) =>
            c.id === clientId && hasPrior && !c.isRenewed
              ? { ...c, isRenewed: true }
              : c
          ),
          loans: [
            {
              id: nextId(prev.loans),
              clientId,
              code: `CR-${now % 10000}`,
              modality,
              interestRatePercent: interestRate,
              capitalInitial: capRounded + extraRounded,
              capitalRemaining: capRounded + extraRounded,
              interestRemaining: interest,
              moraRemaining: 0,
              installmentAmount: quota,
              totalInstallments: safeInst,
              paidInstallments: 0,
              overdueInstallments: 0,
              daysOverdue: 0,
              startDate,
              nextDueDate,
              note,
              isSaleCredit: false,
              createdAt: now,
            },
            ...prev.loans,
          ],
        };
      });
      showToast('Préstamo creado correctamente');
    },
    [showToast]
  );

  const addAdditionalToLoan = useCallback(
    (
      loanId: number,
      additionalCapital: number,
      interestPercent: number,
      note: string
    ) => {
      const addCap = roundCop(additionalCapital);
      if (addCap <= 0) return;
      setDb((prev) => {
        const target = prev.loans.find((l) => l.id === loanId);
        if (!target) return prev;
        const extraInt = roundCop(addCap * (interestPercent / 100));
        const newCap = roundCop(target.capitalRemaining + addCap);
        const newInt = roundCop(target.interestRemaining + extraInt);
        const remInst = Math.max(
          1,
          target.totalInstallments - target.paidInstallments
        );
        const newQuota = roundCop((newCap + newInt + target.moraRemaining) / remInst);
        const updatedLoans = prev.loans.map((l) =>
          l.id === loanId
            ? {
                ...l,
                capitalInitial: roundCop(l.capitalInitial + addCap),
                capitalRemaining: newCap,
                interestRemaining: newInt,
                installmentAmount: newQuota,
                note: note.trim()
                  ? `${l.note}\n+Adicional: ${note.trim()}`.trim()
                  : l.note,
              }
            : l
        );
        const updatedNotes = note.trim()
          ? [
              {
                id: nextId(prev.clientNotes),
                clientId: target.clientId,
                content: `Adicional +${formatMoney(addCap)} en ${target.code}: ${note.trim()}`,
                date: todayString(),
                createdAt: Date.now(),
              },
              ...prev.clientNotes,
            ]
          : prev.clientNotes;
        return { ...prev, loans: updatedLoans, clientNotes: updatedNotes };
      });
      showToast('Adicional aplicado al crédito');
    },
    [showToast]
  );

  const deleteLoan = useCallback(
    (loanId: number) => {
      setDb((prev) => ({
        ...prev,
        loans: prev.loans.filter((l) => l.id !== loanId),
        payments: prev.payments.filter(
          (p) => !(p.loanId === loanId && p.isTemporary)
        ),
      }));
      showToast('Crédito eliminado');
    },
    [showToast]
  );

  const registerPayment = useCallback(
    ({
      clientId,
      loanId,
      amount,
      paymentMethod,
      paymentType,
      criteria,
      includeArrears,
      date,
      note,
      isTemporary,
    }: {
      clientId: number;
      loanId: number;
      amount: number;
      paymentMethod: string;
      paymentType: string;
      criteria: string;
      includeArrears: boolean;
      date: string;
      note: string;
      isTemporary: boolean;
    }) => {
      const loan = db.loans.find((l) => l.id === loanId);
      if (!loan) return { ok: false, error: 'Préstamo no encontrado' };
      const roundedAmount = roundCop(amount);
      if (roundedAmount <= 0)
        return { ok: false, error: 'El monto debe ser mayor a cero' };

      const allocation = allocatePayment(loan, roundedAmount, criteria);
      const newBalance = Math.max(
        0,
        roundCop(
          loan.moraRemaining -
            allocation.mora +
            (loan.interestRemaining - allocation.interest) +
            (loan.capitalRemaining - allocation.capital)
        )
      );

      setDb((prev) => {
        const payment = {
          id: nextId(prev.payments),
          clientId,
          loanId,
          date: sanitizePlainText(date, 20) || todayString(),
          amount: roundedAmount,
          paymentMethod: sanitizePlainText(paymentMethod, 40) || 'Efectivo',
          paymentType: sanitizePlainText(paymentType, 40) || 'Abono Normal',
          criteria: sanitizePlainText(criteria, 40),
          includeArrears,
          note: sanitizePlainText(note, 200),
          appliedMora: allocation.mora,
          appliedInterest: allocation.interest,
          appliedCapital: allocation.capital,
          balanceAfter: newBalance,
          isTemporary,
          createdAt: Date.now(),
        };
        return {
          ...prev,
          payments: [payment, ...prev.payments],
          loans: isTemporary
            ? prev.loans
            : prev.loans.map((l) =>
                l.id === loanId
                  ? applyAllocationToLoan(
                      l,
                      roundedAmount,
                      allocation,
                      includeArrears
                    )
                  : l
              ),
        };
      });

      showToast(
        isTemporary
          ? 'Pago guardado temporalmente'
          : 'Pago registrado correctamente'
      );
      return { ok: true };
    },
    [db.loans, showToast]
  );

  const confirmTemporaryPayment = useCallback(
    (paymentId: number) => {
      let appliedNow = false;
      setDb((prev) => {
        const payment = prev.payments.find(
          (p) => p.id === paymentId && p.isTemporary
        );
        if (!payment || roundCop(payment.amount) <= 0) return prev;
        const loan = prev.loans.find((l) => l.id === payment.loanId);
        if (!loan) return prev;
        appliedNow = true;
        const allocation = allocatePayment(loan, payment.amount, payment.criteria);
        const updatedLoan = applyAllocationToLoan(
          loan,
          payment.amount,
          allocation,
          payment.includeArrears
        );
        const newBal = loanTotalBalance(updatedLoan);
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId
              ? {
                  ...p,
                  isTemporary: false,
                  appliedMora: allocation.mora,
                  appliedInterest: allocation.interest,
                  appliedCapital: allocation.capital,
                  balanceAfter: newBal,
                }
              : p
          ),
          loans: prev.loans.map((l) => (l.id === loan.id ? updatedLoan : l)),
        };
      });
      if (appliedNow) {
        showToast('Pago temporal confirmado y aplicado');
      }
    },
    [showToast]
  );

  const syncAllTemporaryPayments = useCallback(() => {
    const tempCount = db.payments.filter((p) => p.isTemporary).length;
    if (tempCount === 0) {
      showToast('No hay pagos pendientes por sincronizar');
      return;
    }
    setDb((prev) => {
      let loans = prev.loans.slice();
      const payments = prev.payments.map((p) => {
        if (!p.isTemporary) return p;
        const idx = loans.findIndex((l) => l.id === p.loanId);
        if (idx < 0) return { ...p, isTemporary: false };
        const loan = loans[idx];
        const allocation = allocatePayment(loan, p.amount, p.criteria);
        const updatedLoan = applyAllocationToLoan(
          loan,
          p.amount,
          allocation,
          p.includeArrears
        );
        loans[idx] = updatedLoan;
        return {
          ...p,
          isTemporary: false,
          appliedMora: allocation.mora,
          appliedInterest: allocation.interest,
          appliedCapital: allocation.capital,
          balanceAfter: loanTotalBalance(updatedLoan),
        };
      });
      return { ...prev, loans, payments };
    });
    showToast(`${tempCount} pago(s) temporales procesados y aplicados`);
  }, [db.payments, showToast]);

  const updateTemporaryPayment = useCallback(
    (
      paymentId: number,
      patch: {
        amount: number;
        paymentMethod: string;
        date: string;
        note: string;
      }
    ) => {
      const amount = roundCop(patch.amount);
      if (amount <= 0) {
        return { ok: false, error: 'Ingresa un monto mayor a 0' };
      }
      setDb((prev) => {
        const payment = prev.payments.find(
          (p) => p.id === paymentId && p.isTemporary
        );
        if (!payment) return prev;
        const loan = prev.loans.find((l) => l.id === payment.loanId);
        const allocation = loan
          ? allocatePayment(loan, amount, payment.criteria)
          : { mora: 0, interest: 0, capital: 0 };
        const previewBalance = loan
          ? loanTotalBalance(
              applyAllocationToLoan(
                loan,
                amount,
                allocation,
                payment.includeArrears
              )
            )
          : payment.balanceAfter;
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId && p.isTemporary
              ? {
                  ...p,
                  amount,
                  paymentMethod:
                    sanitizePlainText(patch.paymentMethod, 40) || p.paymentMethod,
                  date: sanitizePlainText(patch.date, 20) || p.date,
                  note: sanitizePlainText(patch.note, 200),
                  appliedMora: allocation.mora,
                  appliedInterest: allocation.interest,
                  appliedCapital: allocation.capital,
                  balanceAfter: previewBalance,
                }
              : p
          ),
        };
      });
      showToast('Pago temporal actualizado');
      return { ok: true };
    },
    [showToast]
  );

  const deleteTemporaryPayment = useCallback(
    (paymentId: number) => {
      setDb((prev) => ({
        ...prev,
        payments: prev.payments.filter(
          (p) => !(p.id === paymentId && p.isTemporary)
        ),
      }));
      showToast('Pago temporal eliminado');
    },
    [showToast]
  );

  const registerSale = useCallback(
    ({
      clientId,
      date,
      saleType,
      periodicity,
      installments,
      phone,
      internalCode,
      note,
      items,
      additional,
      discount,
      tax,
    }: {
      clientId: number;
      date: string;
      saleType: 'CREDITO' | 'CONTADO';
      periodicity: string;
      installments: number;
      phone: string;
      internalCode: string;
      note: string;
      items: SaleCartItem[];
      additional: number;
      discount: number;
      tax: number;
    }) => {
      const addVal = Math.max(0, roundCop(additional));
      const discVal = Math.max(0, roundCop(discount));
      const taxVal = Math.max(0, roundCop(tax));
      const subtotal = Math.max(0, roundCop(items.reduce((s, i) => s + Math.max(0, roundCop(i.subtotal)), 0)));
      const total = Math.max(0, roundCop(subtotal + addVal - discVal + taxVal));
      const summary = items
        .map((i) => `${Math.max(1, roundCop(i.quantity))}x ${sanitizePlainText(i.productName, 60)} (${formatMoney(Math.max(0, roundCop(i.subtotal)))})`)
        .join('; ');
      const cleanDate = sanitizePlainText(date, 20) || todayString();
      const cleanPeriodicity = sanitizePlainText(periodicity, 30) || 'DIARIO';
      const cleanPhone = cleanColombianPhone(phone) || sanitizePlainText(phone, 20);
      const cleanInternalCode = sanitizePlainText(internalCode, 30);
      const cleanNote = sanitizePlainText(note, 200);

      setDb((prev) => {
        const now = Date.now();
        const updatedProducts = prev.products.map((prod) => {
          const match = items.find(
            (i) => i.productName.toLowerCase() === prod.name.toLowerCase()
          );
          if (!match) return prod;
          return { ...prod, stock: Math.max(0, prod.stock - Math.max(0, match.quantity)) };
        });

        let createdLoanId: number | null = null;
        let updatedLoans = prev.loans;
        if (saleType === 'CREDITO' && total > 0) {
          createdLoanId = nextId(prev.loans);
          const safeInst = Math.max(1, roundCop(installments));
          const interestAmt = roundCop(total * 0.2);
          const quota = roundCop((total + interestAmt) / safeInst);
          updatedLoans = [
            {
              id: createdLoanId,
              clientId,
              code: cleanInternalCode || `VT-${now % 10000}`,
              modality: cleanPeriodicity,
              interestRatePercent: 20,
              capitalInitial: total,
              capitalRemaining: total,
              interestRemaining: interestAmt,
              moraRemaining: 0,
              installmentAmount: quota,
              totalInstallments: safeInst,
              paidInstallments: 0,
              overdueInstallments: 0,
              daysOverdue: 0,
              startDate: cleanDate,
              nextDueDate: cleanDate,
              note: sanitizePlainText(`Venta a crédito: ${summary}`, 240),
              isSaleCredit: true,
              createdAt: now,
            },
            ...prev.loans,
          ];
        }

        const newSale = {
          id: nextId(prev.sales),
          clientId,
          loanId: createdLoanId,
          date: cleanDate,
          saleType,
          periodicity: cleanPeriodicity,
          installments: Math.max(1, roundCop(installments)),
          phone: cleanPhone,
          internalCode: cleanInternalCode,
          note: cleanNote,
          subtotal,
          additional: addVal,
          discount: discVal,
          tax: taxVal,
          total,
          itemsSummary: sanitizePlainText(summary, 240),
          createdAt: now,
        };

        return {
          ...prev,
          products: updatedProducts,
          loans: updatedLoans,
          sales: [newSale, ...prev.sales],
        };
      });
      showToast(`Venta registrada (${saleType})`);
    },
    [showToast]
  );

  const addProduct = useCallback(
    (p: Omit<ProductEntity, 'id'>) => {
      setDb((prev) => ({
        ...prev,
        products: [
          ...prev.products,
          {
            ...p,
            id: nextId(prev.products),
            code: p.code.trim() || `PROD-${Date.now() % 1000}`,
            name: p.name.trim(),
          },
        ],
      }));
      showToast('Producto registrado');
    },
    [showToast]
  );

  const updateProduct = useCallback(
    (p: ProductEntity) => {
      setDb((prev) => ({
        ...prev,
        products: prev.products.map((x) => (x.id === p.id ? p : x)),
      }));
      showToast('Producto actualizado');
    },
    [showToast]
  );

  const deleteProduct = useCallback(
    (id: number) => {
      setDb((prev) => ({
        ...prev,
        products: prev.products.filter((x) => x.id !== id),
      }));
      showToast('Producto eliminado');
    },
    [showToast]
  );

  const restockProduct = useCallback(
    (productId: number, qty: number) => {
      if (qty <= 0) return;
      setDb((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? { ...p, stock: p.stock + qty } : p
        ),
      }));
      showToast(`Existencias agregadas (+${qty})`);
    },
    [showToast]
  );

  const registerInventoryPurchase = useCallback(
    ({
      productId,
      supplier,
      quantity,
      unitCost,
      note,
    }: {
      productId: number;
      supplier: string;
      quantity: number;
      unitCost: number;
      note: string;
    }) => {
      if (quantity <= 0) return;
      setDb((prev) => {
        const prod = prev.products.find((p) => p.id === productId);
        if (!prod) return prev;
        return {
          ...prev,
          products: prev.products.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  stock: p.stock + quantity,
                  costPrice: unitCost > 0 ? unitCost : p.costPrice,
                  supplier: supplier.trim() || p.supplier,
                }
              : p
          ),
          inventoryPurchases: [
            {
              id: nextId(prev.inventoryPurchases),
              productId,
              productName: prod.name,
              supplier: supplier.trim() || prod.supplier,
              quantity,
              unitCost: roundCop(unitCost),
              totalCost: roundCop(quantity * roundCop(unitCost)),
              date: todayString(),
              note: note.trim(),
              createdAt: Date.now(),
            },
            ...prev.inventoryPurchases,
          ],
        };
      });
      showToast('Compra registrada e inventario actualizado');
    },
    [showToast]
  );

  const addCatalogMeta = useCallback(
    (type: 'MARCA' | 'CATEGORIA' | 'PROVEEDOR', name: string) => {
      if (!name.trim()) return;
      setDb((prev) => ({
        ...prev,
        catalogMeta: [
          ...prev.catalogMeta,
          { id: nextId(prev.catalogMeta), type, name: name.trim() },
        ],
      }));
      showToast(`${type} agregada: ${name.trim()}`);
    },
    [showToast]
  );

  const deleteCatalogMeta = useCallback((id: number) => {
    setDb((prev) => ({
      ...prev,
      catalogMeta: prev.catalogMeta.filter((m) => m.id !== id),
    }));
  }, []);

  const addCapitalBase = useCallback(
    (amount: number, description: string, date: string) => {
      const val = roundCop(amount);
      if (val <= 0) return;
      setDb((prev) => ({
        ...prev,
        capitalBases: [
          {
            id: nextId(prev.capitalBases),
            amount: val,
            description: sanitizePlainText(description, 100) || 'Base operativa',
            routeCode: session.routeCode,
            date: sanitizePlainText(date, 20) || todayString(),
            createdAt: Date.now(),
          },
          ...prev.capitalBases,
        ],
      }));
      showToast('Base registrada');
    },
    [session.routeCode, showToast]
  );

  const deleteCapitalBase = useCallback(
    (id: number) => {
      setDb((prev) => ({
        ...prev,
        capitalBases: prev.capitalBases.filter((b) => b.id !== id),
      }));
      showToast('Base eliminada');
    },
    [showToast]
  );

  const addExpense = useCallback(
    (
      description: string,
      amount: number,
      category: string,
      photoUri = ''
    ) => {
      const val = roundCop(amount);
      const cleanDesc = sanitizePlainText(description, 120);
      if (!cleanDesc || val <= 0) return;
      setDb((prev) => ({
        ...prev,
        expenses: [
          {
            id: nextId(prev.expenses),
            description: cleanDesc,
            amount: val,
            category: sanitizePlainText(category, 40) || 'Operativo',
            date: todayString(),
            photoUri,
            createdAt: Date.now(),
          },
          ...prev.expenses,
        ],
      }));
      showToast('Gasto registrado');
    },
    [showToast]
  );

  const deleteExpense = useCallback((id: number) => {
    setDb((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
  }, []);

  const addRaffle = useCallback(
    (r: Omit<RaffleEntity, 'id' | 'soldTickets' | 'createdAt'>) => {
      if (!r.title.trim()) return;
      setDb((prev) => ({
        ...prev,
        raffles: [
          {
            ...r,
            ticketPrice: roundCop(r.ticketPrice),
            id: nextId(prev.raffles),
            soldTickets: 0,
            createdAt: Date.now(),
          },
          ...prev.raffles,
        ],
      }));
      showToast('Rifa creada');
    },
    [showToast]
  );

  const sellRaffleTicket = useCallback(
    (raffleId: number) => {
      setDb((prev) => ({
        ...prev,
        raffles: prev.raffles.map((r) =>
          r.id === raffleId && r.soldTickets < r.totalTickets
            ? { ...r, soldTickets: r.soldTickets + 1 }
            : r
        ),
      }));
      showToast('Boleta vendida');
    },
    [showToast]
  );

  const deleteRaffle = useCallback((id: number) => {
    setDb((prev) => ({
      ...prev,
      raffles: prev.raffles.filter((r) => r.id !== id),
    }));
  }, []);

  const addMessageTemplate = useCallback(
    (title: string, body: string) => {
      if (!title.trim() || !body.trim()) return;
      setDb((prev) => ({
        ...prev,
        messageTemplates: [
          ...prev.messageTemplates,
          {
            id: nextId(prev.messageTemplates),
            title: title.trim(),
            body: body.trim(),
            createdAt: Date.now(),
          },
        ],
      }));
      showToast('Plantilla guardada');
    },
    [showToast]
  );

  const updateMessageTemplate = useCallback(
    (t: MessageTemplateEntity) => {
      setDb((prev) => ({
        ...prev,
        messageTemplates: prev.messageTemplates.map((x) =>
          x.id === t.id ? t : x
        ),
      }));
      showToast('Plantilla actualizada');
    },
    [showToast]
  );

  const deleteMessageTemplate = useCallback(
    (id: number) => {
      setDb((prev) => ({
        ...prev,
        messageTemplates: prev.messageTemplates.filter((x) => x.id !== id),
      }));
      showToast('Plantilla eliminada');
    },
    [showToast]
  );

  const addHoliday = useCallback(
    (date: string, name: string) => {
      if (!date.trim() || !name.trim()) return;
      setDb((prev) => ({
        ...prev,
        holidays: [
          ...prev.holidays,
          {
            id: nextId(prev.holidays),
            date: date.trim(),
            name: name.trim(),
            isPreset: false,
          },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      }));
      showToast(`Festivo agregado (${date})`);
    },
    [showToast]
  );

  const deleteHoliday = useCallback(
    (id: number) => {
      setDb((prev) => ({
        ...prev,
        holidays: prev.holidays.filter((h) => h.id !== id),
      }));
      showToast('Festivo eliminado');
    },
    [showToast]
  );

  const loadPresetHolidays = useCallback(
    (country: 'CO' | 'MX' | 'PE') => {
      const list =
        country === 'MX'
          ? MEXICO_HOLIDAYS_2026
          : country === 'PE'
          ? PERU_HOLIDAYS_2026
          : COLOMBIA_HOLIDAYS_2026;
      const label =
        country === 'MX' ? 'México' : country === 'PE' ? 'Perú' : 'Colombia';
      let addedCount = 0;
      setDb((prev) => {
        const existingDates = new Set(prev.holidays.map((h) => h.date));
        let cursor = nextId(prev.holidays);
        const toAdd = list
          .filter((item) => !existingDates.has(item.date))
          .map((item) => {
            addedCount++;
            return {
              id: cursor++,
              date: item.date,
              name: item.name,
              isPreset: true,
            };
          });
        return {
          ...prev,
          holidays: [...prev.holidays, ...toAdd].sort((a, b) =>
            a.date.localeCompare(b.date)
          ),
        };
      });
      showToast(
        addedCount > 0
          ? `${addedCount} festivos de ${label} 2026 cargados`
          : `Festivos ${label} 2026 ya cargados`
      );
    },
    [showToast]
  );

  const updateSettings = useCallback((partial: Partial<DisplaySettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const setRouteCode = useCallback((code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setSession((prev) => ({ ...prev, routeCode: clean }));
  }, []);

  const cycleFontScale = useCallback(() => {
    setSettings((prev) => {
      const next =
        prev.fontScale < 1.15 ? 1.25 : prev.fontScale < 1.4 ? 1.5 : 1.0;
      const label = next === 1.25 ? '1.25X' : next === 1.5 ? '1.5X' : '1.0X';
      showToast(`Tamaño Letra: ${label}`);
      return { ...prev, fontScale: next };
    });
  }, [showToast]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        app: 'RutaCobro',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings,
        db,
      },
      null,
      2
    );
  }, [db, settings]);

  const restoreBackupJson = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText);
        const targetDb: Partial<RutaCobroDb> = parsed.db || parsed;
        if (
          !targetDb ||
          !Array.isArray(targetDb.clients) ||
          !Array.isArray(targetDb.loans) ||
          !Array.isArray(targetDb.accounts)
        ) {
          return {
            ok: false,
            message: 'El archivo JSON no corresponde a una copia válida de RutaCobro.',
          };
        }
        const merged: RutaCobroDb = {
          ...createSeedDb(),
          ...targetDb,
        };
        setDb(merged);
        if (parsed.settings) {
          setSettings({ ...DEFAULT_DISPLAY_SETTINGS, ...parsed.settings });
        }
        const msg = `Copia restaurada: ${merged.clients.length} clientes y ${merged.loans.length} créditos.`;
        showToast(msg);
        return { ok: true, message: msg };
      } catch {
        return { ok: false, message: 'JSON inválido o corrupto.' };
      }
    },
    [showToast]
  );

  const restoreCloudBackup = useCallback(
    (
      clientes: ClientEntity[],
      movimientos: Array<Record<string, unknown>>
    ) => {
      if (!Array.isArray(clientes)) {
        return {
          ok: false,
          message: 'El respaldo en la nube no contiene una lista de clientes válida.',
        };
      }

      // Respaldo preventivo automático en localStorage antes de sobrescribir cartera
      const currentSnapshot = latestDbRef.current;
      const savedAt = new Date().toISOString();
      const preMeta: PreRestoreBackupMeta = {
        savedAt,
        clientsCount: currentSnapshot.clients.length,
        loansCount: currentSnapshot.loans.length,
        paymentsCount: currentSnapshot.payments.length,
      };
      try {
        localStorage.setItem(
          STORAGE_KEY_PRE_RESTORE,
          JSON.stringify({
            ...preMeta,
            reason: 'pre_cloud_restore',
            db: currentSnapshot,
          })
        );
        setPreRestoreBackupMeta(preMeta);
      } catch {
        // Fallback: no abortar si localStorage está casi lleno, pero continuar seguro
      }

      const sanitizedClientes: ClientEntity[] = clientes
        .filter((c) => Boolean(c && typeof c === 'object' && typeof c.name === 'string'))
        .map((c, idx) => ({
          ...c,
          id: Number(c.id) || idx + 1,
          name: sanitizePlainText(c.name, 80).toUpperCase() || `CLIENTE ${idx + 1}`,
          identification: sanitizePlainText(c.identification || '', 30),
          phone: cleanColombianPhone(c.phone || '') || sanitizePlainText(c.phone || '', 20),
          address: sanitizePlainText(c.address || '', 140),
          city: sanitizePlainText(c.city || '', 60),
          email: sanitizePlainText(c.email || '', 80),
          company: sanitizePlainText(c.company || '', 80),
          groupName: sanitizePlainText(c.groupName || 'GENERAL', 40).toUpperCase(),
          routeCode: sanitizePlainText(c.routeCode || 'RUTA-01', 24).toUpperCase(),
        }));

      const loans: LoanEntity[] = [];
      const payments: PaymentEntity[] = [];
      const sales: SaleEntity[] = [];

      if (Array.isArray(movimientos)) {
        for (const raw of movimientos) {
          if (!raw || typeof raw !== 'object') continue;
          const copy = { ...raw } as Record<string, unknown>;
          const tipo = copy._tipo;
          delete copy._tipo;

          if (
            tipo === 'credito' ||
            (tipo === undefined &&
              ('capitalInitial' in copy || 'installmentAmount' in copy))
          ) {
            const rawLoan = copy as Partial<LoanEntity>;
            loans.push({
              id: Number(rawLoan.id) || loans.length + 1,
              clientId: Number(rawLoan.clientId) || 1,
              code: sanitizePlainText(String(rawLoan.code || `CR-${loans.length + 1}`), 30),
              modality: sanitizePlainText(String(rawLoan.modality || 'DIARIO'), 30),
              interestRatePercent: Math.max(0, Number(rawLoan.interestRatePercent) || 0),
              capitalInitial: Math.max(0, roundCop(Number(rawLoan.capitalInitial) || 0)),
              capitalRemaining: Math.max(0, roundCop(Number(rawLoan.capitalRemaining) || 0)),
              interestRemaining: Math.max(0, roundCop(Number(rawLoan.interestRemaining) || 0)),
              moraRemaining: Math.max(0, roundCop(Number(rawLoan.moraRemaining) || 0)),
              installmentAmount: Math.max(0, roundCop(Number(rawLoan.installmentAmount) || 0)),
              totalInstallments: Math.max(1, roundCop(Number(rawLoan.totalInstallments) || 1)),
              paidInstallments: Math.max(0, roundCop(Number(rawLoan.paidInstallments) || 0)),
              overdueInstallments: Math.max(0, roundCop(Number(rawLoan.overdueInstallments) || 0)),
              daysOverdue: Math.max(0, roundCop(Number(rawLoan.daysOverdue) || 0)),
              startDate: sanitizePlainText(String(rawLoan.startDate || todayString()), 20),
              nextDueDate: sanitizePlainText(String(rawLoan.nextDueDate || todayString()), 20),
              note: sanitizePlainText(String(rawLoan.note || ''), 240),
              isSaleCredit: Boolean(rawLoan.isSaleCredit),
              createdAt: Number(rawLoan.createdAt) || Date.now(),
            });
          } else if (
            tipo === 'venta' ||
            (tipo === undefined && ('itemsSummary' in copy || 'saleType' in copy))
          ) {
            const rawSale = copy as Partial<SaleEntity>;
            sales.push({
              id: Number(rawSale.id) || sales.length + 1,
              clientId: Number(rawSale.clientId) || 1,
              loanId: rawSale.loanId != null ? Number(rawSale.loanId) : null,
              date: sanitizePlainText(String(rawSale.date || todayString()), 20),
              saleType: rawSale.saleType === 'CONTADO' ? 'CONTADO' : 'CREDITO',
              periodicity: sanitizePlainText(String(rawSale.periodicity || 'DIARIO'), 30),
              installments: Math.max(1, roundCop(Number(rawSale.installments) || 1)),
              phone: cleanColombianPhone(String(rawSale.phone || '')) || sanitizePlainText(String(rawSale.phone || ''), 20),
              internalCode: sanitizePlainText(String(rawSale.internalCode || ''), 30),
              note: sanitizePlainText(String(rawSale.note || ''), 200),
              subtotal: Math.max(0, roundCop(Number(rawSale.subtotal) || 0)),
              additional: Math.max(0, roundCop(Number(rawSale.additional) || 0)),
              discount: Math.max(0, roundCop(Number(rawSale.discount) || 0)),
              tax: Math.max(0, roundCop(Number(rawSale.tax) || 0)),
              total: Math.max(0, roundCop(Number(rawSale.total) || 0)),
              itemsSummary: sanitizePlainText(String(rawSale.itemsSummary || ''), 240),
              createdAt: Number(rawSale.createdAt) || Date.now(),
            });
          } else if (
            tipo === 'abono' ||
            (tipo === undefined && ('appliedCapital' in copy || 'loanId' in copy))
          ) {
            const rawPay = copy as Partial<PaymentEntity>;
            payments.push({
              id: Number(rawPay.id) || payments.length + 1,
              clientId: Number(rawPay.clientId) || 1,
              loanId: Number(rawPay.loanId) || 1,
              date: sanitizePlainText(String(rawPay.date || todayString()), 20),
              amount: Math.max(0, roundCop(Number(rawPay.amount) || 0)),
              paymentMethod: sanitizePlainText(String(rawPay.paymentMethod || 'Efectivo'), 40),
              paymentType: sanitizePlainText(String(rawPay.paymentType || 'Abono Normal'), 40),
              criteria: sanitizePlainText(String(rawPay.criteria || ''), 40),
              includeArrears: Boolean(rawPay.includeArrears),
              note: sanitizePlainText(String(rawPay.note || ''), 200),
              appliedMora: Math.max(0, roundCop(Number(rawPay.appliedMora) || 0)),
              appliedInterest: Math.max(0, roundCop(Number(rawPay.appliedInterest) || 0)),
              appliedCapital: Math.max(0, roundCop(Number(rawPay.appliedCapital) || 0)),
              balanceAfter: Math.max(0, roundCop(Number(rawPay.balanceAfter) || 0)),
              isTemporary: Boolean(rawPay.isTemporary),
              createdAt: Number(rawPay.createdAt) || Date.now(),
            });
          }
        }
      }

      skipNextAutoSyncRef.current = true;
      setDb((prev) => ({
        ...prev,
        clients: sanitizedClientes,
        loans,
        payments,
        sales,
      }));
      try {
        localStorage.removeItem(STORAGE_KEY_PENDING_SYNC);
      } catch {
        // ignore
      }
      setSyncStatus('synced');
      setLastSyncAt(new Date().toISOString());
      setLastSyncError(null);

      const msg = `Copia preventiva local guardada. Respaldo en la nube restaurado: ${sanitizedClientes.length} clientes y ${movimientos.length} movimientos.`;
      showToast(msg);
      return { ok: true, message: msg };
    },
    [showToast]
  );

  const rollbackPreRestoreBackup = useCallback(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PRE_RESTORE);
      if (!raw) {
        return {
          ok: false,
          message: 'No hay copia preventiva local disponible para revertir.',
        };
      }
      const parsed = JSON.parse(raw) as { db?: RutaCobroDb };
      if (!parsed?.db || !Array.isArray(parsed.db.clients)) {
        return {
          ok: false,
          message: 'La copia preventiva local está dañada o incompleta.',
        };
      }
      skipNextAutoSyncRef.current = true;
      setDb(parsed.db);
      const msg = `Cartera anterior restaurada (${parsed.db.clients.length} clientes, ${parsed.db.loans.length} créditos).`;
      showToast(msg);
      return { ok: true, message: msg };
    } catch {
      return {
        ok: false,
        message: 'No se pudo leer la copia preventiva local.',
      };
    }
  }, [showToast]);

  const value: PortfolioContextValue = {
    db,
    session,
    settings,
    toast,
    showToast,
    searchQuery,
    setSearchQuery,
    showAllClients,
    setShowAllClients,
    selectedGroup,
    setSelectedGroup,
    positionSort,
    setPositionSort,
    drawerFilterMode,
    minNoPayDays,
    setDrawerFilterMode,
    allClientsWithLoans,
    filteredRouteClients,
    availableGroups,
    totalPortfolioBalance,
    tempPaymentsCount,
    login,
    loginByPhone,
    quickSocialLogin,
    createAccount,
    updateAccount,
    deleteAccount,
    switchUserAccount,
    logout,
    checkDuplicateIdentification,
    checkDuplicatePhone,
    saveClient,
    createClientFromVoice,
    saveRoutingOrder,
    setClientHidden,
    toggleFavorite,
    scheduleClient,
    transferClient,
    recoverClient,
    updateClientLocation,
    addClientPhoto,
    deleteClientPhoto,
    addClientReference,
    deleteClientReference,
    addNote,
    deleteNote,
    addNewLoanForClient,
    addAdditionalToLoan,
    deleteLoan,
    registerPayment,
    confirmTemporaryPayment,
    updateTemporaryPayment,
    syncAllTemporaryPayments,
    deleteTemporaryPayment,
    registerSale,
    addProduct,
    updateProduct,
    deleteProduct,
    restockProduct,
    registerInventoryPurchase,
    addCatalogMeta,
    deleteCatalogMeta,
    addCapitalBase,
    deleteCapitalBase,
    addExpense,
    deleteExpense,
    addRaffle,
    sellRaffleTicket,
    deleteRaffle,
    addMessageTemplate,
    updateMessageTemplate,
    deleteMessageTemplate,
    addHoliday,
    deleteHoliday,
    loadPresetHolidays,
    updateSettings,
    setRouteCode,
    cycleFontScale,
    exportBackupJson,
    restoreBackupJson,
    syncStatus,
    lastSyncAt,
    lastSyncError,
    syncNow: manualSyncNow,
    restoreCloudBackup,
    preRestoreBackupMeta,
    rollbackPreRestoreBackup,
  };

  return (
    <PortfolioContext.Provider value={value}>
      {children}
    </PortfolioContext.Provider>
  );
};

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio debe usarse dentro de PortfolioProvider');
  }
  return ctx;
}
