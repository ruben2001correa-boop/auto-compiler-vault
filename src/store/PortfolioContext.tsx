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
  AccountRole,
  CapitalBaseEntity,
  ClientEntity,
  ClientNoteEntity,
  ClientPhotoEntity,
  ClientReferenceEntity,
  ClientWithLoans,
  DisplaySettings,
  DrawerFilterMode,
  DuplicateCheckResult,
  ExpenseEntity,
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
  createIsolatedOwnerDb,
  createNeutralEmptyDb,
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
  CloudBackupResult,
  STORAGE_KEY_PENDING_SYNC,
  STORAGE_KEY_PRE_RESTORE,
  buildMovimientosPayload,
  cleanColombianPhone,
  fetchCloudBackup,
  getStoredCollectorName,
  getStoredPhone,
  isAppOnline,
  isValidColombianMobile,
  sanitizePlainText,
  sanitizeUsersForSync,
  setStoredCollectorName,
  setStoredPhone,
  syncCarteraToD1,
} from '../services/workerApi';
import {
  SeasonInfo,
  SeasonalGreetingsMap,
  getActiveSeason,
  loadSeasonalGreetingsMap,
  saveSeasonalGreetingsMap,
} from '../utils/seasonality';
import {
  accountCanAccessRoute,
  checkPinRateLimit,
  clearAllLocalAppStorage,
  clearLocalStorageForOwner,
  clearPinFailures,
  getOwnerAccount,
  hashPin,
  hasPortfolioPinConfigured,
  isValidPin,
  isV2Migrated,
  lookupCollectorOwnerByPhone,
  markV2Migrated,
  normalizePinInput,
  portfolioDailyRcbakMetaKey,
  portfolioDbKey,
  portfolioLastSyncAtKey,
  portfolioPendingSyncKey,
  portfolioPreRestoreKey,
  portfolioSeasonalKey,
  portfolioSettingsKey,
  readLegalAcceptanceForPhone,
  recordPinFailure,
  redactCredentialsForExport,
  resolveAccountRole,
  sanitizeImportedObject,
  stripSecretsFromAccounts,
  syncPortfolioCollectorsInIndex,
  verifyPin,
  writeLegalAcceptanceForPhone,
} from '../utils/authSecurity';
import {
  DailyRcbakMeta,
  decryptAndValidateRcbak,
  deleteStoredRcbakBackups,
  encryptPortfolioRcbak,
  getDailyRcbakMeta,
  saveDailyEncryptedBackupToAppStorage,
} from '../utils/encryptedBackup';
import { LEGAL_VERSION } from '../legal/legalDocuments';

export interface PreRestoreBackupMeta {
  savedAt: string;
  clientsCount: number;
  loansCount: number;
  paymentsCount: number;
}

export interface OwnerPhoneInspection {
  valid: boolean;
  cleanPhone: string;
  existsLocally: boolean;
  hasPinSetup: boolean;
  ownerName: string;
  collectors: Array<{
    id: number;
    username: string;
    fullName: string;
    routeCode: string;
    collectorPhone: string;
    isActive: boolean;
  }>;
}

const LEGACY_DB_KEY = 'rutacobro_db_v1';
const STORAGE_SESSION_KEY = 'rutacobro_session_v1';
const LEGACY_SETTINGS_KEY = 'rutacobro_settings_v1';

export interface LegalAcceptanceInput {
  version: string;
  acceptedAt: string;
}

export interface SessionState {
  loggedInUser: string | null;
  routeCode: string;
  ownerPhone: string;
  activeAccountId: number | null;
  activeRole: AccountRole;
  assignedRoutes: string[];
  acceptedLegalVersion: string | null;
  acceptedLegalAt: string | null;
}

function nextId(items: Array<{ id: number }>): number {
  return items.reduce((max, x) => (x.id > max ? x.id : max), 0) + 1;
}

function normalizeLoadedDb(parsed: Partial<RutaCobroDb>): RutaCobroDb {
  const safeParsed = sanitizeImportedObject(parsed);
  const base = createNeutralEmptyDb();
  const merged: RutaCobroDb = {
    ...base,
    ...safeParsed,
    accounts: stripSecretsFromAccounts(
      Array.isArray(safeParsed.accounts) ? safeParsed.accounts : []
    ),
    clients: Array.isArray(safeParsed.clients) ? safeParsed.clients : [],
    clientPhotos: Array.isArray(safeParsed.clientPhotos) ? safeParsed.clientPhotos : [],
    clientReferences: Array.isArray(safeParsed.clientReferences)
      ? safeParsed.clientReferences
      : [],
    loans: Array.isArray(safeParsed.loans) ? safeParsed.loans : [],
    payments: Array.isArray(safeParsed.payments) ? safeParsed.payments : [],
    clientNotes: Array.isArray(safeParsed.clientNotes) ? safeParsed.clientNotes : [],
    products: Array.isArray(safeParsed.products) ? safeParsed.products : [],
    sales: Array.isArray(safeParsed.sales) ? safeParsed.sales : [],
    expenses: Array.isArray(safeParsed.expenses) ? safeParsed.expenses : [],
    raffles: Array.isArray(safeParsed.raffles) ? safeParsed.raffles : [],
    messageTemplates: Array.isArray(safeParsed.messageTemplates)
      ? safeParsed.messageTemplates
      : [],
    holidays: Array.isArray(safeParsed.holidays) ? safeParsed.holidays : [],
    capitalBases: Array.isArray(safeParsed.capitalBases) ? safeParsed.capitalBases : [],
    catalogMeta: Array.isArray(safeParsed.catalogMeta) ? safeParsed.catalogMeta : [],
    inventoryPurchases: Array.isArray(safeParsed.inventoryPurchases)
      ? safeParsed.inventoryPurchases
      : [],
  };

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
        b.amount < 10000 ? { ...b, amount: roundCop(b.amount * 1000) } : b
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

function migrateLegacyGlobalStorageIfNeeded(): void {
  if (typeof window === 'undefined' || isV2Migrated()) return;
  try {
    const rawLegacyDb = localStorage.getItem(LEGACY_DB_KEY);
    const legacyPhone = cleanColombianPhone(getStoredPhone());
    if (rawLegacyDb && isValidColombianMobile(legacyPhone)) {
      const parsed = JSON.parse(rawLegacyDb) as Partial<RutaCobroDb>;
      if (
        parsed &&
        Array.isArray(parsed.clients) &&
        Array.isArray(parsed.loans) &&
        !localStorage.getItem(portfolioDbKey(legacyPhone))
      ) {
        const normalized = normalizeLoadedDb(parsed);
        normalized.accounts = normalized.accounts.map((acc, idx) => ({
          ...acc,
          role: acc.role || (idx === 0 ? 'TITULAR' : 'COBRADOR'),
          ownerPhone: legacyPhone,
          isActive: acc.isActive !== false,
        }));
        localStorage.setItem(
          portfolioDbKey(legacyPhone),
          JSON.stringify(normalized)
        );
        syncPortfolioCollectorsInIndex(legacyPhone, normalized.accounts);
      }

      const rawLegacySettings = localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (rawLegacySettings && !localStorage.getItem(portfolioSettingsKey(legacyPhone))) {
        const parsedSet = sanitizeImportedObject(
          JSON.parse(rawLegacySettings) as Partial<DisplaySettings>
        );
        delete parsedSet.pinCode;
        localStorage.setItem(
          portfolioSettingsKey(legacyPhone),
          JSON.stringify({ ...DEFAULT_DISPLAY_SETTINGS, ...parsedSet, pinCode: '' })
        );
      }

      if (localStorage.getItem(STORAGE_KEY_PENDING_SYNC) === '1') {
        localStorage.setItem(portfolioPendingSyncKey(legacyPhone), '1');
      }
      const preRestore = localStorage.getItem(STORAGE_KEY_PRE_RESTORE);
      if (preRestore && !localStorage.getItem(portfolioPreRestoreKey(legacyPhone))) {
        localStorage.setItem(portfolioPreRestoreKey(legacyPhone), preRestore);
      }
    }
    // Remove unisolated legacy global keys so different owners never mix on the same device
    localStorage.removeItem(LEGACY_DB_KEY);
    localStorage.removeItem(LEGACY_SETTINGS_KEY);
    localStorage.removeItem(STORAGE_KEY_PENDING_SYNC);
    localStorage.removeItem(STORAGE_KEY_PRE_RESTORE);
  } catch {
    // ignore migration fallback errors
  } finally {
    markV2Migrated();
  }
}

function readPortfolioDb(ownerPhone: string): RutaCobroDb | null {
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean)) return null;
  try {
    const raw = localStorage.getItem(portfolioDbKey(clean));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RutaCobroDb>;
    if (
      !parsed ||
      !Array.isArray(parsed.clients) ||
      !Array.isArray(parsed.loans) ||
      !Array.isArray(parsed.accounts)
    ) {
      return null;
    }
    return normalizeLoadedDb(parsed);
  } catch {
    return null;
  }
}

function readPortfolioSettings(ownerPhone: string): DisplaySettings {
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean)) return DEFAULT_DISPLAY_SETTINGS;
  try {
    const raw = localStorage.getItem(portfolioSettingsKey(clean));
    if (raw) {
      const parsed = sanitizeImportedObject(
        JSON.parse(raw) as Partial<DisplaySettings>
      );
      return { ...DEFAULT_DISPLAY_SETTINGS, ...parsed, pinCode: '' };
    }
  } catch {
    // ignore
  }
  return DEFAULT_DISPLAY_SETTINGS;
}

function readPreRestoreMeta(ownerPhone: string): PreRestoreBackupMeta | null {
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean)) return null;
  try {
    const raw = localStorage.getItem(portfolioPreRestoreKey(clean));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<
      PreRestoreBackupMeta & { db?: RutaCobroDb }
    >;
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
}

function readPersistedLastSyncAt(ownerPhone: string): string | null {
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean)) return null;
  try {
    const raw = localStorage.getItem(portfolioLastSyncAtKey(clean));
    if (!raw) return null;
    return raw.trim() || null;
  } catch {
    return null;
  }
}

function writePersistedLastSyncAt(ownerPhone: string, iso: string): void {
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean) || !iso) return;
  try {
    localStorage.setItem(portfolioLastSyncAtKey(clean), iso);
  } catch {
    // ignore
  }
}

function parseTimestampMs(raw: string | null | undefined): number {
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

const AUTO_SYNC_INTERVAL_MS = 180_000; // 3 minutos

function loadInitialSession(): SessionState {
  migrateLegacyGlobalStorageIfNeeded();
  const emptySession: SessionState = {
    loggedInUser: null,
    routeCode: 'RUTA-01',
    ownerPhone: '',
    activeAccountId: null,
    activeRole: 'TITULAR',
    assignedRoutes: [],
    acceptedLegalVersion: null,
    acceptedLegalAt: null,
  };
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return emptySession;
    const parsed = JSON.parse(raw) as Partial<SessionState>;
    // Never fall back to getStoredPhone() when unauthenticated or session lacks explicit ownerPhone
    if (!parsed.loggedInUser) return emptySession;
    const ownerPhone = cleanColombianPhone(parsed.ownerPhone || '');
    if (!isValidColombianMobile(ownerPhone)) return emptySession;

    const ownerDb = readPortfolioDb(ownerPhone);
    if (!ownerDb) {
      return emptySession;
    }

    const activeAcc = parsed.activeAccountId
      ? ownerDb.accounts.find((a) => a.id === parsed.activeAccountId)
      : undefined;

    if (!activeAcc || activeAcc.isActive === false) {
      return emptySession;
    }

    const role = resolveAccountRole(activeAcc);
    if (role === 'TITULAR' && !hasPortfolioPinConfigured(ownerDb, ownerPhone)) {
      return emptySession;
    }
    if (role === 'COBRADOR' && !(activeAcc.pinHash && activeAcc.pinSalt)) {
      return emptySession;
    }
    const storedAccept =
      (activeAcc.collectorPhone
        ? readLegalAcceptanceForPhone(activeAcc.collectorPhone, role)
        : null) || readLegalAcceptanceForPhone(ownerPhone, role);
    return {
      loggedInUser: activeAcc.fullName,
      routeCode: parsed.routeCode || activeAcc.routeCode || 'RUTA-01',
      ownerPhone,
      activeAccountId: activeAcc.id,
      activeRole: role,
      assignedRoutes:
        role === 'COBRADOR'
          ? activeAcc.assignedRoutes && activeAcc.assignedRoutes.length > 0
            ? activeAcc.assignedRoutes
            : [activeAcc.routeCode || 'RUTA-01']
          : [],
      acceptedLegalVersion:
        parsed.acceptedLegalVersion || storedAccept?.version || null,
      acceptedLegalAt:
        parsed.acceptedLegalAt || storedAccept?.acceptedAt || null,
    };
  } catch {
    return emptySession;
  }
}

function loadInitialDb(initialSession: SessionState): RutaCobroDb {
  if (
    initialSession.loggedInUser &&
    isValidColombianMobile(initialSession.ownerPhone)
  ) {
    const existing = readPortfolioDb(initialSession.ownerPhone);
    if (existing) return existing;
  }
  return createNeutralEmptyDb();
}

function loadInitialSettings(initialSession: SessionState): DisplaySettings {
  if (
    initialSession.loggedInUser &&
    isValidColombianMobile(initialSession.ownerPhone)
  ) {
    return readPortfolioSettings(initialSession.ownerPhone);
  }
  return DEFAULT_DISPLAY_SETTINGS;
}

export function isPortfolioEmptySnapshot(snapshot: RutaCobroDb): boolean {
  return (
    (snapshot.clients?.length || 0) === 0 &&
    (snapshot.loans?.length || 0) === 0 &&
    (snapshot.payments?.length || 0) === 0 &&
    (snapshot.sales?.length || 0) === 0 &&
    (snapshot.capitalBases?.length || 0) === 0 &&
    (snapshot.expenses?.length || 0) === 0 &&
    (snapshot.clientNotes?.length || 0) === 0 &&
    (snapshot.clientPhotos?.length || 0) === 0
  );
}

export function doesPaymentBelongToCollector(
  payment: PaymentEntity,
  account: AccountEntity | null | undefined,
  primaryOwnerAccountId?: number | null
): boolean {
  if (!account) return false;
  const accountRole = resolveAccountRole(account);
  if (
    payment.collectorId !== undefined &&
    payment.collectorId !== null &&
    payment.collectorId > 0
  ) {
    if (payment.collectorId !== account.id) return false;
    if (payment.collectorRole && payment.collectorRole !== accountRole) {
      return false;
    }
    return true;
  }
  const payName = (payment.collectorName || '').trim().toLowerCase();
  if (payName) {
    const accNames = [account.fullName, account.username]
      .map((v) => (v || '').trim().toLowerCase())
      .filter(Boolean);
    if (!accNames.includes(payName)) return false;
    if (payment.collectorRole && payment.collectorRole !== accountRole) {
      return false;
    }
    return true;
  }
  return (
    accountRole === 'TITULAR' &&
    (!primaryOwnerAccountId || account.id === primaryOwnerAccountId)
  );
}

export function hasCloudBackupContent(
  backup: Partial<CloudBackupResult> | null | undefined
): boolean {
  if (!backup) return false;
  return (
    (backup.clientes?.length || 0) > 0 ||
    (backup.movimientos?.length || 0) > 0 ||
    (backup.users?.length || 0) > 0 ||
    (backup.capitalBases?.length || 0) > 0 ||
    (backup.expenses?.length || 0) > 0 ||
    (backup.clientNotes?.length || 0) > 0 ||
    (backup.clientPhotos?.length || 0) > 0 ||
    (backup.clientReferences?.length || 0) > 0
  );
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
  activeAccount: AccountEntity | null;
  isOwner: boolean;
  scopedClientIds: Set<number> | null;
  hasPermission: (
    perm: keyof Pick<
      AccountEntity,
      | 'canRegisterPayments'
      | 'canChangePaymentDate'
      | 'canRegisterLoans'
      | 'canDeleteLoans'
      | 'canModifyClients'
      | 'canViewCash'
      | 'canCreateClients'
      | 'canDeleteClients'
    >
  ) => boolean;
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
  // Auth & Collector Management
  inspectOwnerPhoneStatus: (phone: string) => OwnerPhoneInspection;
  loginAsOwner: (params: {
    phone: string;
    pin: string;
    confirmPin?: string;
    collectorName?: string;
    routeCode?: string;
    intent?: 'LOGIN' | 'CREATE';
    legalAcceptance?: LegalAcceptanceInput;
  }) => Promise<{
    ok: boolean;
    phone: string;
    name: string;
    isFirstSetup?: boolean;
    isLocalEmpty?: boolean;
    needsPinConfirmation?: boolean;
    error?: string;
  }>;
  loginAsCollector: (params: {
    phone: string;
    collectorIdentifier?: string;
    pin: string;
    legalAcceptance?: LegalAcceptanceInput;
  }) => Promise<{
    ok: boolean;
    phone: string;
    name: string;
    isLocalEmpty?: boolean;
    notFoundLocally?: boolean;
    error?: string;
  }>;
  hydrateRemoteAccountSession: (params: {
    telefono: string;
    pin: string;
    rol: 'TITULAR' | 'COBRADOR';
    nombre?: string;
    titularTelefono?: string;
    routeCode?: string;
    legalAcceptance?: LegalAcceptanceInput;
  }) => Promise<{ ok: boolean; ownerPhone: string; name: string; error?: string }>;
  createAccount: (
    account: Omit<AccountEntity, 'id'> & { pin?: string },
    setActive?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  updateAccountPin: (
    accountId: number,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateAccount: (account: AccountEntity) => void;
  deleteAccount: (id: number) => void;
  switchUserAccount: (account: AccountEntity) => void;
  logout: () => void;
  wipeLocalPortfolioData: (options?: {
    scope?: 'current_account' | 'all_device';
    targetPhone?: string;
  }) => Promise<{ ok: boolean; message: string }>;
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
  deleteClient: (clientId: number) => void;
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
  dailyRcbakMeta: DailyRcbakMeta | null;
  createEncryptedBackupRcbak: () => Promise<{
    ok: boolean;
    fileName?: string;
    content?: string;
    error?: string;
  }>;
  restoreEncryptedBackupRcbak: (
    rawText: string
  ) => Promise<{ ok: boolean; message: string }>;
  // Cloudflare D1 sync & restore
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending' | 'error';
  lastSyncAt: string | null;
  lastAutoSyncCheckAt: string | null;
  lastSyncError: string | null;
  reportSyncError: (msg: string) => void;
  syncNow: (overridePhone?: string) => Promise<boolean>;
  notifySubscriptionActivated: (days: number, overridePhone?: string) => void;
  restoreCloudBackup: (
    clientes: ClientEntity[],
    movimientos: Array<Record<string, unknown>>,
    options?: {
      fromRemoteLogin?: boolean;
      preserveRecentPayments?: boolean;
      localSyncBaselineMs?: number;
      extra?: Partial<CloudBackupResult>;
    }
  ) => { ok: boolean; message: string };
  preRestoreBackupMeta: PreRestoreBackupMeta | null;
  rollbackPreRestoreBackup: () => { ok: boolean; message: string };
  // Seasonal theme & anti-duplicate greetings
  activeSeason: SeasonInfo;
  seasonalGreetings: SeasonalGreetingsMap;
  isClientGreetedThisSeason: (clientId: number) => boolean;
  markSeasonalGreetingSent: (clientId: number, note?: string) => void;
  clearSeasonalGreetingSent: (clientId: number) => void;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState<SessionState>(loadInitialSession);
  const [db, setDb] = useState<RutaCobroDb>(() => loadInitialDb(session));
  const [settings, setSettings] = useState<DisplaySettings>(() =>
    loadInitialSettings(session)
  );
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
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() =>
    session.loggedInUser && isValidColombianMobile(session.ownerPhone)
      ? readPersistedLastSyncAt(session.ownerPhone)
      : null
  );
  const [lastAutoSyncCheckAt, setLastAutoSyncCheckAt] = useState<string | null>(
    () =>
      session.loggedInUser && isValidColombianMobile(session.ownerPhone)
        ? readPersistedLastSyncAt(session.ownerPhone)
        : null
  );
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [dailyRcbakMeta, setDailyRcbakMeta] = useState<DailyRcbakMeta | null>(
    () =>
      session.loggedInUser && isValidColombianMobile(session.ownerPhone)
        ? getDailyRcbakMeta(session.ownerPhone)
        : null
  );
  const [seasonDateKey, setSeasonDateKey] = useState<string>(() => todayString());
  const [seasonalGreetings, setSeasonalGreetings] =
    useState<SeasonalGreetingsMap>(() =>
      session.loggedInUser && isValidColombianMobile(session.ownerPhone)
        ? loadSeasonalGreetingsMap(portfolioSeasonalKey(session.ownerPhone))
        : {}
    );
  const [preRestoreBackupMeta, setPreRestoreBackupMeta] =
    useState<PreRestoreBackupMeta | null>(() =>
      session.loggedInUser ? readPreRestoreMeta(session.ownerPhone) : null
    );

  const activeAccount = useMemo(() => {
    if (!session.loggedInUser) return null;
    if (session.activeAccountId !== null) {
      const found = db.accounts.find((a) => a.id === session.activeAccountId);
      if (found) return found;
    }
    if (session.activeRole === 'COBRADOR') {
      const colMatch = db.accounts.find(
        (a) =>
          resolveAccountRole(a) === 'COBRADOR' &&
          a.fullName.toLowerCase() === session.loggedInUser?.toLowerCase()
      );
      return colMatch || null;
    }
    return getOwnerAccount(db) || null;
  }, [db, session.activeAccountId, session.activeRole, session.loggedInUser]);

  const isOwner = useMemo(() => {
    if (!session.loggedInUser) return false;
    return (
      session.activeRole === 'TITULAR' &&
      (!activeAccount || resolveAccountRole(activeAccount) === 'TITULAR')
    );
  }, [activeAccount, session.activeRole, session.loggedInUser]);

  const hasPermission = useCallback(
    (
      perm: keyof Pick<
        AccountEntity,
        | 'canRegisterPayments'
        | 'canChangePaymentDate'
        | 'canRegisterLoans'
        | 'canDeleteLoans'
        | 'canModifyClients'
        | 'canViewCash'
        | 'canCreateClients'
        | 'canDeleteClients'
      >
    ) => {
      if (isOwner) return true;
      return Boolean(activeAccount?.[perm]);
    },
    [activeAccount, isOwner]
  );

  const hasHydratedRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  const latestDbRef = useRef(db);
  latestDbRef.current = db;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const syncTimerRef = useRef<number | null>(null);
  const idleSyncHandleRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const isSyncingRef = useRef(false);
  const autoSyncInFlightRef = useRef(false);
  const lastAutoCycleAtMsRef = useRef(0);
  const pendingResyncAfterFlightRef = useRef(false);
  const lastSyncAtRef = useRef(lastSyncAt);
  lastSyncAtRef.current = lastSyncAt;
  const syncStatusRef = useRef(syncStatus);
  syncStatusRef.current = syncStatus;
  const dailyBackupRunningKeyRef = useRef<string | null>(null);
  const restoreCloudBackupRef = useRef<
    ((
      clientes: ClientEntity[],
      movimientos: Array<Record<string, unknown>>,
      options?: {
        fromRemoteLogin?: boolean;
        preserveRecentPayments?: boolean;
        localSyncBaselineMs?: number;
        extra?: Partial<CloudBackupResult>;
      }
    ) => { ok: boolean; message: string }) | null
  >(null);

  const reportSyncError = useCallback((msg: string) => {
    setSyncStatus('error');
    setLastSyncError(msg);
  }, []);

  const cancelAllSyncTimers = useCallback(() => {
    retryAttemptRef.current = 0;
    pendingResyncAfterFlightRef.current = false;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    const win = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (idleSyncHandleRef.current !== null && win.cancelIdleCallback) {
      win.cancelIdleCallback(idleSyncHandleRef.current);
      idleSyncHandleRef.current = null;
    }
  }, []);

  const performCloudSync = useCallback(
    async (
      overridePhone?: string,
      options?: { keepalive?: boolean; showErrorToast?: boolean }
    ): Promise<boolean> => {
      const activeSession = sessionRef.current;
      if (!activeSession.loggedInUser) {
        return false;
      }
      // Strict portfolio isolation: ONLY sync the authenticated portfolio's ownerPhone
      const authenticatedOwnerPhone = cleanColombianPhone(activeSession.ownerPhone);
      if (!isValidColombianMobile(authenticatedOwnerPhone)) {
        return false;
      }
      if (overridePhone) {
        const requestedPhone = cleanColombianPhone(overridePhone);
        if (requestedPhone && requestedPhone !== authenticatedOwnerPhone) {
          return false;
        }
      }
      const phone = authenticatedOwnerPhone;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offlineMsg = 'Sin conexión. Se sincronizará al recuperar señal.';
        setSyncStatus('pending');
        setLastSyncError(offlineMsg);
        if (options?.showErrorToast) setToast(offlineMsg);
        return false;
      }
      if (isSyncingRef.current) {
        pendingResyncAfterFlightRef.current = true;
        return false;
      }

      isSyncingRef.current = true;
      pendingResyncAfterFlightRef.current = false;
      setSyncStatus('syncing');
      setLastSyncError(null);

      const snapshot = latestDbRef.current;

      // Never overwrite cloud data with an empty local DB (e.g. after reinstall); check/restore GET /respaldo first
      if (isPortfolioEmptySnapshot(snapshot)) {
        const cloudCheck = await fetchCloudBackup(phone);
        isSyncingRef.current = false;

        if (
          !sessionRef.current.loggedInUser ||
          cleanColombianPhone(sessionRef.current.ownerPhone) !== phone
        ) {
          return false;
        }

        if (cloudCheck.ok && hasCloudBackupContent(cloudCheck)) {
          restoreCloudBackupRef.current?.(cloudCheck.clientes, cloudCheck.movimientos, {
            fromRemoteLogin: true,
            extra: cloudCheck,
          });
          return false;
        }

        try {
          localStorage.removeItem(portfolioPendingSyncKey(phone));
        } catch {
          // ignore
        }
        const errMsg =
          cloudCheck.error ||
          'No existe respaldo guardado en la nube (404) y la cartera local está vacía.';
        setSyncStatus('error');
        setLastSyncError(errMsg);
        if (options?.showErrorToast) setToast(errMsg);
        return false;
      }

      const res = await syncCarteraToD1({
        telefono: phone,
        clientes: snapshot.clients,
        movimientos: buildMovimientosPayload(snapshot),
        users: stripSecretsFromAccounts(snapshot.accounts),
        caja: {
          capitalBases: snapshot.capitalBases,
          expenses: snapshot.expenses,
        },
        notas: snapshot.clientNotes,
        fotos: snapshot.clientPhotos,
        referencias: snapshot.clientReferences,
        keepalive: Boolean(options?.keepalive),
      });

      isSyncingRef.current = false;

      // Ensure session wasn't switched or logged out mid-flight
      if (
        !sessionRef.current.loggedInUser ||
        cleanColombianPhone(sessionRef.current.ownerPhone) !== phone
      ) {
        pendingResyncAfterFlightRef.current = false;
        return false;
      }

      const mutatedInFlight =
        pendingResyncAfterFlightRef.current || latestDbRef.current !== snapshot;

      if (res.ok) {
        retryAttemptRef.current = 0;
        if (mutatedInFlight) {
          pendingResyncAfterFlightRef.current = false;
          setSyncStatus('pending');
          window.setTimeout(() => {
            void performCloudSync();
          }, 150);
          return true;
        }
        try {
          localStorage.removeItem(portfolioPendingSyncKey(phone));
        } catch {
          // ignore
        }
        const syncedIso = res.actualizadoEn || new Date().toISOString();
        writePersistedLastSyncAt(phone, syncedIso);
        setSyncStatus('synced');
        setLastSyncAt(syncedIso);
        setLastAutoSyncCheckAt(syncedIso);
        setLastSyncError(null);
        return true;
      }

      pendingResyncAfterFlightRef.current = false;
      const errMsg = res.error || 'No se pudo sincronizar con la nube.';
      setSyncStatus('error');
      setLastSyncError(errMsg);
      if (options?.showErrorToast) setToast(errMsg);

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
    },
    []
  );

  const manualSyncNow = useCallback(
    (overridePhone?: string): Promise<boolean> => {
      retryAttemptRef.current = 0;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      return performCloudSync(overridePhone, { showErrorToast: true });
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
        syncTimerRef.current = null;
        if (!sessionRef.current.loggedInUser) return;
        if (typeof win.requestIdleCallback === 'function') {
          idleSyncHandleRef.current = win.requestIdleCallback(
            () => {
              idleSyncHandleRef.current = null;
              void performCloudSync();
            },
            { timeout: 800 }
          );
        } else {
          void performCloudSync();
        }
      }, delayMs);
    },
    [performCloudSync]
  );

  // Persist DB synchronously to isolated ownerPhone storage & mark pending cloud sync immediately
  const commitDbUpdate = useCallback(
    (
      updater: (prev: RutaCobroDb) => RutaCobroDb,
      options?: { markPendingSync?: boolean }
    ): RutaCobroDb => {
      const prev = latestDbRef.current;
      const rawNext = updater(prev);
      if (rawNext === prev) return prev;

      const next: RutaCobroDb = {
        ...rawNext,
        accounts: stripSecretsFromAccounts(rawNext.accounts),
      };
      latestDbRef.current = next;

      const activeSession = sessionRef.current;
      const ownerPhone = cleanColombianPhone(activeSession.ownerPhone);
      const canPersist =
        Boolean(activeSession.loggedInUser) && isValidColombianMobile(ownerPhone);

      if (canPersist) {
        try {
          localStorage.setItem(portfolioDbKey(ownerPhone), JSON.stringify(next));
          syncPortfolioCollectorsInIndex(ownerPhone, next.accounts);
          if (options?.markPendingSync !== false) {
            localStorage.setItem(portfolioPendingSyncKey(ownerPhone), '1');
          }
        } catch {
          // ignore storage quota errors
        }
      }

      hasHydratedRef.current = true;
      skipNextAutoSyncRef.current = true;
      setDb(next);

      if (canPersist && options?.markPendingSync !== false) {
        setSyncStatus((s) => (s === 'syncing' ? s : 'pending'));
        scheduleIdleCloudSync(700);
      }

      return next;
    },
    [scheduleIdleCloudSync]
  );

  useEffect(() => {
    const ownerPhone = cleanColombianPhone(session.ownerPhone);
    if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) {
      return;
    }

    try {
      const scrubbedDb: RutaCobroDb = {
        ...db,
        accounts: stripSecretsFromAccounts(db.accounts),
      };
      localStorage.setItem(portfolioDbKey(ownerPhone), JSON.stringify(scrubbedDb));
      syncPortfolioCollectorsInIndex(ownerPhone, scrubbedDb.accounts);
    } catch {
      // ignore storage quota errors
    }

    if (!hasHydratedRef.current) {
      hasHydratedRef.current = true;
      const snapshotEmpty = isPortfolioEmptySnapshot(latestDbRef.current);
      try {
        if (localStorage.getItem(portfolioPendingSyncKey(ownerPhone)) === '1') {
          if (snapshotEmpty) {
            localStorage.removeItem(portfolioPendingSyncKey(ownerPhone));
          } else {
            setSyncStatus('pending');
            scheduleIdleCloudSync(700);
          }
        }
      } catch {
        // ignore
      }
      if (snapshotEmpty && isAppOnline()) {
        void (async () => {
          const cloudRes = await fetchCloudBackup(ownerPhone);
          if (
            !sessionRef.current.loggedInUser ||
            cleanColombianPhone(sessionRef.current.ownerPhone) !== ownerPhone
          ) {
            return;
          }
          if (cloudRes.ok && hasCloudBackupContent(cloudRes)) {
            restoreCloudBackupRef.current?.(cloudRes.clientes, cloudRes.movimientos, {
              fromRemoteLogin: true,
              extra: cloudRes,
            });
          } else if (!cloudRes.ok) {
            setSyncStatus('error');
            setLastSyncError(
              cloudRes.error || 'No se pudo consultar el respaldo en la nube.'
            );
          }
        })();
      }
      return;
    }

    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }

    try {
      localStorage.setItem(portfolioPendingSyncKey(ownerPhone), '1');
    } catch {
      // ignore
    }

    setSyncStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
    scheduleIdleCloudSync(700);
  }, [db, session.loggedInUser, session.ownerPhone, scheduleIdleCloudSync]);

  // Auto-sync cycle every 3 minutes (180s), paused automatically in background
  const runAutoSyncCycle = useCallback(async () => {
    const active = sessionRef.current;
    const ownerPhone = cleanColombianPhone(active.ownerPhone);
    if (!active.loggedInUser || !isValidColombianMobile(ownerPhone)) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if (!isAppOnline() || isSyncingRef.current || autoSyncInFlightRef.current) {
      return;
    }

    autoSyncInFlightRef.current = true;
    lastAutoCycleAtMsRef.current = Date.now();

    try {
      // 1. If local changes are pending, upload them FIRST with POST /sync-cartera
      let hasPending = false;
      try {
        hasPending =
          localStorage.getItem(portfolioPendingSyncKey(ownerPhone)) === '1' ||
          syncTimerRef.current !== null;
      } catch {
        hasPending = syncTimerRef.current !== null;
      }

      if (hasPending && !isPortfolioEmptySnapshot(latestDbRef.current)) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        await performCloudSync();
      }

      if (
        !sessionRef.current.loggedInUser ||
        cleanColombianPhone(sessionRef.current.ownerPhone) !== ownerPhone ||
        !isAppOnline()
      ) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      // 2. Compare GET /respaldo updatedAt with local lastSyncAt
      const dbBeforeFetch = latestDbRef.current;
      const localBaselineMs = parseTimestampMs(
        readPersistedLastSyncAt(ownerPhone) || lastSyncAtRef.current
      );

      const remote = await fetchCloudBackup(ownerPhone);

      if (
        !sessionRef.current.loggedInUser ||
        cleanColombianPhone(sessionRef.current.ownerPhone) !== ownerPhone
      ) {
        return;
      }

      const nowIso = new Date().toISOString();
      if (!remote.ok) {
        setLastAutoSyncCheckAt(nowIso);
        return;
      }

      const remoteUpdatedRaw = remote.updatedAt || remote.actualizadoEn || null;
      const remoteUpdatedMs = parseTimestampMs(remoteUpdatedRaw);

      let pendingDuringFetch = false;
      try {
        pendingDuringFetch =
          localStorage.getItem(portfolioPendingSyncKey(ownerPhone)) === '1';
      } catch {
        pendingDuringFetch = false;
      }

      if (latestDbRef.current !== dbBeforeFetch || pendingDuringFetch) {
        // Local mutations happened while checking GET /respaldo — push local instead of overwriting
        if (!isPortfolioEmptySnapshot(latestDbRef.current)) {
          await performCloudSync();
        }
        return;
      }

      const shouldHydrate =
        hasCloudBackupContent(remote) &&
        (isPortfolioEmptySnapshot(latestDbRef.current) ||
          (remoteUpdatedMs > 0 && remoteUpdatedMs > localBaselineMs + 1000));

      if (shouldHydrate) {
        restoreCloudBackupRef.current?.(remote.clientes, remote.movimientos, {
          fromRemoteLogin: true,
          preserveRecentPayments: true,
          localSyncBaselineMs: localBaselineMs,
          extra: remote,
        });
      } else {
        setLastAutoSyncCheckAt(nowIso);
        if (!lastSyncAtRef.current && remoteUpdatedRaw) {
          writePersistedLastSyncAt(ownerPhone, remoteUpdatedRaw);
          setLastSyncAt(remoteUpdatedRaw);
        }
        if (syncStatusRef.current !== 'syncing') {
          setSyncStatus('synced');
          setLastSyncError(null);
        }
      }
    } finally {
      autoSyncInFlightRef.current = false;
    }
  }, [performCloudSync]);

  useEffect(() => {
    const ownerPhone = cleanColombianPhone(session.ownerPhone);
    if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) {
      return;
    }

    let autoSyncIntervalId: number | null = null;

    const startAutoSyncInterval = () => {
      if (autoSyncIntervalId !== null) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      autoSyncIntervalId = window.setInterval(() => {
        void runAutoSyncCycle();
      }, AUTO_SYNC_INTERVAL_MS);
    };

    const stopAutoSyncInterval = () => {
      if (autoSyncIntervalId !== null) {
        window.clearInterval(autoSyncIntervalId);
        autoSyncIntervalId = null;
      }
    };

    const triggerPendingSync = (useKeepalive = false) => {
      const active = sessionRef.current;
      const activePhone = cleanColombianPhone(active.ownerPhone);
      if (!active.loggedInUser || !isValidColombianMobile(activePhone)) return;
      try {
        // Flush latest snapshot synchronously to localStorage before leaving/hiding
        const scrubbedDb: RutaCobroDb = {
          ...latestDbRef.current,
          accounts: stripSecretsFromAccounts(latestDbRef.current.accounts),
        };
        localStorage.setItem(portfolioDbKey(activePhone), JSON.stringify(scrubbedDb));
        if (localStorage.getItem(portfolioPendingSyncKey(activePhone)) === '1') {
          retryAttemptRef.current = 0;
          void performCloudSync(undefined, { keepalive: useKeepalive });
        }
      } catch {
        // ignore
      }
    };

    const handleOnline = () => {
      triggerPendingSync(false);
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        startAutoSyncInterval();
        void runAutoSyncCycle();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopAutoSyncInterval();
        triggerPendingSync(true);
      } else if (document.visibilityState === 'visible') {
        triggerPendingSync(false);
        startAutoSyncInterval();
        if (Date.now() - lastAutoCycleAtMsRef.current >= AUTO_SYNC_INTERVAL_MS) {
          void runAutoSyncCycle();
        }
      }
    };
    const handlePageHide = () => {
      stopAutoSyncInterval();
      triggerPendingSync(true);
    };

    startAutoSyncInterval();
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopAutoSyncInterval();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cancelAllSyncTimers();
    };
  }, [
    session.loggedInUser,
    session.ownerPhone,
    performCloudSync,
    cancelAllSyncTimers,
    runAutoSyncCycle,
  ]);

  // Daily automatic encrypted .rcbak backup (once per YYYY-MM-DD per isolated portfolio)
  useEffect(() => {
    const ownerPhone = cleanColombianPhone(session.ownerPhone);
    if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) {
      return;
    }
    const snapshot = latestDbRef.current;
    if (isPortfolioEmptySnapshot(snapshot)) {
      return;
    }
    const today = seasonDateKey || todayString();
    const existingMeta = getDailyRcbakMeta(ownerPhone);
    if (existingMeta?.lastDate === today) {
      setDailyRcbakMeta((prev) =>
        prev?.lastDate === today && prev.ownerPhone === ownerPhone ? prev : existingMeta
      );
      return;
    }

    const runKey = `${ownerPhone}:${today}`;
    if (dailyBackupRunningKeyRef.current === runKey) return;
    dailyBackupRunningKeyRef.current = runKey;

    let cancelled = false;
    void (async () => {
      try {
        const { fileName, serializedJson } = await encryptPortfolioRcbak({
          ownerPhone,
          createdDate: today,
          db: latestDbRef.current,
          settings,
        });
        if (
          cancelled ||
          !sessionRef.current.loggedInUser ||
          cleanColombianPhone(sessionRef.current.ownerPhone) !== ownerPhone
        ) {
          return;
        }
        const savedMeta = await saveDailyEncryptedBackupToAppStorage({
          ownerPhone,
          dateStr: today,
          fileName,
          serializedJson,
        });
        if (
          !cancelled &&
          sessionRef.current.loggedInUser &&
          cleanColombianPhone(sessionRef.current.ownerPhone) === ownerPhone
        ) {
          setDailyRcbakMeta(savedMeta);
        }
      } catch {
        // Silent auto-backup error should never interrupt collector workflow
      } finally {
        if (dailyBackupRunningKeyRef.current === runKey) {
          dailyBackupRunningKeyRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    session.loggedInUser,
    session.ownerPhone,
    seasonDateKey,
    db.clients.length,
    db.loans.length,
    db.payments.length,
    settings,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    const ownerPhone = cleanColombianPhone(session.ownerPhone);
    if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) return;
    try {
      const cleanSettings: DisplaySettings = { ...settings, pinCode: '' };
      localStorage.setItem(
        portfolioSettingsKey(ownerPhone),
        JSON.stringify(cleanSettings)
      );
    } catch {
      // ignore
    }
  }, [settings, session.loggedInUser, session.ownerPhone]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const notifySubscriptionActivated = useCallback(
    (days: number, overridePhone?: string) => {
      setToast(`¡Pago confirmado! Tu acceso quedó activo con ${days} día(s).`);
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void performCloudSync(overridePhone);
      }
    },
    [performCloudSync]
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const refreshDate = () => {
      const current = todayString();
      setSeasonDateKey((prev) => (prev === current ? prev : current));
    };
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshDate);
    return () => {
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', refreshDate);
    };
  }, []);

  const activeSeason = useMemo(() => {
    const [y, m, d] = seasonDateKey.split('-').map((n) => parseInt(n, 10));
    if (y && m && d) {
      return getActiveSeason(new Date(y, m - 1, d));
    }
    return getActiveSeason();
  }, [seasonDateKey]);

  const isClientGreetedThisSeason = useCallback(
    (clientId: number) =>
      Boolean(seasonalGreetings[activeSeason.key]?.[clientId]),
    [seasonalGreetings, activeSeason.key]
  );

  const markSeasonalGreetingSent = useCallback(
    (clientId: number, note?: string) => {
      const ownerPhone = cleanColombianPhone(session.ownerPhone);
      if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) return;
      const storageKey = portfolioSeasonalKey(ownerPhone);
      setSeasonalGreetings((prev) => {
        const currentSeasonMap = prev[activeSeason.key] || {};
        const next: SeasonalGreetingsMap = {
          ...prev,
          [activeSeason.key]: {
            ...currentSeasonMap,
            [clientId]: {
              sentAt: Date.now(),
              note,
            },
          },
        };
        saveSeasonalGreetingsMap(next, storageKey);
        return next;
      });
    },
    [activeSeason.key, session.loggedInUser, session.ownerPhone]
  );

  const clearSeasonalGreetingSent = useCallback(
    (clientId: number) => {
      const ownerPhone = cleanColombianPhone(session.ownerPhone);
      if (!session.loggedInUser || !isValidColombianMobile(ownerPhone)) return;
      const storageKey = portfolioSeasonalKey(ownerPhone);
      setSeasonalGreetings((prev) => {
        const currentSeasonMap = { ...(prev[activeSeason.key] || {}) };
        if (!(clientId in currentSeasonMap)) return prev;
        delete currentSeasonMap[clientId];
        const next: SeasonalGreetingsMap = {
          ...prev,
          [activeSeason.key]: currentSeasonMap,
        };
        saveSeasonalGreetingsMap(next, storageKey);
        return next;
      });
    },
    [activeSeason.key, session.loggedInUser, session.ownerPhone]
  );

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

  // Strict route isolation for COBRADOR role; TITULAR views full isolated portfolio
  const visibleClients = useMemo(() => {
    if (isOwner) return db.clients;
    if (!activeAccount) {
      const fallbackRoutes = (
        session.assignedRoutes.length > 0 ? session.assignedRoutes : [session.routeCode]
      ).map((r) => (r || '').trim().toUpperCase());
      return db.clients.filter((c) => {
        const target = (c.routeCode || '').trim().toUpperCase();
        return !target || fallbackRoutes.includes(target);
      });
    }
    return db.clients.filter((c) => accountCanAccessRoute(activeAccount, c.routeCode));
  }, [activeAccount, db.clients, isOwner, session.assignedRoutes, session.routeCode]);

  const scopedClientIds = useMemo<Set<number> | null>(() => {
    if (isOwner) return null;
    return new Set(visibleClients.map((c) => c.id));
  }, [isOwner, visibleClients]);

  const allClientsWithLoans = useMemo<ClientWithLoans[]>(() => {
    const loansByClient = new Map<number, LoanEntity[]>();
    for (const loan of db.loans) {
      if (scopedClientIds && !scopedClientIds.has(loan.clientId)) continue;
      const list = loansByClient.get(loan.clientId) || [];
      list.push(loan);
      loansByClient.set(loan.clientId, list);
    }
    return visibleClients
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
  }, [db.loans, scopedClientIds, visibleClients]);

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
        drawerFilterMode === 'SCHEDULED' ||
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
          if (drawerFilterMode === 'SCHEDULED') {
            const da = a.client.scheduledDate || '9999-99-99';
            const db = b.client.scheduledDate || '9999-99-99';
            const cmp = da.localeCompare(db);
            if (cmp !== 0) return cmp;
          }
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

  const tempPaymentsCount = useMemo(() => {
    const ownerAccId = getOwnerAccount(db)?.id ?? null;
    return db.payments.filter(
      (p) =>
        p.isTemporary &&
        (!scopedClientIds || scopedClientIds.has(p.clientId)) &&
        (isOwner || doesPaymentBelongToCollector(p, activeAccount, ownerAccId))
    ).length;
  }, [activeAccount, db, isOwner, scopedClientIds]);

  const inspectOwnerPhoneStatus = useCallback(
    (phone: string): OwnerPhoneInspection => {
      const cleanPhone = cleanColombianPhone(phone);
      if (!isValidColombianMobile(cleanPhone)) {
        return {
          valid: false,
          cleanPhone,
          existsLocally: false,
          hasPinSetup: false,
          ownerName: '',
          collectors: [],
        };
      }
      const existingDb = readPortfolioDb(cleanPhone);
      if (!existingDb) {
        return {
          valid: true,
          cleanPhone,
          existsLocally: false,
          hasPinSetup: false,
          ownerName: '',
          collectors: [],
        };
      }
      const ownerAcc = getOwnerAccount(existingDb);
      const collectors = existingDb.accounts
        .filter((a) => resolveAccountRole(a) === 'COBRADOR')
        .map((a) => ({
          id: a.id,
          username: a.username,
          fullName: a.fullName,
          routeCode: a.routeCode,
          collectorPhone: a.collectorPhone || '',
          isActive: a.isActive !== false,
        }));
      return {
        valid: true,
        cleanPhone,
        existsLocally: true,
        hasPinSetup: hasPortfolioPinConfigured(existingDb, cleanPhone),
        ownerName: ownerAcc?.fullName || '',
        collectors,
      };
    },
    []
  );

  const activatePortfolioSession = useCallback(
    (params: {
      ownerPhone: string;
      portfolioDb: RutaCobroDb;
      account: AccountEntity;
      routeCode: string;
      legalAcceptance?: LegalAcceptanceInput;
    }) => {
      const cleanOwner = cleanColombianPhone(params.ownerPhone);
      const role = resolveAccountRole(params.account);
      const assigned =
        role === 'COBRADOR'
          ? params.account.assignedRoutes && params.account.assignedRoutes.length > 0
            ? params.account.assignedRoutes
            : [params.routeCode]
          : [];

      const collectorPhone = cleanColombianPhone(params.account.collectorPhone || '');
      const existingLegal =
        (isValidColombianMobile(collectorPhone)
          ? readLegalAcceptanceForPhone(collectorPhone, role)
          : null) || readLegalAcceptanceForPhone(cleanOwner, role);

      const acceptedLegalVersion =
        params.legalAcceptance?.version ||
        (existingLegal?.version === LEGAL_VERSION ? existingLegal.version : null);
      const acceptedLegalAt =
        params.legalAcceptance?.acceptedAt ||
        (existingLegal?.version === LEGAL_VERSION ? existingLegal.acceptedAt : null);

      if (params.legalAcceptance?.version && params.legalAcceptance?.acceptedAt) {
        const recordPayload = {
          version: params.legalAcceptance.version,
          acceptedAt: params.legalAcceptance.acceptedAt,
          role,
          accountPhone: isValidColombianMobile(collectorPhone)
            ? collectorPhone
            : cleanOwner,
          ownerPhone: cleanOwner,
        };
        if (isValidColombianMobile(cleanOwner)) {
          writeLegalAcceptanceForPhone(cleanOwner, recordPayload);
        }
        if (isValidColombianMobile(collectorPhone)) {
          writeLegalAcceptanceForPhone(collectorPhone, recordPayload);
        }
      }

      const scrubbedDb: RutaCobroDb = {
        ...params.portfolioDb,
        accounts: stripSecretsFromAccounts(params.portfolioDb.accounts),
      };
      const nextSession: SessionState = {
        loggedInUser: params.account.fullName,
        routeCode: params.routeCode,
        ownerPhone: cleanOwner,
        activeAccountId: params.account.id,
        activeRole: role,
        assignedRoutes: assigned,
        acceptedLegalVersion,
        acceptedLegalAt,
      };

      cancelAllSyncTimers();
      isSyncingRef.current = false;
      skipNextAutoSyncRef.current = true;
      hasHydratedRef.current = true;

      // Update refs and localStorage synchronously so there is zero cross-account window
      latestDbRef.current = scrubbedDb;
      sessionRef.current = nextSession;
      if (isValidColombianMobile(cleanOwner)) {
        try {
          localStorage.setItem(portfolioDbKey(cleanOwner), JSON.stringify(scrubbedDb));
          syncPortfolioCollectorsInIndex(cleanOwner, scrubbedDb.accounts);
          localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(nextSession));
        } catch {
          // ignore storage quota errors
        }
      }

      setStoredPhone(cleanOwner);
      setStoredCollectorName(params.account.fullName);

      setDb(scrubbedDb);
      setSettings(readPortfolioSettings(cleanOwner));
      setSeasonalGreetings(
        loadSeasonalGreetingsMap(portfolioSeasonalKey(cleanOwner))
      );
      setPreRestoreBackupMeta(readPreRestoreMeta(cleanOwner));
      const persistedSyncAt = readPersistedLastSyncAt(cleanOwner);
      setLastSyncAt(persistedSyncAt);
      setLastAutoSyncCheckAt(persistedSyncAt);
      setDailyRcbakMeta(getDailyRcbakMeta(cleanOwner));
      setLastSyncError(null);
      setDrawerFilterModeState('ALL');
      setShowAllClients(true);
      setSelectedGroup('TODOS');
      setSearchQuery('');
      setSession(nextSession);

      // Resume pending offline sync ONLY if there are real non-empty local changes
      try {
        if (
          isValidColombianMobile(cleanOwner) &&
          localStorage.getItem(portfolioPendingSyncKey(cleanOwner)) === '1'
        ) {
          if (isPortfolioEmptySnapshot(scrubbedDb)) {
            localStorage.removeItem(portfolioPendingSyncKey(cleanOwner));
            setSyncStatus('idle');
          } else {
            setSyncStatus('pending');
            scheduleIdleCloudSync(700);
          }
        } else {
          setSyncStatus('idle');
        }
      } catch {
        setSyncStatus('idle');
      }
    },
    [cancelAllSyncTimers, scheduleIdleCloudSync]
  );

  // Auth: Titular (Owner) login or new account creation with 10-digit phone + 4-5 digit PIN
  const loginAsOwner = useCallback(
    async ({
      phone,
      pin,
      confirmPin,
      collectorName,
      routeCode,
      intent = 'LOGIN',
      legalAcceptance,
    }: {
      phone: string;
      pin: string;
      confirmPin?: string;
      collectorName?: string;
      routeCode?: string;
      intent?: 'LOGIN' | 'CREATE';
      legalAcceptance?: LegalAcceptanceInput;
    }) => {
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

      const rateKey = `owner:${cleanTel}`;
      const rate = checkPinRateLimit(rateKey);
      if (!rate.allowed) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          error: `Demasiados intentos fallidos. Espera ${rate.waitSeconds}s antes de reintentar.`,
        };
      }

      const cleanPin = normalizePinInput(pin);
      if (!isValidPin(cleanPin)) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          error: 'Ingresa un PIN numérico de 4 o 5 dígitos.',
        };
      }

      const existingDb = readPortfolioDb(cleanTel);
      const ownerAcc = existingDb ? getOwnerAccount(existingDb) : undefined;
      const hasExistingPin = Boolean(
        existingDb && ownerAcc && ownerAcc.pinHash && ownerAcc.pinSalt
      );

      // If explicitly creating a new account and a PIN-protected portfolio already exists locally
      if (intent === 'CREATE' && hasExistingPin) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          error:
            'Ya existe una cuenta registrada con este celular en este equipo. Usa la pestaña "Iniciar Sesión".',
        };
      }

      // Case 1: Existing local portfolio already protected by salted PIN hash
      if (existingDb && ownerAcc && ownerAcc.pinHash && ownerAcc.pinSalt) {
        const valid = await verifyPin(cleanPin, ownerAcc.pinHash, ownerAcc.pinSalt);
        if (!valid) {
          const fail = recordPinFailure(rateKey);
          return {
            ok: false,
            phone: cleanTel,
            name: '',
            error: fail.locked
              ? `Esta cuenta no existe o el PIN es incorrecto. Acceso bloqueado por ${fail.waitSeconds}s por seguridad.`
              : `Esta cuenta no existe o el PIN es incorrecto. Te quedan ${fail.remainingAttempts} intento(s).`,
          };
        }
        clearPinFailures(rateKey);

        const cleanName =
          sanitizePlainText(collectorName || '', 60) || ownerAcc.fullName;
        const cleanRoute =
          sanitizePlainText(routeCode || '', 24).toUpperCase() ||
          ownerAcc.routeCode ||
          'RUTA-01';
        const updatedOwner: AccountEntity = {
          ...ownerAcc,
          role: 'TITULAR',
          ownerPhone: cleanTel,
          collectorPhone: ownerAcc.collectorPhone || cleanTel,
          isActive: true,
          fullName: cleanName,
          routeCode: cleanRoute,
        };
        delete updatedOwner.password;

        const updatedDb: RutaCobroDb = {
          ...existingDb,
          accounts: existingDb.accounts.map((a) =>
            a.id === updatedOwner.id ? updatedOwner : a
          ),
        };
        localStorage.setItem(portfolioDbKey(cleanTel), JSON.stringify(updatedDb));
        syncPortfolioCollectorsInIndex(cleanTel, updatedDb.accounts);

        activatePortfolioSession({
          ownerPhone: cleanTel,
          portfolioDb: updatedDb,
          account: updatedOwner,
          routeCode: cleanRoute,
          legalAcceptance,
        });
        return {
          ok: true,
          phone: cleanTel,
          name: cleanName,
          isLocalEmpty: isPortfolioEmptySnapshot(updatedDb),
        };
      }

      // Case 2: In LOGIN mode, NEVER auto-create a new account if none exists on this device.
      // Only allow upgrading a legacy local DB that already existed without a hashed PIN (with confirmation).
      if (intent !== 'CREATE' && (!existingDb || !ownerAcc)) {
        const fail = recordPinFailure(rateKey);
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          error: fail.locked
            ? `Esta cuenta no existe o el PIN es incorrecto. Espera ${fail.waitSeconds}s o usa "Crear Cuenta" si eres nuevo.`
            : 'Esta cuenta no existe o el PIN es incorrecto',
        };
      }

      // Case 3:
      // - In CREATE mode: register a brand new account (or finish setting PIN on legacy local DB) with PIN confirmation.
      // - In LOGIN mode when a legacy DB already exists locally without PIN: require confirmation once.
      const cleanConfirm = normalizePinInput(confirmPin || '');
      if (!cleanConfirm) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          needsPinConfirmation: true,
          error:
            intent === 'CREATE'
              ? 'Confirma tu nuevo PIN de 4 o 5 dígitos para crear tu cuenta.'
              : 'Confirma tu nuevo PIN de 4 o 5 dígitos para proteger tu cartera.',
        };
      }
      if (cleanPin !== cleanConfirm) {
        return {
          ok: false,
          phone: cleanTel,
          name: '',
          needsPinConfirmation: true,
          error: 'El PIN y su confirmación no coinciden.',
        };
      }

      const { pinHash, pinSalt } = await hashPin(cleanPin);
      clearPinFailures(rateKey);

      const cleanName =
        sanitizePlainText(collectorName || '', 60) ||
        ownerAcc?.fullName ||
        `Titular ${cleanTel.slice(-4)}`;
      const cleanRoute =
        sanitizePlainText(routeCode || '', 24).toUpperCase() ||
        ownerAcc?.routeCode ||
        'RUTA-01';

      let targetDb: RutaCobroDb;
      let targetOwner: AccountEntity;
      if (existingDb) {
        const baseOwner: AccountEntity = ownerAcc || {
          id: 1,
          username: `titular_${cleanTel.slice(-4)}`,
          fullName: cleanName,
          routeCode: cleanRoute,
          canRegisterPayments: true,
          canChangePaymentDate: true,
          canRegisterLoans: true,
          canDeleteLoans: true,
          canModifyClients: true,
          canViewCash: true,
          canCreateClients: true,
          canDeleteClients: true,
        };
        targetOwner = {
          ...baseOwner,
          pinHash,
          pinSalt,
          role: 'TITULAR',
          ownerPhone: cleanTel,
          collectorPhone: baseOwner.collectorPhone || cleanTel,
          assignedRoutes: [],
          isActive: true,
          fullName: cleanName,
          routeCode: cleanRoute,
          canRegisterPayments: true,
          canChangePaymentDate: true,
          canRegisterLoans: true,
          canDeleteLoans: true,
          canModifyClients: true,
          canViewCash: true,
          canCreateClients: true,
          canDeleteClients: true,
        };
        delete targetOwner.password;
        targetDb = {
          ...existingDb,
          accounts: ownerAcc
            ? existingDb.accounts.map((a) =>
                a.id === targetOwner.id ? targetOwner : a
              )
            : [targetOwner, ...existingDb.accounts],
        };
      } else {
        targetDb = createIsolatedOwnerDb({
          ownerPhone: cleanTel,
          ownerName: cleanName,
          routeCode: cleanRoute,
          pinHash,
          pinSalt,
        });
        targetOwner = targetDb.accounts[0];
        localStorage.setItem(
          portfolioSettingsKey(cleanTel),
          JSON.stringify(DEFAULT_DISPLAY_SETTINGS)
        );
      }

      localStorage.setItem(portfolioDbKey(cleanTel), JSON.stringify(targetDb));
      syncPortfolioCollectorsInIndex(cleanTel, targetDb.accounts);

      activatePortfolioSession({
        ownerPhone: cleanTel,
        portfolioDb: targetDb,
        account: targetOwner,
        routeCode: cleanRoute,
        legalAcceptance,
      });

      return {
        ok: true,
        phone: cleanTel,
        name: cleanName,
        isFirstSetup: true,
        isLocalEmpty: isPortfolioEmptySnapshot(targetDb),
      };
    },
    [activatePortfolioSession]
  );

  // Auth: Contracted/Assigned Collector login scoped strictly to owner's portfolio & collector's route(s)
  const loginAsCollector = useCallback(
    async ({
      phone,
      collectorIdentifier,
      pin,
      legalAcceptance,
    }: {
      phone: string;
      collectorIdentifier?: string;
      pin: string;
      legalAcceptance?: LegalAcceptanceInput;
    }) => {
      const cleanInputPhone = cleanColombianPhone(phone);
      const cleanIdent = sanitizePlainText(collectorIdentifier || '', 40);
      const cleanPin = normalizePinInput(pin);

      if (!isValidColombianMobile(cleanInputPhone)) {
        return {
          ok: false,
          phone: cleanInputPhone,
          name: '',
          error:
            'Ingresa el celular de 10 dígitos del titular o del cobrador asignado.',
        };
      }
      if (!isValidPin(cleanPin)) {
        return {
          ok: false,
          phone: cleanInputPhone,
          name: '',
          error: 'Ingresa tu PIN de cobrador de 4 o 5 dígitos.',
        };
      }

      const rateKey = `col:${cleanInputPhone}:${cleanIdent.toLowerCase()}`;
      const rate = checkPinRateLimit(rateKey);
      if (!rate.allowed) {
        return {
          ok: false,
          phone: cleanInputPhone,
          name: '',
          error: `Demasiados intentos fallidos. Espera ${rate.waitSeconds}s antes de reintentar.`,
        };
      }

      let resolvedOwnerPhone = cleanInputPhone;
      let ownerDb = readPortfolioDb(resolvedOwnerPhone);
      const indexedCollector = lookupCollectorOwnerByPhone(cleanInputPhone);

      if (!ownerDb && indexedCollector) {
        resolvedOwnerPhone = indexedCollector.ownerPhone;
        ownerDb = readPortfolioDb(resolvedOwnerPhone);
      }

      if (!ownerDb) {
        return {
          ok: false,
          phone: cleanInputPhone,
          name: '',
          notFoundLocally: true,
          error:
            'Esta cuenta no existe o el PIN es incorrecto. No hay una cartera activa para ese número en este equipo.',
        };
      }

      let collectors = ownerDb.accounts.filter(
        (a) => resolveAccountRole(a) === 'COBRADOR'
      );

      // If input phone belonged to a collector directly, also match inside ownerDb even if ownerDb existed
      if (collectors.length === 0 && indexedCollector && indexedCollector.ownerPhone !== resolvedOwnerPhone) {
        const redirectedDb = readPortfolioDb(indexedCollector.ownerPhone);
        if (redirectedDb) {
          resolvedOwnerPhone = indexedCollector.ownerPhone;
          ownerDb = redirectedDb;
          collectors = redirectedDb.accounts.filter(
            (a) => resolveAccountRole(a) === 'COBRADOR'
          );
        }
      }

      let targetCollector: AccountEntity | undefined;
      if (cleanIdent) {
        const lowerIdent = cleanIdent.toLowerCase().replace(/^@/, '');
        const cleanIdentPhone = cleanColombianPhone(cleanIdent);
        targetCollector = collectors.find(
          (c) =>
            c.username.toLowerCase() === lowerIdent ||
            (cleanIdentPhone &&
              cleanColombianPhone(c.collectorPhone || '') === cleanIdentPhone)
        );
      } else {
        targetCollector =
          collectors.find(
            (c) =>
              cleanColombianPhone(c.collectorPhone || '') === cleanInputPhone
          ) || (collectors.length === 1 ? collectors[0] : undefined);
      }

      if (!targetCollector) {
        return {
          ok: false,
          phone: resolvedOwnerPhone,
          name: '',
          error:
            collectors.length > 1 && !cleanIdent
              ? 'Hay varios cobradores en esta cartera. Escribe tu @usuario o tu celular de cobrador.'
              : 'Esta cuenta no existe o el PIN es incorrecto. Verifica con el titular.',
        };
      }

      if (targetCollector.isActive === false) {
        return {
          ok: false,
          phone: resolvedOwnerPhone,
          name: '',
          error:
            'Tu acceso de cobrador está suspendido temporalmente por el titular.',
        };
      }

      const valid = await verifyPin(
        cleanPin,
        targetCollector.pinHash,
        targetCollector.pinSalt
      );
      if (!valid) {
        const fail = recordPinFailure(rateKey);
        return {
          ok: false,
          phone: resolvedOwnerPhone,
          name: '',
          error: fail.locked
            ? `Esta cuenta no existe o el PIN es incorrecto. Acceso bloqueado por ${fail.waitSeconds}s por seguridad.`
            : `Esta cuenta no existe o el PIN es incorrecto. Te quedan ${fail.remainingAttempts} intento(s).`,
        };
      }

      clearPinFailures(rateKey);

      activatePortfolioSession({
        ownerPhone: resolvedOwnerPhone,
        portfolioDb: ownerDb,
        account: targetCollector,
        routeCode: targetCollector.routeCode || 'RUTA-01',
        legalAcceptance,
      });

      return {
        ok: true,
        phone: resolvedOwnerPhone,
        name: targetCollector.fullName,
        isLocalEmpty: isPortfolioEmptySnapshot(ownerDb),
      };
    },
    [activatePortfolioSession]
  );

  // Hydrate an isolated local portfolio session after remote Worker authentication (/cuenta/login)
  const hydrateRemoteAccountSession = useCallback(
    async ({
      telefono,
      pin,
      rol,
      nombre,
      titularTelefono,
      routeCode,
      legalAcceptance,
    }: {
      telefono: string;
      pin: string;
      rol: 'TITULAR' | 'COBRADOR';
      nombre?: string;
      titularTelefono?: string;
      routeCode?: string;
      legalAcceptance?: LegalAcceptanceInput;
    }) => {
      const cleanUserTel = cleanColombianPhone(telefono);
      const cleanTitular = cleanColombianPhone(titularTelefono || '');
      const cleanOwnerTel =
        rol === 'COBRADOR' && isValidColombianMobile(cleanTitular)
          ? cleanTitular
          : cleanUserTel;
      const cleanPin = normalizePinInput(pin);

      if (!isValidColombianMobile(cleanOwnerTel)) {
        return {
          ok: false,
          ownerPhone: cleanOwnerTel,
          name: '',
          error:
            'El servidor no devolvió un celular titular colombiano válido de 10 dígitos.',
        };
      }
      if (!isValidPin(cleanPin)) {
        return {
          ok: false,
          ownerPhone: cleanOwnerTel,
          name: '',
          error: 'PIN inválido para hidratar la sesión local.',
        };
      }

      const { pinHash, pinSalt } = await hashPin(cleanPin);
      clearPinFailures(`owner:${cleanOwnerTel}`);
      clearPinFailures(`col:${cleanUserTel}:`);

      const cleanRoute =
        sanitizePlainText(routeCode || '', 24).toUpperCase() || 'RUTA-01';
      const fallbackName =
        rol === 'COBRADOR'
          ? `Cobrador ${cleanUserTel.slice(-4)}`
          : `Titular ${cleanOwnerTel.slice(-4)}`;
      const cleanName = sanitizePlainText(nombre || '', 60) || fallbackName;

      const existingDb = readPortfolioDb(cleanOwnerTel);
      let targetDb: RutaCobroDb;
      let activeAcc: AccountEntity;

      if (rol === 'COBRADOR') {
        const baseDb: RutaCobroDb =
          existingDb ||
          createIsolatedOwnerDb({
            ownerPhone: cleanOwnerTel,
            ownerName: `Titular ${cleanOwnerTel.slice(-4)}`,
            routeCode: cleanRoute,
            pinHash: '',
            pinSalt: '',
          });

        const existingCollector = baseDb.accounts.find(
          (a) =>
            resolveAccountRole(a) === 'COBRADOR' &&
            (cleanColombianPhone(a.collectorPhone || '') === cleanUserTel ||
              a.username.toLowerCase() === `cob_${cleanUserTel.slice(-4)}`)
        );

        const collectorAccount: AccountEntity = existingCollector
          ? {
              ...existingCollector,
              role: 'COBRADOR',
              ownerPhone: cleanOwnerTel,
              collectorPhone: cleanUserTel,
              pinHash,
              pinSalt,
              isActive: true,
              fullName: cleanName || existingCollector.fullName,
              routeCode: cleanRoute || existingCollector.routeCode || 'RUTA-01',
              assignedRoutes:
                existingCollector.assignedRoutes &&
                existingCollector.assignedRoutes.length > 0
                  ? existingCollector.assignedRoutes
                  : [cleanRoute],
            }
          : {
              id: nextId(baseDb.accounts),
              username: `cob_${cleanUserTel.slice(-4)}`,
              pinHash,
              pinSalt,
              role: 'COBRADOR',
              ownerPhone: cleanOwnerTel,
              collectorPhone: cleanUserTel,
              assignedRoutes: [cleanRoute],
              isActive: true,
              fullName: cleanName,
              routeCode: cleanRoute,
              canRegisterPayments: true,
              canChangePaymentDate: false,
              canRegisterLoans: true,
              canDeleteLoans: false,
              canModifyClients: true,
              canViewCash: false,
              canCreateClients: true,
              canDeleteClients: false,
            };
        delete collectorAccount.password;

        targetDb = {
          ...baseDb,
          accounts: existingCollector
            ? baseDb.accounts.map((a) =>
                a.id === collectorAccount.id ? collectorAccount : a
              )
            : [...baseDb.accounts, collectorAccount],
        };
        activeAcc = collectorAccount;
      } else {
        if (existingDb) {
          const ownerAcc = getOwnerAccount(existingDb);
          const updatedOwner: AccountEntity = {
            ...(ownerAcc || {
              id: 1,
              username: `titular_${cleanOwnerTel.slice(-4)}`,
              fullName: cleanName,
              routeCode: cleanRoute,
              canRegisterPayments: true,
              canChangePaymentDate: true,
              canRegisterLoans: true,
              canDeleteLoans: true,
              canModifyClients: true,
              canViewCash: true,
              canCreateClients: true,
              canDeleteClients: true,
            }),
            pinHash,
            pinSalt,
            role: 'TITULAR',
            ownerPhone: cleanOwnerTel,
            collectorPhone: ownerAcc?.collectorPhone || cleanOwnerTel,
            assignedRoutes: [],
            isActive: true,
            fullName: cleanName || ownerAcc?.fullName || fallbackName,
            routeCode: ownerAcc?.routeCode || cleanRoute,
            canRegisterPayments: true,
            canChangePaymentDate: true,
            canRegisterLoans: true,
            canDeleteLoans: true,
            canModifyClients: true,
            canViewCash: true,
            canCreateClients: true,
            canDeleteClients: true,
          };
          delete updatedOwner.password;
          targetDb = {
            ...existingDb,
            accounts: ownerAcc
              ? existingDb.accounts.map((a) =>
                  a.id === updatedOwner.id ? updatedOwner : a
                )
              : [updatedOwner, ...existingDb.accounts],
          };
          activeAcc = updatedOwner;
        } else {
          targetDb = createIsolatedOwnerDb({
            ownerPhone: cleanOwnerTel,
            ownerName: cleanName,
            routeCode: cleanRoute,
            pinHash,
            pinSalt,
          });
          activeAcc = targetDb.accounts[0];
        }
      }

      try {
        if (!localStorage.getItem(portfolioSettingsKey(cleanOwnerTel))) {
          localStorage.setItem(
            portfolioSettingsKey(cleanOwnerTel),
            JSON.stringify(DEFAULT_DISPLAY_SETTINGS)
          );
        }
        localStorage.setItem(
          portfolioDbKey(cleanOwnerTel),
          JSON.stringify(targetDb)
        );
        syncPortfolioCollectorsInIndex(cleanOwnerTel, targetDb.accounts);
      } catch {
        // ignore storage quota errors
      }

      activatePortfolioSession({
        ownerPhone: cleanOwnerTel,
        portfolioDb: targetDb,
        account: activeAcc,
        routeCode: activeAcc.routeCode || cleanRoute,
        legalAcceptance,
      });

      return {
        ok: true,
        ownerPhone: cleanOwnerTel,
        name: activeAcc.fullName,
      };
    },
    [activatePortfolioSession]
  );

  const createAccount = useCallback(
    async (
      account: Omit<AccountEntity, 'id'> & { pin?: string },
      setActive = false
    ) => {
      if (!isOwner) {
        return {
          ok: false,
          error: 'Solo el titular de la cartera puede registrar cobradores.',
        };
      }
      const cleanUser = sanitizePlainText(account.username, 40).replace(/^@/, '');
      const cleanPin = normalizePinInput(account.pin || account.password || '');
      const cleanCollectorPhone = cleanColombianPhone(account.collectorPhone || '');
      if (!cleanUser) {
        return { ok: false, error: 'Ingresa un usuario para el cobrador.' };
      }
      if (!isValidPin(cleanPin)) {
        return {
          ok: false,
          error: 'El PIN del cobrador debe tener 4 o 5 dígitos numéricos.',
        };
      }
      if (account.collectorPhone?.trim() && !isValidColombianMobile(cleanCollectorPhone)) {
        return {
          ok: false,
          error: 'Si ingresas celular del cobrador, debe tener 10 dígitos válidos en Colombia.',
        };
      }
      if (
        db.accounts.some(
          (a) => a.username.toLowerCase() === cleanUser.toLowerCase()
        )
      ) {
        return { ok: false, error: 'Ese usuario ya existe en tu cartera.' };
      }
      if (
        cleanCollectorPhone &&
        db.accounts.some(
          (a) =>
            cleanColombianPhone(a.collectorPhone || '') === cleanCollectorPhone &&
            resolveAccountRole(a) === 'COBRADOR'
        )
      ) {
        return {
          ok: false,
          error: 'Ese celular ya está asignado a otro cobrador en tu cartera.',
        };
      }

      const { pinHash, pinSalt } = await hashPin(cleanPin);
      const cleanRoute =
        sanitizePlainText(account.routeCode, 24).toUpperCase() || 'RUTA-01';
      const assignedRoutes =
        account.assignedRoutes && account.assignedRoutes.length > 0
          ? account.assignedRoutes.map((r) => r.trim().toUpperCase()).filter(Boolean)
          : [cleanRoute];

      const displayFullName = sanitizePlainText(account.fullName, 60) || cleanUser;
      let createdAccount: AccountEntity | null = null;
      commitDbUpdate(
        (prev) => {
          const item: AccountEntity = {
            ...account,
            id: nextId(prev.accounts),
            username: cleanUser,
            pinHash,
            pinSalt,
            role: account.role || 'COBRADOR',
            ownerPhone: sessionRef.current.ownerPhone,
            collectorPhone: cleanCollectorPhone || undefined,
            assignedRoutes,
            isActive: account.isActive !== false,
            fullName: displayFullName,
            routeCode: cleanRoute,
          };
          delete item.password;
          createdAccount = item;
          return { ...prev, accounts: [...prev.accounts, item] };
        },
        { markPendingSync: true }
      );
      if (setActive && createdAccount) {
        const activeCreated: AccountEntity = createdAccount;
        const role = resolveAccountRole(activeCreated);
        setSession((prev) => ({
          ...prev,
          loggedInUser: activeCreated.fullName,
          routeCode: activeCreated.routeCode,
          activeAccountId: activeCreated.id,
          activeRole: role,
          assignedRoutes: role === 'COBRADOR' ? assignedRoutes : [],
        }));
      }
      showToast(`Cobrador asignado: ${displayFullName} (${cleanRoute})`);
      return { ok: true };
    },
    [commitDbUpdate, db.accounts, isOwner, showToast]
  );

  const updateAccountPin = useCallback(
    async (accountId: number, newPin: string) => {
      if (!isOwner && activeAccount?.id !== accountId) {
        return {
          ok: false,
          error: 'No tienes permiso para cambiar el PIN de esta cuenta.',
        };
      }
      const cleanPin = normalizePinInput(newPin);
      if (!isValidPin(cleanPin)) {
        return {
          ok: false,
          error: 'El nuevo PIN debe tener 4 o 5 dígitos numéricos.',
        };
      }
      const { pinHash, pinSalt } = await hashPin(cleanPin);
      commitDbUpdate(
        (prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => {
            if (a.id !== accountId) return a;
            const updated: AccountEntity = { ...a, pinHash, pinSalt };
            delete updated.password;
            return updated;
          }),
        }),
        { markPendingSync: true }
      );
      showToast('PIN actualizado de forma segura');
      return { ok: true };
    },
    [activeAccount?.id, commitDbUpdate, isOwner, showToast]
  );

  const updateAccount = useCallback(
    (account: AccountEntity) => {
      if (!isOwner && activeAccount?.id !== account.id) {
        showToast('Solo el titular puede modificar permisos de cobradores.');
        return;
      }
      const sanitized: AccountEntity = { ...account };
      delete sanitized.password;
      commitDbUpdate(
        (prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.id === sanitized.id ? sanitized : a
          ),
        }),
        { markPendingSync: true }
      );
      showToast(`Cuenta actualizada: ${sanitized.fullName}`);
    },
    [activeAccount?.id, commitDbUpdate, isOwner, showToast]
  );

  const deleteAccount = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar cobradores.');
        return;
      }
      const target = latestDbRef.current.accounts.find((a) => a.id === id);
      if (target && resolveAccountRole(target) === 'TITULAR') {
        showToast('No puedes eliminar la cuenta principal del titular.');
        return;
      }
      commitDbUpdate(
        (prev) => ({
          ...prev,
          accounts: prev.accounts.filter((a) => a.id !== id),
        }),
        { markPendingSync: true }
      );
      showToast('Cobrador eliminado de la cartera');
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const switchUserAccount = useCallback(
    (account: AccountEntity) => {
      if (!isOwner) {
        showToast('Solo el titular puede cambiar entre perfiles de cobrador.');
        return;
      }
      if (account.isActive === false) {
        showToast('Este cobrador está suspendido. Actívalo primero.');
        return;
      }
      const role = resolveAccountRole(account);
      const assigned =
        role === 'COBRADOR'
          ? account.assignedRoutes && account.assignedRoutes.length > 0
            ? account.assignedRoutes
            : [account.routeCode]
          : [];
      setSession((prev) => ({
        ...prev,
        loggedInUser: account.fullName,
        routeCode: account.routeCode,
        activeAccountId: account.id,
        activeRole: role,
        assignedRoutes: assigned,
      }));
      showToast(
        role === 'COBRADOR'
          ? `Vista Cobrador: ${account.fullName} (${account.routeCode})`
          : `Sesión Titular: ${account.fullName}`
      );
    },
    [isOwner, showToast]
  );

  const logout = useCallback(() => {
    cancelAllSyncTimers();
    isSyncingRef.current = false;
    hasHydratedRef.current = false;
    skipNextAutoSyncRef.current = false;

    const emptyDb = createNeutralEmptyDb();
    const cleanLoggedOutSession: SessionState = {
      loggedInUser: null,
      routeCode: 'RUTA-01',
      ownerPhone: '',
      activeAccountId: null,
      activeRole: 'TITULAR',
      assignedRoutes: [],
      acceptedLegalVersion: null,
      acceptedLegalAt: null,
    };

    latestDbRef.current = emptyDb;
    sessionRef.current = cleanLoggedOutSession;
    try {
      localStorage.setItem(
        STORAGE_SESSION_KEY,
        JSON.stringify(cleanLoggedOutSession)
      );
    } catch {
      // ignore
    }

    setDb(emptyDb);
    setSettings(DEFAULT_DISPLAY_SETTINGS);
    setSeasonalGreetings({});
    setPreRestoreBackupMeta(null);
    setDailyRcbakMeta(null);
    setSyncStatus('idle');
    setLastSyncAt(null);
    setLastAutoSyncCheckAt(null);
    setLastSyncError(null);
    setSearchQuery('');
    setSelectedGroup('TODOS');
    setShowAllClients(true);
    setDrawerFilterModeState('ALL');
    setSession(cleanLoggedOutSession);
  }, [cancelAllSyncTimers]);

  const wipeLocalPortfolioData = useCallback(
    async (options?: {
      scope?: 'current_account' | 'all_device';
      targetPhone?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const scope = options?.scope || 'current_account';
      const activeOwner = cleanColombianPhone(sessionRef.current.ownerPhone);
      const targetPhone = cleanColombianPhone(
        options?.targetPhone || activeOwner
      );

      if (scope === 'all_device') {
        if (sessionRef.current.loggedInUser) {
          logout();
        }
        clearAllLocalAppStorage();
        await deleteStoredRcbakBackups();
        return {
          ok: true,
          message:
            'Todos los datos locales y copias .rcbak del dispositivo fueron borrados. El respaldo en la nube no se modificó.',
        };
      }

      if (!isValidColombianMobile(targetPhone)) {
        return {
          ok: false,
          message:
            'Ingresa un celular colombiano válido de 10 dígitos para borrar su cartera local.',
        };
      }

      if (
        sessionRef.current.loggedInUser &&
        activeOwner === targetPhone
      ) {
        logout();
      }
      clearLocalStorageForOwner(targetPhone);
      await deleteStoredRcbakBackups(targetPhone);

      return {
        ok: true,
        message: `Datos locales de la cuenta ${targetPhone} borrados de este equipo. El respaldo en la nube permanece intacto salvo baja expresa.`,
      };
    },
    [logout]
  );

  useEffect(() => {
    if (
      session.loggedInUser &&
      session.activeRole === 'COBRADOR' &&
      activeAccount &&
      activeAccount.isActive === false
    ) {
      showToast('Tu acceso de cobrador fue suspendido por el titular.');
      logout();
    }
  }, [activeAccount, logout, session.activeRole, session.loggedInUser, showToast]);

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
      if (isNew && !hasPermission('canCreateClients')) {
        showToast('No tienes permiso para crear clientes nuevos.');
        return 0;
      }
      if (!isNew && !hasPermission('canModifyClients')) {
        showToast('No tienes permiso para modificar clientes.');
        return client.id || 0;
      }
      const existingClient = !isNew
        ? latestDbRef.current.clients.find((c) => c.id === client.id)
        : null;
      if (
        !isOwner &&
        existingClient &&
        !accountCanAccessRoute(activeAccount, existingClient.routeCode)
      ) {
        showToast('Este cliente pertenece a otra ruta asignada.');
        return client.id || 0;
      }

      const requestedRoute =
        sanitizePlainText(client.routeCode, 24).toUpperCase() ||
        sessionRef.current.routeCode ||
        'RUTA-01';
      const safeRouteCode =
        isOwner || accountCanAccessRoute(activeAccount, requestedRoute)
          ? requestedRoute
          : sessionRef.current.routeCode || activeAccount?.routeCode || 'RUTA-01';

      let resolvedClientId = client.id || 0;

      commitDbUpdate((prev) => {
        const now = Date.now();
        resolvedClientId = isNew ? nextId(prev.clients) : client.id!;
        const savedClient: ClientEntity = {
          ...client,
          id: resolvedClientId,
          name: sanitizePlainText(client.name, 80).toUpperCase(),
          identification: sanitizePlainText(client.identification, 30),
          phone: cleanColombianPhone(client.phone) || sanitizePlainText(client.phone, 20),
          address: sanitizePlainText(client.address, 140),
          city: sanitizePlainText(client.city, 60),
          email: sanitizePlainText(client.email, 80),
          company: sanitizePlainText(client.company, 80),
          groupName: sanitizePlainText(client.groupName, 40).toUpperCase() || 'GENERAL',
          routeCode: safeRouteCode,
          createdAt: client.createdAt || now,
        };
        const updatedClients = isNew
          ? [...prev.clients, savedClient]
          : prev.clients.map((c) => (c.id === resolvedClientId ? savedClient : c));

        let updatedLoans = prev.loans;
        if (isNew && initialLoan && hasPermission('canRegisterLoans')) {
          updatedLoans = [
            ...prev.loans,
            {
              ...initialLoan,
              id: nextId(prev.loans),
              clientId: resolvedClientId,
              createdAt: now,
            },
          ];
        }

        let photoIdCursor = nextId(prev.clientPhotos);
        const newPhotos = pendingPhotos.map((p) => ({
          id: photoIdCursor++,
          clientId: resolvedClientId,
          uri: p.uri,
          description: p.description,
          createdAt: now,
        }));

        let refIdCursor = nextId(prev.clientReferences);
        const newRefs = pendingReferences.map((r) => ({
          id: refIdCursor++,
          clientId: resolvedClientId,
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
      return resolvedClientId;
    },
    [activeAccount, commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const createClientFromVoice = useCallback(
    (rawText: string) => {
      if (!hasPermission('canCreateClients')) {
        return { ok: false, error: 'No tienes permiso para crear clientes nuevos.' };
      }
      const text = sanitizePlainText(rawText, 300);
      if (!text) {
        return { ok: false, error: 'Dicta o escribe los datos del cliente' };
      }
      const parsed = parseVoiceClientText(text);
      const now = Date.now();
      const capital = roundCop(parsed.capital);
      const interest = roundCop(capital * (parsed.rate / 100));
      const quota = roundCop((capital + interest) / parsed.installments);
      let newClientId = 0;

      commitDbUpdate((prev) => {
        const nextPos =
          prev.clients.reduce((m, c) => (c.position > m ? c.position : m), 0) + 1;
        newClientId = nextId(prev.clients);
        return {
          ...prev,
          clients: [
            ...prev.clients,
            {
              id: newClientId,
              name:
                sanitizePlainText(parsed.name, 80).toUpperCase() ||
                `CLIENTE ${newClientId}`,
              identification: sanitizePlainText(parsed.identification, 30),
              idType: parsed.idType,
              phone:
                cleanColombianPhone(parsed.phone) ||
                sanitizePlainText(parsed.phone, 20),
              address: sanitizePlainText(parsed.address, 140),
              city: '',
              email: '',
              company: '',
              groupName: 'GENERAL',
              loanLimit: 3,
              routeCode: sessionRef.current.routeCode || 'RUTA-01',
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
          loans: hasPermission('canRegisterLoans')
            ? [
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
              ]
            : prev.loans,
        };
      });
      showToast('Cliente creado por voz');
      return { ok: true, clientId: newClientId };
    },
    [commitDbUpdate, hasPermission, showToast]
  );

  const saveRoutingOrder = useCallback(
    (orderedClientIds: number[]) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para reordenar la ruta.');
        return;
      }
      commitDbUpdate((prev) => {
        const posMap = new Map<number, number>();
        orderedClientIds.forEach((id, idx) => {
          if (!scopedClientIds || scopedClientIds.has(id)) {
            posMap.set(id, idx + 1);
          }
        });
        return {
          ...prev,
          clients: prev.clients.map((c) =>
            posMap.has(c.id) ? { ...c, position: posMap.get(c.id)! } : c
          ),
        };
      });
      showToast(`Orden de ruta guardado (${orderedClientIds.length} clientes)`);
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const setClientHidden = useCallback(
    (clientId: number, hidden: boolean) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para ocultar o restaurar clientes.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      commitDbUpdate((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId ? { ...c, isHidden: hidden } : c
        ),
      }));
      showToast(hidden ? 'Cliente ocultado de ruta' : 'Cliente visible en ruta');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const deleteClient = useCallback(
    (clientId: number) => {
      if (!hasPermission('canDeleteClients')) {
        showToast('No tienes permiso para eliminar clientes.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) {
        showToast('Este cliente pertenece a otra ruta.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        clients: prev.clients.filter((c) => c.id !== clientId),
        loans: prev.loans.filter((l) => l.clientId !== clientId),
        payments: prev.payments.filter((p) => p.clientId !== clientId),
        clientNotes: prev.clientNotes.filter((n) => n.clientId !== clientId),
        clientPhotos: prev.clientPhotos.filter((p) => p.clientId !== clientId),
        clientReferences: prev.clientReferences.filter((r) => r.clientId !== clientId),
        sales: prev.sales.filter((s) => s.clientId !== clientId),
      }));
      showToast('Cliente eliminado de la cartera');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const toggleFavorite = useCallback(
    (clientId: number) => {
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      commitDbUpdate((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId ? { ...c, isFavorite: !c.isFavorite } : c
        ),
      }));
      showToast('Favorito actualizado');
    },
    [commitDbUpdate, scopedClientIds, showToast]
  );

  const scheduleClient = useCallback(
    (clientId: number, date: string, note: string) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para agendar clientes.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      const cleanDate = date.trim();
      const today = todayString();
      if (!cleanDate) {
        commitDbUpdate((prev) => ({
          ...prev,
          clients: prev.clients.map((c) =>
            c.id === clientId
              ? {
                  ...c,
                  scheduledDate: null,
                  scheduledNote: null,
                  statusLabel: 'Pendiente',
                }
              : c
          ),
        }));
        showToast('Recordatorio de agenda quitado');
        return;
      }
      const status =
        cleanDate === today
          ? `Cobrar Hoy (${dayOfWeekName(0)})`
          : `Agendado ${cleanDate}`;
      commitDbUpdate((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                scheduledDate: cleanDate,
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
                content: `Agendado para ${cleanDate}: ${note.trim()}`,
                date: today,
                createdAt: Date.now(),
              },
              ...prev.clientNotes,
            ]
          : prev.clientNotes,
      }));
      showToast(`Agendado para ${cleanDate}`);
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const transferClient = useCallback(
    (clientId: number, newRouteCode: string) => {
      if (!isOwner) {
        showToast('Solo el titular puede trasladar clientes a otra ruta.');
        return;
      }
      const cleanCode = sanitizePlainText(newRouteCode, 24).toUpperCase();
      if (!cleanCode) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, isOwner, showToast]
  );

  const recoverClient = useCallback(
    (clientId: number) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para recuperar clientes.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      const today = todayString();
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const updateClientLocation = useCallback(
    (clientId: number, lat: number, lng: number, resolvedAddress?: string) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para actualizar ubicación.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const addClientPhoto = useCallback(
    (clientId: number, uri: string, description: string) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para modificar clientes o agregar fotos.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const deleteClientPhoto = useCallback(
    (photoId: number) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para eliminar fotos.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        clientPhotos: prev.clientPhotos.filter((p) => {
          if (p.id !== photoId) return true;
          if (scopedClientIds && !scopedClientIds.has(p.clientId)) return true;
          return false;
        }),
      }));
      showToast('Foto eliminada');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const addClientReference = useCallback(
    (clientId: number, name: string, phone: string, address: string) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para agregar referencias.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      const line =
        `${name.trim()} - ${phone.trim()}` +
        (address.trim() ? ` (${address.trim()})` : '');
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const deleteClientReference = useCallback(
    (refId: number) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para eliminar referencias.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        clientReferences: prev.clientReferences.filter((r) => {
          if (r.id !== refId) return true;
          if (scopedClientIds && !scopedClientIds.has(r.clientId)) return true;
          return false;
        }),
      }));
      showToast('Referencia eliminada');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const addNote = useCallback(
    (clientId: number, content: string) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para agregar notas.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) return;
      const cleanContent = sanitizePlainText(content, 240);
      if (!cleanContent) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const deleteNote = useCallback(
    (noteId: number) => {
      if (!hasPermission('canModifyClients')) {
        showToast('No tienes permiso para eliminar notas.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        clientNotes: prev.clientNotes.filter((n) => {
          if (n.id !== noteId) return true;
          if (scopedClientIds && !scopedClientIds.has(n.clientId)) return true;
          return false;
        }),
      }));
      showToast('Nota eliminada');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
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
      if (!hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para registrar créditos nuevos.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) {
        showToast('Este cliente pertenece a otra ruta.');
        return;
      }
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

      commitDbUpdate((prev) => {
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const addAdditionalToLoan = useCallback(
    (
      loanId: number,
      additionalCapital: number,
      interestPercent: number,
      note: string
    ) => {
      if (!hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para ampliar créditos.');
        return;
      }
      const addCap = roundCop(additionalCapital);
      if (addCap <= 0) return;
      commitDbUpdate((prev) => {
        const target = prev.loans.find((l) => l.id === loanId);
        if (!target) return prev;
        if (scopedClientIds && !scopedClientIds.has(target.clientId)) return prev;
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const deleteLoan = useCallback(
    (loanId: number) => {
      if (!hasPermission('canDeleteLoans')) {
        showToast('No tienes permiso para eliminar créditos.');
        return;
      }
      const target = latestDbRef.current.loans.find((l) => l.id === loanId);
      if (target && scopedClientIds && !scopedClientIds.has(target.clientId)) {
        showToast('Este crédito pertenece a otra ruta.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        loans: prev.loans.filter((l) => l.id !== loanId),
        payments: prev.payments.filter(
          (p) => !(p.loanId === loanId && p.isTemporary)
        ),
      }));
      showToast('Crédito eliminado');
    },
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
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
      if (!hasPermission('canRegisterPayments')) {
        const msg = 'No tienes permiso para registrar abonos.';
        showToast(msg);
        return { ok: false, error: msg };
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) {
        const msg = 'Este cliente pertenece a otra ruta asignada.';
        showToast(msg);
        return { ok: false, error: msg };
      }
      const loan = latestDbRef.current.loans.find((l) => l.id === loanId);
      if (!loan) return { ok: false, error: 'Préstamo no encontrado' };
      const roundedAmount = roundCop(amount);
      if (roundedAmount <= 0)
        return { ok: false, error: 'El monto debe ser mayor a cero' };

      const effectiveDate = hasPermission('canChangePaymentDate')
        ? sanitizePlainText(date, 20) || todayString()
        : todayString();

      const effectiveRole: AccountRole = isOwner ? 'TITULAR' : 'COBRADOR';
      const effectiveCollectorId = activeAccount?.id;
      const effectiveCollectorName =
        activeAccount?.fullName || sessionRef.current.loggedInUser || undefined;

      commitDbUpdate((prev) => {
        const currentLoan = prev.loans.find((l) => l.id === loanId) || loan;
        const allocation = allocatePayment(currentLoan, roundedAmount, criteria);
        const newBalance = Math.max(
          0,
          roundCop(
            currentLoan.moraRemaining -
              allocation.mora +
              (currentLoan.interestRemaining - allocation.interest) +
              (currentLoan.capitalRemaining - allocation.capital)
          )
        );
        const payment: PaymentEntity = {
          id: nextId(prev.payments),
          clientId,
          loanId,
          date: effectiveDate,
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
          collectorId: effectiveCollectorId,
          collectorName: effectiveCollectorName,
          collectorRole: effectiveRole,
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
    [activeAccount, commitDbUpdate, hasPermission, isOwner, scopedClientIds, showToast]
  );

  const confirmTemporaryPayment = useCallback(
    (paymentId: number) => {
      if (!hasPermission('canRegisterPayments')) {
        showToast('No tienes permiso para confirmar pagos.');
        return;
      }
      let appliedNow = false;
      commitDbUpdate((prev) => {
        const ownerAccId = getOwnerAccount(prev)?.id ?? null;
        const payment = prev.payments.find(
          (p) => p.id === paymentId && p.isTemporary
        );
        if (!payment || roundCop(payment.amount) <= 0) return prev;
        if (scopedClientIds && !scopedClientIds.has(payment.clientId)) return prev;
        if (!isOwner && !doesPaymentBelongToCollector(payment, activeAccount, ownerAccId)) {
          return prev;
        }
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
                  collectorId: p.collectorId ?? activeAccount?.id,
                  collectorName:
                    p.collectorName ||
                    activeAccount?.fullName ||
                    sessionRef.current.loggedInUser ||
                    undefined,
                  collectorRole: p.collectorRole || (isOwner ? 'TITULAR' : 'COBRADOR'),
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
    [activeAccount, commitDbUpdate, hasPermission, isOwner, scopedClientIds, showToast]
  );

  const syncAllTemporaryPayments = useCallback(() => {
    if (!hasPermission('canRegisterPayments')) {
      showToast('No tienes permiso para aplicar pagos.');
      return;
    }
    const ownerAccId = getOwnerAccount(latestDbRef.current)?.id ?? null;
    const tempCount = latestDbRef.current.payments.filter(
      (p) =>
        p.isTemporary &&
        (!scopedClientIds || scopedClientIds.has(p.clientId)) &&
        (isOwner || doesPaymentBelongToCollector(p, activeAccount, ownerAccId))
    ).length;
    if (tempCount === 0) {
      showToast('No hay pagos pendientes por sincronizar');
      return;
    }
    commitDbUpdate((prev) => {
      const prevOwnerAccId = getOwnerAccount(prev)?.id ?? null;
      const loans = prev.loans.slice();
      const payments = prev.payments.map((p) => {
        if (!p.isTemporary) return p;
        if (scopedClientIds && !scopedClientIds.has(p.clientId)) return p;
        if (!isOwner && !doesPaymentBelongToCollector(p, activeAccount, prevOwnerAccId)) {
          return p;
        }
        const idx = loans.findIndex((l) => l.id === p.loanId);
        if (idx < 0) {
          return {
            ...p,
            isTemporary: false,
            collectorId: p.collectorId ?? activeAccount?.id,
            collectorName:
              p.collectorName ||
              activeAccount?.fullName ||
              sessionRef.current.loggedInUser ||
              undefined,
            collectorRole: p.collectorRole || (isOwner ? 'TITULAR' : 'COBRADOR'),
          };
        }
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
          collectorId: p.collectorId ?? activeAccount?.id,
          collectorName:
            p.collectorName ||
            activeAccount?.fullName ||
            sessionRef.current.loggedInUser ||
            undefined,
          collectorRole: p.collectorRole || (isOwner ? 'TITULAR' : 'COBRADOR'),
        };
      });
      return { ...prev, loans, payments };
    });
    showToast(`${tempCount} pago(s) temporales procesados y aplicados`);
  }, [activeAccount, commitDbUpdate, hasPermission, isOwner, scopedClientIds, showToast]);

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
      if (!hasPermission('canRegisterPayments')) {
        return { ok: false, error: 'No tienes permiso para editar pagos.' };
      }
      const amount = roundCop(patch.amount);
      if (amount <= 0) {
        return { ok: false, error: 'Ingresa un monto mayor a 0' };
      }
      commitDbUpdate((prev) => {
        const prevOwnerAccId = getOwnerAccount(prev)?.id ?? null;
        const payment = prev.payments.find(
          (p) => p.id === paymentId && p.isTemporary
        );
        if (!payment) return prev;
        if (scopedClientIds && !scopedClientIds.has(payment.clientId)) return prev;
        if (!isOwner && !doesPaymentBelongToCollector(payment, activeAccount, prevOwnerAccId)) {
          return prev;
        }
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
        const nextDate = hasPermission('canChangePaymentDate')
          ? sanitizePlainText(patch.date, 20) || payment.date
          : payment.date;
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId && p.isTemporary
              ? {
                  ...p,
                  amount,
                  paymentMethod:
                    sanitizePlainText(patch.paymentMethod, 40) || p.paymentMethod,
                  date: nextDate,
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
    [activeAccount, commitDbUpdate, hasPermission, isOwner, scopedClientIds, showToast]
  );

  const deleteTemporaryPayment = useCallback(
    (paymentId: number) => {
      if (!hasPermission('canRegisterPayments')) {
        showToast('No tienes permiso para eliminar pagos temporales.');
        return;
      }
      commitDbUpdate((prev) => {
        const prevOwnerAccId = getOwnerAccount(prev)?.id ?? null;
        return {
          ...prev,
          payments: prev.payments.filter(
            (p) =>
              !(
                p.id === paymentId &&
                p.isTemporary &&
                (!scopedClientIds || scopedClientIds.has(p.clientId)) &&
                (isOwner || doesPaymentBelongToCollector(p, activeAccount, prevOwnerAccId))
              )
          ),
        };
      });
      showToast('Pago temporal eliminado');
    },
    [activeAccount, commitDbUpdate, hasPermission, isOwner, scopedClientIds, showToast]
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
      if (!hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para registrar ventas.');
        return;
      }
      if (scopedClientIds && !scopedClientIds.has(clientId)) {
        showToast('Este cliente pertenece a otra ruta.');
        return;
      }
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

      commitDbUpdate((prev) => {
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
    [commitDbUpdate, hasPermission, scopedClientIds, showToast]
  );

  const addProduct = useCallback(
    (p: Omit<ProductEntity, 'id'>) => {
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para registrar productos.');
        return;
      }
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const updateProduct = useCallback(
    (p: ProductEntity) => {
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para actualizar productos.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        products: prev.products.map((x) => (x.id === p.id ? p : x)),
      }));
      showToast('Producto actualizado');
    },
    [commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const deleteProduct = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar productos.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        products: prev.products.filter((x) => x.id !== id),
      }));
      showToast('Producto eliminado');
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const restockProduct = useCallback(
    (productId: number, qty: number) => {
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para agregar existencias.');
        return;
      }
      if (qty <= 0) return;
      commitDbUpdate((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? { ...p, stock: p.stock + qty } : p
        ),
      }));
      showToast(`Existencias agregadas (+${qty})`);
    },
    [commitDbUpdate, hasPermission, isOwner, showToast]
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
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para registrar compras de inventario.');
        return;
      }
      if (quantity <= 0) return;
      commitDbUpdate((prev) => {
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
    [commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const addCatalogMeta = useCallback(
    (type: 'MARCA' | 'CATEGORIA' | 'PROVEEDOR', name: string) => {
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para modificar el catálogo.');
        return;
      }
      if (!name.trim()) return;
      commitDbUpdate((prev) => ({
        ...prev,
        catalogMeta: [
          ...prev.catalogMeta,
          { id: nextId(prev.catalogMeta), type, name: name.trim() },
        ],
      }));
      showToast(`${type} agregada: ${name.trim()}`);
    },
    [commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const deleteCatalogMeta = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar elementos del catálogo.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        catalogMeta: prev.catalogMeta.filter((m) => m.id !== id),
      }));
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const addCapitalBase = useCallback(
    (amount: number, description: string, date: string) => {
      if (!hasPermission('canViewCash')) {
        showToast('No tienes permiso para registrar bases de caja.');
        return;
      }
      const val = roundCop(amount);
      if (val <= 0) return;
      commitDbUpdate((prev) => ({
        ...prev,
        capitalBases: [
          {
            id: nextId(prev.capitalBases),
            amount: val,
            description: sanitizePlainText(description, 100) || 'Base operativa',
            routeCode: sessionRef.current.routeCode || 'RUTA-01',
            date: sanitizePlainText(date, 20) || todayString(),
            createdAt: Date.now(),
          },
          ...prev.capitalBases,
        ],
      }));
      showToast('Base registrada');
    },
    [commitDbUpdate, hasPermission, showToast]
  );

  const deleteCapitalBase = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar bases registradas.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        capitalBases: prev.capitalBases.filter((b) => b.id !== id),
      }));
      showToast('Base eliminada');
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const addExpense = useCallback(
    (
      description: string,
      amount: number,
      category: string,
      photoUri = ''
    ) => {
      if (!hasPermission('canViewCash')) {
        showToast('No tienes permiso para registrar gastos de caja.');
        return;
      }
      const val = roundCop(amount);
      const cleanDesc = sanitizePlainText(description, 120);
      if (!cleanDesc || val <= 0) return;
      commitDbUpdate((prev) => ({
        ...prev,
        expenses: [
          {
            id: nextId(prev.expenses),
            description: cleanDesc,
            amount: val,
            category: sanitizePlainText(category, 40) || 'Operativo',
            routeCode: sessionRef.current.routeCode || 'RUTA-01',
            date: todayString(),
            photoUri,
            createdAt: Date.now(),
          },
          ...prev.expenses,
        ],
      }));
      showToast('Gasto registrado');
    },
    [commitDbUpdate, hasPermission, showToast]
  );

  const deleteExpense = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar gastos.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      showToast('Gasto eliminado');
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const addRaffle = useCallback(
    (r: Omit<RaffleEntity, 'id' | 'soldTickets' | 'createdAt'>) => {
      if (!isOwner) {
        showToast('Solo el titular puede crear rifas.');
        return;
      }
      if (!r.title.trim()) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, isOwner, showToast]
  );

  const sellRaffleTicket = useCallback(
    (raffleId: number) => {
      if (!isOwner && !hasPermission('canRegisterLoans')) {
        showToast('No tienes permiso para vender boletas.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        raffles: prev.raffles.map((r) =>
          r.id === raffleId && r.soldTickets < r.totalTickets
            ? { ...r, soldTickets: r.soldTickets + 1 }
            : r
        ),
      }));
      showToast('Boleta vendida');
    },
    [commitDbUpdate, hasPermission, isOwner, showToast]
  );

  const deleteRaffle = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar rifas.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        raffles: prev.raffles.filter((r) => r.id !== id),
      }));
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const addMessageTemplate = useCallback(
    (title: string, body: string) => {
      if (!title.trim() || !body.trim()) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, showToast]
  );

  const updateMessageTemplate = useCallback(
    (t: MessageTemplateEntity) => {
      commitDbUpdate((prev) => ({
        ...prev,
        messageTemplates: prev.messageTemplates.map((x) =>
          x.id === t.id ? t : x
        ),
      }));
      showToast('Plantilla actualizada');
    },
    [commitDbUpdate, showToast]
  );

  const deleteMessageTemplate = useCallback(
    (id: number) => {
      commitDbUpdate((prev) => ({
        ...prev,
        messageTemplates: prev.messageTemplates.filter((x) => x.id !== id),
      }));
      showToast('Plantilla eliminada');
    },
    [commitDbUpdate, showToast]
  );

  const addHoliday = useCallback(
    (date: string, name: string) => {
      if (!isOwner) {
        showToast('Solo el titular puede agregar festivos.');
        return;
      }
      if (!date.trim() || !name.trim()) return;
      commitDbUpdate((prev) => ({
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
    [commitDbUpdate, isOwner, showToast]
  );

  const deleteHoliday = useCallback(
    (id: number) => {
      if (!isOwner) {
        showToast('Solo el titular puede eliminar festivos.');
        return;
      }
      commitDbUpdate((prev) => ({
        ...prev,
        holidays: prev.holidays.filter((h) => h.id !== id),
      }));
      showToast('Festivo eliminado');
    },
    [commitDbUpdate, isOwner, showToast]
  );

  const loadPresetHolidays = useCallback(
    (country: 'CO' | 'MX' | 'PE') => {
      if (!isOwner) {
        showToast('Solo el titular puede cargar festivos predefinidos.');
        return;
      }
      const list =
        country === 'MX'
          ? MEXICO_HOLIDAYS_2026
          : country === 'PE'
          ? PERU_HOLIDAYS_2026
          : COLOMBIA_HOLIDAYS_2026;
      const label =
        country === 'MX' ? 'México' : country === 'PE' ? 'Perú' : 'Colombia';
      let addedCount = 0;
      commitDbUpdate((prev) => {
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
    [commitDbUpdate, isOwner, showToast]
  );

  const updateSettings = useCallback((partial: Partial<DisplaySettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const setRouteCode = useCallback(
    (code: string) => {
      const clean = sanitizePlainText(code, 24).toUpperCase();
      if (!clean) return;
      if (!isOwner && !accountCanAccessRoute(activeAccount, clean)) {
        showToast('Solo puedes operar las rutas asignadas por el titular.');
        return;
      }
      setSession((prev) => ({ ...prev, routeCode: clean }));
    },
    [activeAccount, isOwner, showToast]
  );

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
    if (!isOwner) {
      showToast('Solo el titular de la cartera puede exportar respaldos completos.');
      return '';
    }
    const cleanDb: RutaCobroDb = {
      ...db,
      accounts: redactCredentialsForExport(db.accounts),
    };
    const cleanSettings: DisplaySettings = { ...settings, pinCode: '' };
    return JSON.stringify(
      {
        app: 'RutaCobro',
        version: 2,
        ownerPhone: session.ownerPhone,
        exportedAt: new Date().toISOString(),
        settings: cleanSettings,
        db: cleanDb,
      },
      null,
      2
    );
  }, [db, isOwner, session.ownerPhone, settings, showToast]);

  const restoreBackupJson = useCallback(
    (jsonText: string) => {
      if (!isOwner) {
        return {
          ok: false,
          message: 'Solo el titular de la cartera puede restaurar copias de seguridad.',
        };
      }
      try {
        const parsedRaw = JSON.parse(jsonText);
        const parsed = sanitizeImportedObject(parsedRaw) as {
          db?: Partial<RutaCobroDb>;
          settings?: Partial<DisplaySettings>;
        };
        const targetDb: Partial<RutaCobroDb> = parsed.db || (parsed as Partial<RutaCobroDb>);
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
        const ownerTel = cleanColombianPhone(session.ownerPhone);
        const currentOwner = getOwnerAccount(latestDbRef.current);
        const normalized = normalizeLoadedDb(targetDb);

        // Preserve current authenticated owner's PIN credentials and enforce strict owner isolation
        const restoredAccounts: AccountEntity[] = normalized.accounts.map((acc, idx) => {
          const isRestoredOwner =
            resolveAccountRole(acc) === 'TITULAR' || idx === 0;
          if (isRestoredOwner && currentOwner) {
            return {
              ...acc,
              role: 'TITULAR',
              ownerPhone: ownerTel,
              pinHash: currentOwner.pinHash,
              pinSalt: currentOwner.pinSalt,
              isActive: true,
            };
          }
          return {
            ...acc,
            ownerPhone: ownerTel,
          };
        });

        const merged: RutaCobroDb = {
          ...normalized,
          accounts:
            restoredAccounts.length > 0
              ? restoredAccounts
              : latestDbRef.current.accounts,
        };
        commitDbUpdate(() => merged, { markPendingSync: true });
        if (parsed.settings) {
          const safeSet = sanitizeImportedObject(parsed.settings);
          setSettings({ ...DEFAULT_DISPLAY_SETTINGS, ...safeSet, pinCode: '' });
        }
        const msg = `Copia restaurada: ${merged.clients.length} clientes y ${merged.loans.length} créditos.`;
        showToast(msg);
        return { ok: true, message: msg };
      } catch {
        return { ok: false, message: 'JSON inválido o corrupto.' };
      }
    },
    [commitDbUpdate, isOwner, session.ownerPhone, showToast]
  );

  const createEncryptedBackupRcbak = useCallback(async () => {
    if (!isOwner) {
      return {
        ok: false,
        error: 'Solo el titular de la cartera puede generar respaldos cifrados manuales.',
      };
    }
    const ownerTel = cleanColombianPhone(sessionRef.current.ownerPhone);
    if (!isValidColombianMobile(ownerTel)) {
      return {
        ok: false,
        error: 'No hay un teléfono titular válido en sesión.',
      };
    }
    try {
      const today = todayString();
      const { fileName, serializedJson } = await encryptPortfolioRcbak({
        ownerPhone: ownerTel,
        createdDate: today,
        db: latestDbRef.current,
        settings,
      });
      const savedMeta = await saveDailyEncryptedBackupToAppStorage({
        ownerPhone: ownerTel,
        dateStr: today,
        fileName,
        serializedJson,
      });
      setDailyRcbakMeta(savedMeta);
      return { ok: true, fileName, content: serializedJson };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo cifrar el respaldo .rcbak.',
      };
    }
  }, [isOwner, settings]);

  const restoreEncryptedBackupRcbak = useCallback(
    async (rawText: string): Promise<{ ok: boolean; message: string }> => {
      const activeSess = sessionRef.current;
      const ownerTel = cleanColombianPhone(activeSess.ownerPhone);
      if (!activeSess.loggedInUser || !isValidColombianMobile(ownerTel)) {
        return {
          ok: false,
          message: 'Debes iniciar sesión antes de importar un respaldo cifrado (.rcbak).',
        };
      }

      const decrypted = await decryptAndValidateRcbak({
        rawText,
        sessionOwnerPhone: ownerTel,
        activeRole: activeSess.activeRole,
        activeAccount,
      });
      if (!decrypted.ok) {
        return { ok: false, message: decrypted.error };
      }

      const targetDb = decrypted.payload.db;
      const normalized = normalizeLoadedDb(targetDb);

      // Preventive local backup before applying .rcbak snapshot
      const currentSnapshot = latestDbRef.current;
      const preMeta: PreRestoreBackupMeta = {
        savedAt: new Date().toISOString(),
        clientsCount: currentSnapshot.clients.length,
        loansCount: currentSnapshot.loans.length,
        paymentsCount: currentSnapshot.payments.length,
      };
      try {
        localStorage.setItem(
          portfolioPreRestoreKey(ownerTel),
          JSON.stringify({
            ...preMeta,
            reason: 'pre_rcbak_restore',
            db: currentSnapshot,
          })
        );
        setPreRestoreBackupMeta(preMeta);
      } catch {
        // ignore quota issues
      }

      const currentOwner = getOwnerAccount(currentSnapshot);
      const restoredAccounts: AccountEntity[] = normalized.accounts.map((acc, idx) => {
        const isRestoredOwner = resolveAccountRole(acc) === 'TITULAR' || idx === 0;
        const localMatch = currentSnapshot.accounts.find(
          (la) =>
            la.id === acc.id ||
            la.username.toLowerCase() === acc.username.toLowerCase() ||
            (acc.collectorPhone &&
              cleanColombianPhone(la.collectorPhone || '') ===
                cleanColombianPhone(acc.collectorPhone))
        );
        if (isRestoredOwner) {
          return {
            ...acc,
            role: 'TITULAR',
            ownerPhone: ownerTel,
            pinHash: currentOwner?.pinHash || acc.pinHash || '',
            pinSalt: currentOwner?.pinSalt || acc.pinSalt || '',
            isActive: true,
          };
        }
        return {
          ...acc,
          ownerPhone: ownerTel,
          pinHash: localMatch?.pinHash || acc.pinHash || '',
          pinSalt: localMatch?.pinSalt || acc.pinSalt || '',
        };
      });

      const finalAccounts =
        restoredAccounts.length > 0
          ? restoredAccounts
          : currentSnapshot.accounts;

      // Preserve active collector role/permissions enforcement if imported while logged in as Cobrador
      if (activeSess.activeRole === 'COBRADOR') {
        const matchedCollector = finalAccounts.find(
          (a) =>
            resolveAccountRole(a) === 'COBRADOR' &&
            (a.id === activeSess.activeAccountId ||
              a.username.toLowerCase() === (activeAccount?.username || '').toLowerCase() ||
              a.fullName.toLowerCase() === (activeSess.loggedInUser || '').toLowerCase())
        );
        if (matchedCollector && matchedCollector.isActive === false) {
          showToast('Tu acceso de cobrador figura suspendido en este respaldo.');
          logout();
          return {
            ok: false,
            message: 'Tu acceso de cobrador figura suspendido en este respaldo.',
          };
        }
      }

      const merged: RutaCobroDb = {
        ...normalized,
        accounts: stripSecretsFromAccounts(finalAccounts),
      };
      commitDbUpdate(() => merged, { markPendingSync: true });
      if (decrypted.payload.settings && isOwner) {
        const safeSet = sanitizeImportedObject(decrypted.payload.settings);
        setSettings({ ...DEFAULT_DISPLAY_SETTINGS, ...safeSet, pinCode: '' });
      }
      const msg = `Respaldo cifrado (.rcbak) verificado y restaurado: ${merged.clients.length} clientes y ${merged.loans.length} créditos.`;
      showToast(msg);
      return { ok: true, message: msg };
    },
    [activeAccount, commitDbUpdate, isOwner, logout, showToast]
  );

  const restoreCloudBackup = useCallback(
    (
      clientes: ClientEntity[],
      movimientos: Array<Record<string, unknown>>,
      options?: {
        fromRemoteLogin?: boolean;
        preserveRecentPayments?: boolean;
        localSyncBaselineMs?: number;
        extra?: Partial<CloudBackupResult>;
      }
    ) => {
      const effectiveIsOwner = sessionRef.current.loggedInUser
        ? (sessionRef.current.activeRole || 'TITULAR') === 'TITULAR'
        : isOwner;
      if (!effectiveIsOwner && !options?.fromRemoteLogin) {
        return {
          ok: false,
          message: 'Solo el titular de la cartera puede restaurar desde la nube.',
        };
      }
      const ownerPhone = cleanColombianPhone(sessionRef.current.ownerPhone);
      if (!isValidColombianMobile(ownerPhone)) {
        return {
          ok: false,
          message: 'No hay un teléfono titular activo para aislar la restauración.',
        };
      }
      if (!Array.isArray(clientes)) {
        return {
          ok: false,
          message: 'El respaldo en la nube no contiene una lista de clientes válida.',
        };
      }

      const rawClientes: ClientEntity[] = clientes
        .filter((c) => Boolean(c && typeof c === 'object' && typeof c.name === 'string'))
        .map((c, idx) => ({
          ...sanitizeImportedObject(c),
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
      const seenClientIds = new Set<number>();
      const sanitizedClientes: ClientEntity[] = [];
      for (const c of rawClientes) {
        if (!seenClientIds.has(c.id)) {
          seenClientIds.add(c.id);
          sanitizedClientes.push(c);
        }
      }

      const loans: LoanEntity[] = [];
      const payments: PaymentEntity[] = [];
      const sales: SaleEntity[] = [];
      const capitalBases: CapitalBaseEntity[] = [];
      const expenses: ExpenseEntity[] = [];
      const clientNotes: ClientNoteEntity[] = [];
      const clientPhotos: ClientPhotoEntity[] = [];
      const clientReferences: ClientReferenceEntity[] = [];
      const rawUsersFromMovimientos: AccountEntity[] = [];

      const seenLoanIds = new Set<number>();
      const seenPaymentIds = new Set<number>();
      const seenSaleIds = new Set<number>();
      const seenBaseIds = new Set<number>();
      const seenExpenseIds = new Set<number>();
      const seenNoteIds = new Set<number>();
      const seenPhotoIds = new Set<number>();
      const seenRefIds = new Set<number>();

      const pushBase = (rawBase: Partial<CapitalBaseEntity>) => {
        const id = Number(rawBase.id) || capitalBases.length + 1;
        if (seenBaseIds.has(id)) return;
        seenBaseIds.add(id);
        capitalBases.push({
          id,
          amount: Math.max(0, roundCop(Number(rawBase.amount) || 0)),
          description: sanitizePlainText(String(rawBase.description || 'Base'), 120),
          routeCode: sanitizePlainText(String(rawBase.routeCode || 'RUTA-01'), 24).toUpperCase(),
          date: sanitizePlainText(String(rawBase.date || todayString()), 20),
          createdAt: Number(rawBase.createdAt) || Date.now(),
        });
      };

      const pushExpense = (rawExp: Partial<ExpenseEntity>) => {
        const id = Number(rawExp.id) || expenses.length + 1;
        if (seenExpenseIds.has(id)) return;
        seenExpenseIds.add(id);
        expenses.push({
          id,
          description: sanitizePlainText(String(rawExp.description || 'Gasto'), 140),
          amount: Math.max(0, roundCop(Number(rawExp.amount) || 0)),
          category: sanitizePlainText(String(rawExp.category || 'GENERAL'), 40),
          ...(rawExp.routeCode
            ? { routeCode: sanitizePlainText(String(rawExp.routeCode), 24).toUpperCase() }
            : {}),
          date: sanitizePlainText(String(rawExp.date || todayString()), 20),
          photoUri: typeof rawExp.photoUri === 'string' ? rawExp.photoUri : '',
          createdAt: Number(rawExp.createdAt) || Date.now(),
        });
      };

      const pushNote = (rawNote: Partial<ClientNoteEntity>) => {
        const id = Number(rawNote.id) || clientNotes.length + 1;
        const clientId = Number(rawNote.clientId) || 0;
        if (seenNoteIds.has(id) || clientId <= 0) return;
        seenNoteIds.add(id);
        clientNotes.push({
          id,
          clientId,
          content: sanitizePlainText(String(rawNote.content || ''), 300),
          date: sanitizePlainText(String(rawNote.date || todayString()), 20),
          createdAt: Number(rawNote.createdAt) || Date.now(),
        });
      };

      const pushPhoto = (rawPhoto: Partial<ClientPhotoEntity>) => {
        const id = Number(rawPhoto.id) || clientPhotos.length + 1;
        const clientId = Number(rawPhoto.clientId) || 0;
        const uri = typeof rawPhoto.uri === 'string' ? rawPhoto.uri : '';
        if (seenPhotoIds.has(id) || clientId <= 0 || !uri) return;
        seenPhotoIds.add(id);
        clientPhotos.push({
          id,
          clientId,
          uri,
          description: sanitizePlainText(String(rawPhoto.description || ''), 140),
          createdAt: Number(rawPhoto.createdAt) || Date.now(),
        });
      };

      const pushRef = (rawRef: Partial<ClientReferenceEntity>) => {
        const id = Number(rawRef.id) || clientReferences.length + 1;
        const clientId = Number(rawRef.clientId) || 0;
        if (seenRefIds.has(id) || clientId <= 0) return;
        seenRefIds.add(id);
        clientReferences.push({
          id,
          clientId,
          name: sanitizePlainText(String(rawRef.name || ''), 80),
          phone: cleanColombianPhone(String(rawRef.phone || '')) || sanitizePlainText(String(rawRef.phone || ''), 20),
          address: sanitizePlainText(String(rawRef.address || ''), 140),
          createdAt: Number(rawRef.createdAt) || Date.now(),
        });
      };

      if (Array.isArray(movimientos)) {
        for (const raw of movimientos) {
          if (!raw || typeof raw !== 'object') continue;
          const copy = sanitizeImportedObject({ ...raw }) as Record<string, unknown>;
          const tipo = copy._tipo;
          delete copy._tipo;

          if (tipo === 'usuario') {
            rawUsersFromMovimientos.push(copy as unknown as AccountEntity);
          } else if (tipo === 'caja_base' || tipo === 'base') {
            pushBase(copy as Partial<CapitalBaseEntity>);
          } else if (tipo === 'caja_gasto' || tipo === 'gasto') {
            pushExpense(copy as Partial<ExpenseEntity>);
          } else if (tipo === 'nota') {
            pushNote(copy as Partial<ClientNoteEntity>);
          } else if (tipo === 'foto') {
            pushPhoto(copy as Partial<ClientPhotoEntity>);
          } else if (tipo === 'referencia') {
            pushRef(copy as Partial<ClientReferenceEntity>);
          } else if (
            tipo === 'credito' ||
            (tipo === undefined &&
              ('capitalInitial' in copy || 'installmentAmount' in copy))
          ) {
            const rawLoan = copy as Partial<LoanEntity>;
            const loanId = Number(rawLoan.id) || loans.length + 1;
            if (seenLoanIds.has(loanId)) continue;
            seenLoanIds.add(loanId);
            loans.push({
              id: loanId,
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
            const saleId = Number(rawSale.id) || sales.length + 1;
            if (seenSaleIds.has(saleId)) continue;
            seenSaleIds.add(saleId);
            sales.push({
              id: saleId,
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
            const paymentId = Number(rawPay.id) || payments.length + 1;
            if (seenPaymentIds.has(paymentId)) continue;
            seenPaymentIds.add(paymentId);
            const rawRole = rawPay.collectorRole;
            const collectorRole: AccountRole | undefined =
              rawRole === 'TITULAR' || rawRole === 'COBRADOR' ? rawRole : undefined;
            const collectorIdNum = Number(rawPay.collectorId);
            payments.push({
              id: paymentId,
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
              ...(Number.isFinite(collectorIdNum) && collectorIdNum > 0
                ? { collectorId: collectorIdNum }
                : {}),
              ...(typeof rawPay.collectorName === 'string' && rawPay.collectorName.trim()
                ? { collectorName: sanitizePlainText(rawPay.collectorName, 60) }
                : {}),
              ...(collectorRole ? { collectorRole } : {}),
              createdAt: Number(rawPay.createdAt) || Date.now(),
            });
          }
        }
      }

      if (options?.extra) {
        if (Array.isArray(options.extra.capitalBases)) {
          options.extra.capitalBases.forEach((b) => b && pushBase(sanitizeImportedObject(b)));
        }
        if (Array.isArray(options.extra.expenses)) {
          options.extra.expenses.forEach((e) => e && pushExpense(sanitizeImportedObject(e)));
        }
        if (Array.isArray(options.extra.clientNotes)) {
          options.extra.clientNotes.forEach((n) => n && pushNote(sanitizeImportedObject(n)));
        }
        if (Array.isArray(options.extra.clientPhotos)) {
          options.extra.clientPhotos.forEach((p) => p && pushPhoto(sanitizeImportedObject(p)));
        }
        if (Array.isArray(options.extra.clientReferences)) {
          options.extra.clientReferences.forEach((r) => r && pushRef(sanitizeImportedObject(r)));
        }
      }

      const rawCombinedUsers = [
        ...(Array.isArray(options?.extra?.users) ? options.extra.users : []),
        ...rawUsersFromMovimientos,
      ];
      const sanitizedCloudUsers = sanitizeUsersForSync(rawCombinedUsers).map((u) => ({
        ...u,
        ownerPhone,
      }));

      const hasAnyCloudPortfolioItems =
        sanitizedClientes.length > 0 ||
        loans.length > 0 ||
        payments.length > 0 ||
        sales.length > 0 ||
        capitalBases.length > 0 ||
        expenses.length > 0 ||
        clientNotes.length > 0 ||
        clientPhotos.length > 0 ||
        clientReferences.length > 0;

      if (!hasAnyCloudPortfolioItems && sanitizedCloudUsers.length === 0) {
        return {
          ok: false,
          message: 'El respaldo en la nube está vacío (0 registros).',
        };
      }

      // Respaldo preventivo automático aislado por titular en localStorage antes de sobrescribir cartera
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
          portfolioPreRestoreKey(ownerPhone),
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

      let reconciledAccounts: AccountEntity[] = [];
      let mergedLocalOnlyPaymentsCount = 0;

      commitDbUpdate(
        (prev) => {
          const prevOwner = getOwnerAccount(prev);
          let finalAccounts = prev.accounts;
          if (sanitizedCloudUsers.length > 0) {
            const seenUserKeys = new Set<string>();
            const mergedUsers: AccountEntity[] = [];
            for (const cloudUser of sanitizedCloudUsers) {
              const role = resolveAccountRole(cloudUser);
              const dedupeKey =
                role === 'TITULAR'
                  ? 'TITULAR'
                  : `COL:${(cloudUser.username || '').toLowerCase()}`;
              if (seenUserKeys.has(dedupeKey)) continue;
              seenUserKeys.add(dedupeKey);

              const localMatch = prev.accounts.find(
                (la) =>
                  la.id === cloudUser.id ||
                  la.username.toLowerCase() === cloudUser.username.toLowerCase() ||
                  (cloudUser.collectorPhone &&
                    cleanColombianPhone(la.collectorPhone || '') ===
                      cleanColombianPhone(cloudUser.collectorPhone))
              );
              mergedUsers.push({
                ...cloudUser,
                pinHash: cloudUser.pinHash || localMatch?.pinHash || '',
                pinSalt: cloudUser.pinSalt || localMatch?.pinSalt || '',
                ownerPhone,
                isActive: role === 'TITULAR' ? true : cloudUser.isActive !== false,
                ...(role === 'TITULAR'
                  ? {
                      role: 'TITULAR' as const,
                      canRegisterPayments: true,
                      canChangePaymentDate: true,
                      canRegisterLoans: true,
                      canDeleteLoans: true,
                      canModifyClients: true,
                      canViewCash: true,
                      canCreateClients: true,
                      canDeleteClients: true,
                    }
                  : {}),
              });
            }
            if (!mergedUsers.some((u) => resolveAccountRole(u) === 'TITULAR') && prevOwner) {
              mergedUsers.unshift(prevOwner);
            }
            finalAccounts = stripSecretsFromAccounts(mergedUsers);
          }
          reconciledAccounts = finalAccounts;

          if (!hasAnyCloudPortfolioItems) {
            return {
              ...prev,
              accounts: finalAccounts,
            };
          }

          // Preserve recent local payments (or temporary offline payments) not yet in cloud snapshot
          let finalLoans = loans.slice();
          const finalPayments = payments.slice();

          if (options?.preserveRecentPayments && prev.payments.length > 0) {
            const baselineCutoffMs =
              options.localSyncBaselineMs && options.localSyncBaselineMs > 0
                ? Math.max(0, options.localSyncBaselineMs - 180_000)
                : Date.now() - 6 * 60 * 60 * 1000;

            const cloudPaySigSet = new Set(
              payments.map(
                (cp) => `${cp.loanId}:${cp.date}:${cp.amount}:${cp.createdAt}`
              )
            );
            const cloudLoanIdSet = new Set(loans.map((l) => l.id));

            for (const lp of prev.payments) {
              const sig = `${lp.loanId}:${lp.date}:${lp.amount}:${lp.createdAt}`;
              const alreadyInCloud =
                seenPaymentIds.has(lp.id) || cloudPaySigSet.has(sig);
              if (alreadyInCloud) continue;

              const isRecentLocal =
                lp.isTemporary || (lp.createdAt || 0) >= baselineCutoffMs;
              if (!isRecentLocal || !cloudLoanIdSet.has(lp.loanId)) continue;

              let safePayId = lp.id;
              while (seenPaymentIds.has(safePayId)) {
                safePayId += 1;
              }
              seenPaymentIds.add(safePayId);
              finalPayments.push({ ...lp, id: safePayId });
              mergedLocalOnlyPaymentsCount += 1;

              if (!lp.isTemporary) {
                finalLoans = finalLoans.map((rl) => {
                  if (rl.id !== lp.loanId) return rl;
                  const alloc = allocatePayment(rl, lp.amount, lp.criteria);
                  return applyAllocationToLoan(
                    rl,
                    lp.amount,
                    alloc,
                    lp.includeArrears
                  );
                });
              }
            }
          }

          return {
            ...prev,
            accounts: finalAccounts,
            clients: sanitizedClientes,
            loans: finalLoans,
            payments: finalPayments,
            sales,
            capitalBases: capitalBases.length > 0 ? capitalBases : prev.capitalBases,
            expenses: expenses.length > 0 ? expenses : prev.expenses,
            clientPhotos:
              clientPhotos.length > 0
                ? seenClientIds.size > 0
                  ? clientPhotos.filter((p) => seenClientIds.has(p.clientId))
                  : clientPhotos
                : prev.clientPhotos.filter((p) => seenClientIds.has(p.clientId)),
            clientReferences:
              clientReferences.length > 0
                ? seenClientIds.size > 0
                  ? clientReferences.filter((r) => seenClientIds.has(r.clientId))
                  : clientReferences
                : prev.clientReferences.filter((r) => seenClientIds.has(r.clientId)),
            clientNotes:
              clientNotes.length > 0
                ? seenClientIds.size > 0
                  ? clientNotes.filter((n) => seenClientIds.has(n.clientId))
                  : clientNotes
                : prev.clientNotes.filter((n) => seenClientIds.has(n.clientId)),
          };
        },
        { markPendingSync: false }
      );

      syncPortfolioCollectorsInIndex(ownerPhone, reconciledAccounts);

      // Reconcile active COBRADOR session with restored cloud permissions/routes/status
      const activeSess = sessionRef.current;
      if (
        activeSess.loggedInUser &&
        activeSess.activeRole === 'COBRADOR' &&
        reconciledAccounts.length > 0
      ) {
        const matchedCollector = reconciledAccounts.find(
          (a) =>
            resolveAccountRole(a) === 'COBRADOR' &&
            (a.id === activeSess.activeAccountId ||
              a.fullName.toLowerCase() === activeSess.loggedInUser?.toLowerCase() ||
              a.username.toLowerCase() === activeSess.loggedInUser?.toLowerCase())
        );
        if (matchedCollector) {
          if (matchedCollector.isActive === false) {
            showToast('Tu acceso de cobrador está suspendido por el titular.');
            logout();
            return {
              ok: false,
              message: 'Acceso de cobrador suspendido por el titular.',
            };
          }
          const assigned =
            matchedCollector.assignedRoutes && matchedCollector.assignedRoutes.length > 0
              ? matchedCollector.assignedRoutes
              : [matchedCollector.routeCode || activeSess.routeCode || 'RUTA-01'];
          setSession((prev) => ({
            ...prev,
            loggedInUser: matchedCollector.fullName,
            routeCode: matchedCollector.routeCode || assigned[0] || 'RUTA-01',
            activeAccountId: matchedCollector.id,
            activeRole: 'COBRADOR',
            assignedRoutes: assigned,
          }));
        }
      }

      if (mergedLocalOnlyPaymentsCount > 0) {
        try {
          localStorage.setItem(portfolioPendingSyncKey(ownerPhone), '1');
        } catch {
          // ignore
        }
        setSyncStatus('pending');
        scheduleIdleCloudSync(700);
      } else {
        try {
          localStorage.removeItem(portfolioPendingSyncKey(ownerPhone));
        } catch {
          // ignore
        }
        const syncedIso =
          options?.extra?.updatedAt ||
          options?.extra?.actualizadoEn ||
          new Date().toISOString();
        writePersistedLastSyncAt(ownerPhone, syncedIso);
        setSyncStatus('synced');
        setLastSyncAt(syncedIso);
        setLastAutoSyncCheckAt(syncedIso);
        setLastSyncError(null);
      }

      const msg = hasAnyCloudPortfolioItems
        ? `Respaldo en la nube restaurado: ${sanitizedClientes.length} clientes, ${loans.length} créditos y ${payments.length + mergedLocalOnlyPaymentsCount} abonos.`
        : `Usuarios sincronizados desde la nube (${reconciledAccounts.length}).`;
      if (!options?.preserveRecentPayments) {
        showToast(msg);
      } else {
        showToast(
          mergedLocalOnlyPaymentsCount > 0
            ? `Nube actualizada conservando ${mergedLocalOnlyPaymentsCount} abono(s) reciente(s).`
            : 'Cartera actualizada desde la nube.'
        );
      }
      return { ok: true, message: msg };
    },
    [commitDbUpdate, isOwner, logout, scheduleIdleCloudSync, showToast]
  );

  restoreCloudBackupRef.current = restoreCloudBackup;

  const rollbackPreRestoreBackup = useCallback(() => {
    if (!isOwner) {
      return {
        ok: false,
        message: 'Solo el titular puede revertir copias preventivas.',
      };
    }
    const ownerPhone = cleanColombianPhone(sessionRef.current.ownerPhone);
    if (!isValidColombianMobile(ownerPhone)) {
      return {
        ok: false,
        message: 'No hay cartera titular activa.',
      };
    }
    try {
      const raw = localStorage.getItem(portfolioPreRestoreKey(ownerPhone));
      if (!raw) {
        return {
          ok: false,
          message: 'No hay copia preventiva local disponible para revertir.',
        };
      }
      const parsed = sanitizeImportedObject(JSON.parse(raw)) as {
        db?: Partial<RutaCobroDb>;
      };
      if (!parsed?.db || !Array.isArray(parsed.db.clients)) {
        return {
          ok: false,
          message: 'La copia preventiva local está dañada o incompleta.',
        };
      }
      const currentOwner = getOwnerAccount(latestDbRef.current);
      const normalized = normalizeLoadedDb(parsed.db);
      const restoredAccounts: AccountEntity[] = normalized.accounts.map((acc, idx) => {
        const isRestoredOwner = resolveAccountRole(acc) === 'TITULAR' || idx === 0;
        if (isRestoredOwner && currentOwner) {
          return {
            ...acc,
            role: 'TITULAR',
            ownerPhone,
            pinHash: currentOwner.pinHash,
            pinSalt: currentOwner.pinSalt,
            isActive: true,
          };
        }
        return { ...acc, ownerPhone };
      });
      const safeRestored: RutaCobroDb = {
        ...normalized,
        accounts:
          restoredAccounts.length > 0
            ? restoredAccounts
            : latestDbRef.current.accounts,
      };
      commitDbUpdate(() => safeRestored, { markPendingSync: true });
      const msg = `Cartera anterior restaurada (${safeRestored.clients.length} clientes, ${safeRestored.loans.length} créditos).`;
      showToast(msg);
      return { ok: true, message: msg };
    } catch {
      return {
        ok: false,
        message: 'No se pudo leer la copia preventiva local.',
      };
    }
  }, [commitDbUpdate, isOwner, showToast]);

  const value: PortfolioContextValue = {
    db,
    session,
    activeAccount,
    isOwner,
    scopedClientIds,
    hasPermission,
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
    inspectOwnerPhoneStatus,
    loginAsOwner,
    loginAsCollector,
    hydrateRemoteAccountSession,
    createAccount,
    updateAccountPin,
    updateAccount,
    deleteAccount,
    switchUserAccount,
    logout,
    wipeLocalPortfolioData,
    checkDuplicateIdentification,
    checkDuplicatePhone,
    saveClient,
    createClientFromVoice,
    saveRoutingOrder,
    setClientHidden,
    deleteClient,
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
    dailyRcbakMeta,
    createEncryptedBackupRcbak,
    restoreEncryptedBackupRcbak,
    syncStatus,
    lastSyncAt,
    lastAutoSyncCheckAt,
    lastSyncError,
    reportSyncError,
    syncNow: manualSyncNow,
    notifySubscriptionActivated,
    restoreCloudBackup,
    preRestoreBackupMeta,
    rollbackPreRestoreBackup,
    activeSeason,
    seasonalGreetings,
    isClientGreetedThisSeason,
    markSeasonalGreetingSent,
    clearSeasonalGreetingSent,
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
