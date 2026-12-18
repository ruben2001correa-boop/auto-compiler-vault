export type AccountRole = 'TITULAR' | 'COBRADOR';

export interface AccountEntity {
  id: number;
  username: string;
  password?: string;
  pinHash?: string;
  pinSalt?: string;
  role?: AccountRole;
  ownerPhone?: string;
  collectorPhone?: string;
  assignedRoutes?: string[];
  isActive?: boolean;
  fullName: string;
  routeCode: string;
  canRegisterPayments: boolean;
  canChangePaymentDate: boolean;
  canRegisterLoans: boolean;
  canDeleteLoans: boolean;
  canModifyClients: boolean;
  canViewCash: boolean;
  canCreateClients: boolean;
  canDeleteClients: boolean;
}

export interface ClientEntity {
  id: number;
  name: string;
  identification: string;
  idType: string;
  phone: string;
  address: string;
  city: string;
  email: string;
  company: string;
  groupName: string;
  loanLimit: number;
  routeCode: string;
  position: number;
  collectionDays: string;
  referencesText: string;
  photoUris: string;
  latitude: number | null;
  longitude: number | null;
  scheduledDate: string | null;
  scheduledNote: string | null;
  statusLabel: string;
  isActive: boolean;
  isFavorite: boolean;
  isHidden: boolean;
  isRenewed: boolean;
  createdAt: number;
}

export interface ClientPhotoEntity {
  id: number;
  clientId: number;
  uri: string;
  description: string;
  createdAt: number;
}

export interface ClientReferenceEntity {
  id: number;
  clientId: number;
  name: string;
  phone: string;
  address: string;
  createdAt: number;
}

export interface LoanEntity {
  id: number;
  clientId: number;
  code: string;
  modality: string;
  interestRatePercent: number;
  capitalInitial: number;
  capitalRemaining: number;
  interestRemaining: number;
  moraRemaining: number;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  overdueInstallments: number;
  daysOverdue: number;
  startDate: string;
  nextDueDate: string;
  note: string;
  isSaleCredit: boolean;
  createdAt: number;
}

export interface PaymentEntity {
  id: number;
  clientId: number;
  loanId: number;
  date: string;
  amount: number;
  paymentMethod: string;
  paymentType: string;
  criteria: string;
  includeArrears: boolean;
  note: string;
  appliedMora: number;
  appliedInterest: number;
  appliedCapital: number;
  balanceAfter: number;
  isTemporary: boolean;
  collectorId?: number;
  collectorName?: string;
  collectorRole?: AccountRole;
  createdAt: number;
}

export interface ClientNoteEntity {
  id: number;
  clientId: number;
  content: string;
  date: string;
  createdAt: number;
}

export interface ProductEntity {
  id: number;
  code: string;
  name: string;
  price: number;
  stock: number;
  costPrice: number;
  brand: string;
  category: string;
  supplier: string;
}

export interface SaleEntity {
  id: number;
  clientId: number;
  loanId: number | null;
  date: string;
  saleType: string;
  periodicity: string;
  installments: number;
  phone: string;
  internalCode: string;
  note: string;
  subtotal: number;
  additional: number;
  discount: number;
  tax: number;
  total: number;
  itemsSummary: string;
  createdAt: number;
}

export interface ExpenseEntity {
  id: number;
  description: string;
  amount: number;
  category: string;
  routeCode?: string;
  date: string;
  photoUri: string;
  createdAt: number;
}

export interface RaffleEntity {
  id: number;
  title: string;
  ticketPrice: number;
  totalTickets: number;
  soldTickets: number;
  prize: string;
  drawDate: string;
  createdAt: number;
}

export interface MessageTemplateEntity {
  id: number;
  title: string;
  body: string;
  createdAt: number;
}

export interface HolidayEntity {
  id: number;
  date: string;
  name: string;
  isPreset: boolean;
}

export interface CapitalBaseEntity {
  id: number;
  amount: number;
  description: string;
  routeCode: string;
  date: string;
  createdAt: number;
}

export interface CatalogMetaEntity {
  id: number;
  type: 'MARCA' | 'CATEGORIA' | 'PROVEEDOR';
  name: string;
}

export interface InventoryPurchaseEntity {
  id: number;
  productId: number;
  productName: string;
  supplier: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  date: string;
  note: string;
  createdAt: number;
}

export interface DisplaySettings {
  appName: string;
  compactList: boolean;
  showIcons: boolean;
  hideClients: boolean;
  fontScale: number;
  rowHeightScale: number;
  lowSignalMode: boolean;
  pinCode: string;
  companyName: string;
  companyNit: string;
  companyPhone: string;
  companyAddress: string;
  receiptNote: string;
  collectSundays: boolean;
  allowFreeDays: boolean;
  excludeHolidayMora: boolean;
  receiptStyle: string;
  printerName: string;
  printerAddress: string;
  trackGps: boolean;
  helpWhatsAppNumber: string;
}

export interface ClientWithLoans {
  client: ClientEntity;
  loans: LoanEntity[];
  totalBalance: number;
  totalCapital: number;
  totalInterest: number;
  totalMora: number;
  totalOverdueCount: number;
  maxDaysOverdue: number;
  primaryLoan: LoanEntity | null;
}

export interface SaleCartItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  matchedName?: string;
  matchedRoute?: string;
  isInOtherRoute: boolean;
}

export type PositionSort =
  | 'POSITION_ASC'
  | 'BALANCE_DESC'
  | 'OVERDUE_DESC'
  | 'NAME_ASC';

export type DrawerFilterMode =
  | 'ALL'
  | 'FAVORITES'
  | 'VISIT_BY_DAY'
  | 'NO_PAY_DAYS'
  | 'ABOUT_TO_FINISH'
  | 'OVERDUE'
  | 'SCHEDULED'
  | 'NEW_CLIENTS'
  | 'RENEWED_CLIENTS';

export type ScreenRoute =
  | { name: 'login' }
  | { name: 'route' }
  | { name: 'cartera_general' }
  | { name: 'calculator'; initialTab?: 'SIMULATOR' | 'INTEREST' }
  | { name: 'routing_order'; mode: 1 | 2 }
  | { name: 'client_detail'; clientId: number }
  | { name: 'client_form'; clientId?: number | null }
  | { name: 'payment'; clientId: number; loanId?: number | null }
  | { name: 'sale'; clientId: number }
  | { name: 'report'; clientId: number; loanId: number };

export interface RutaCobroDb {
  accounts: AccountEntity[];
  clients: ClientEntity[];
  clientPhotos: ClientPhotoEntity[];
  clientReferences: ClientReferenceEntity[];
  loans: LoanEntity[];
  payments: PaymentEntity[];
  clientNotes: ClientNoteEntity[];
  products: ProductEntity[];
  sales: SaleEntity[];
  expenses: ExpenseEntity[];
  raffles: RaffleEntity[];
  messageTemplates: MessageTemplateEntity[];
  holidays: HolidayEntity[];
  capitalBases: CapitalBaseEntity[];
  catalogMeta: CatalogMetaEntity[];
  inventoryPurchases: InventoryPurchaseEntity[];
}
