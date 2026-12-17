import { api, download, openPdf, uploadWithProgress } from '@/api/client';
import type {
  Account, AIStatus, AuditLog, CashBank, CategoryCount, Chat, Dashboard, GSTSummary, ImportView,
  JournalEntry, Ledger, List, MoneyInput, MoneyTxn, Movement, OpSummary, Party, PartyTotals, PLResponse, Product, ProductView,
  Purchase, PurchaseLineInput, ReportSummary, Sale, SaleInput, SaleQuote, ScanResult, StateCode, StatementLine, StockAdvice,
  StockSummary, UserRow, AIMessage, BillBusiness, ChatMode, KbDocument, AIUsage,
} from '@/types/erp';
import type { Business, BusinessSettings, User } from '@/types/models';

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export interface ProductInput {
  name: string; sku?: string; category?: string; unit?: string; purchasePrice: number; sellingPrice: number; gstRate: number;
  hsn?: string; openingStock?: number; minStock?: number; description?: string; imageFileIds?: string[];
}
export type ProductUpdate = Partial<Omit<ProductInput, 'openingStock'>> & { archived?: boolean; hiddenInBilling?: boolean };
export interface PartyInput { name: string; mobile?: string; address?: { line: string; city?: string; state?: string; pincode?: string }; gstin?: string; supplies?: string; notes?: string; opening?: number }

export const erp = {
  dashboard: () => api<Dashboard>('GET', '/dashboard'),

  products: (p: { q?: string; category?: string; status?: string; sort?: string; billing?: boolean; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    api<List<ProductView>>('GET', `/products${qs(p)}`, undefined, undefined, signal),
  product: (id: string) => api<Product>('GET', `/products/${id}`),
  createProduct: (in_: ProductInput) => api<Product>('POST', '/products', in_),
  updateProduct: (id: string, in_: ProductUpdate) => api<Product>('PATCH', `/products/${id}`, in_),
  categories: () => api<{ items: CategoryCount[] }>('GET', '/products/categories'),
  stockSummary: () => api<StockSummary>('GET', '/stock/summary'),
  movements: (p: { productId?: string; from?: string; to?: string; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    api<List<Movement>>('GET', `/stock/movements${qs(p)}`, undefined, undefined, signal),
  moveStock: (in_: { productId: string; type: 'in' | 'out' | 'adjust'; quantity: number; reason?: string }) =>
    api<{ product: Product; movement: Movement }>('POST', '/stock/movements', in_),
  advice: () => api<StockAdvice>('GET', '/stock/advice'),

  parties: (kind: 'customer' | 'supplier', p: { q?: string; owes?: boolean; sort?: string; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    api<List<Party>>('GET', `/${kind}s${qs(p)}`, undefined, undefined, signal),
  createParty: (kind: 'customer' | 'supplier', in_: PartyInput) => api<Party>('POST', `/${kind}s`, in_),
  updateParty: (kind: 'customer' | 'supplier', id: string, in_: Partial<PartyInput> & { archived?: boolean }) => api<Party>('PATCH', `/${kind}s/${id}`, in_),
  partyTotals: (kind: 'customer' | 'supplier') => api<PartyTotals>('GET', `/${kind}s/totals`),
  statement: (kind: 'customer' | 'supplier', id: string) => api<{ party: Party; lines: StatementLine[] }>('GET', `/${kind}s/${id}/statement`),

  quote: (in_: SaleInput, signal?: AbortSignal) => api<SaleQuote>('POST', '/sales/quote', in_, undefined, signal),
  createSale: (in_: SaleInput) => api<Sale>('POST', '/sales', in_),
  sales: (p: { q?: string; kind?: string; customerId?: string; paymentStatus?: string; status?: string; from?: string; to?: string; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    api<List<Sale>>('GET', `/sales${qs(p)}`, undefined, undefined, signal),
  sale: (id: string) => api<{ sale: Sale; business: BillBusiness }>('GET', `/sales/${id}`),
  cancelSale: (id: string, reason: string) => api<Sale>('POST', `/sales/${id}/cancel`, { reason }),
  billPdf: (id: string, number: string) => download(`/sales/${id}/pdf`, `${number}.pdf`),

  purchases: (p: { q?: string; supplierId?: string; status?: string; paymentStatus?: string; from?: string; to?: string; limit?: number } = {}) =>
    api<List<Purchase>>('GET', `/purchases${qs(p)}`),
  purchase: (id: string) => api<Purchase>('GET', `/purchases/${id}`),
  createPurchase: (in_: { supplierId?: string; newSupplier?: PartyInput; supplierBillNo?: string; items: PurchaseLineInput[]; amountPaid?: number; paymentMethod?: string; draft?: boolean; idempotencyKey?: string }) =>
    api<Purchase>('POST', '/purchases', in_),
  updateDraft: (id: string, in_: { supplierId?: string; supplierBillNo?: string; items: PurchaseLineInput[]; amountPaid?: number; paymentMethod?: string }) =>
    api<Purchase>('PATCH', `/purchases/${id}`, in_),
  confirmPurchase: (id: string) => api<Purchase>('POST', `/purchases/${id}/confirm`, {}),
  cancelPurchase: (id: string) => api<Purchase>('POST', `/purchases/${id}/cancel`, {}),

  recordMoney: (in_: MoneyInput, key: string) => api<JournalEntry>('POST', '/money', in_, { 'Idempotency-Key': key }),
  transfer: (in_: { direction?: 'deposit' | 'withdraw'; fromAccountId?: string; toAccountId?: string; amount: number; details?: string }) =>
    api<JournalEntry>('POST', '/money/transfer', in_),
  ledger: (p: { accountId?: string; from?: string; to?: string }, signal?: AbortSignal) => api<Ledger>('GET', `/ledger${qs(p)}`, undefined, undefined, signal),
  cashBank: () => api<CashBank>('GET', '/cash-bank'),
  moneyTxns: (account?: string, limit = 30) => api<{ items: MoneyTxn[] }>('GET', `/cash-bank/transactions${qs({ account, limit })}`),
  accounts: (role?: string) => api<{ items: Account[] }>('GET', `/accounts${qs({ role })}`),
  createAccount: (in_: { name: string; kind: 'bank' | 'cash' | 'expense' | 'income'; bankName?: string; accountNo4?: string; opening?: number }) =>
    api<Account>('POST', '/accounts', in_),
  updateAccount: (id: string, in_: { name?: string; bankName?: string; accountNo4?: string; isDefault?: boolean; archived?: boolean }) =>
    api<Account>('PATCH', `/accounts/${id}`, in_),

  report: (p: { period?: string; from?: string; to?: string }) => api<ReportSummary>('GET', `/reports/summary${qs(p)}`),
  profitLoss: (period: 'month' | 'last_month' | 'year') => api<PLResponse>('GET', `/reports/profit-loss${qs({ period })}`),
  gst: (month?: string) => api<GSTSummary>('GET', `/reports/gst${qs({ month })}`),
  downloadReport: (kind: string, format: 'pdf' | 'xlsx' | 'csv', p: { period?: string; from?: string; to?: string; month?: string } = {}) =>
    download(`/reports/download/${kind}${qs({ format, ...p })}`, `${kind}-report.${format}`),
  exportAll: () => download('/export/all', 'dukansathi-data.xlsx'),

  states: () => api<{ items: StateCode[] }>('GET', '/gst/states'),
  users: () => api<{ items: UserRow[] }>('GET', '/users'),
  addUser: (in_: { name: string; mobile: string; password: string }) => api<UserRow>('POST', '/users', in_),
  removeUser: (id: string) => api<void>('DELETE', `/users/${id}`),
  activity: (via?: 'ai' | 'app', limit = 20) => api<{ items: AuditLog[] }>('GET', `/activity${qs({ via, limit })}`),

  business: () => api<Business>('GET', '/business'),
  updateBusiness: (in_: Partial<{ name: string; type: string; mobile: string; address: Business['address']; gstRegistered: boolean; gstin: string; stateCode: string; fyStartMonth: number; logoFileId: string }>) =>
    api<Business>('PATCH', '/business', in_),
  updateSettings: (in_: Partial<BusinessSettings> & { gstBillPrefix?: string; defaultPrinter?: string; allowNegativeStock?: boolean }) =>
    api<Business>('PATCH', '/business/settings', in_),
  updateMe: (in_: { name?: string; language?: string }) => api<User>('PATCH', '/auth/me', in_),
  logout: () => api<void>('POST', '/auth/logout', {}),
};

export const aiApi = {
  status: () => api<AIStatus>('GET', '/ai/status'),
  /** The person's one conversation (created on first use; the server decides whether it has started). */
  chat: () => api<{ conversation: Chat; operations: Record<string, OpSummary> }>('GET', '/ai/chat'),
  chatEarlier: (before?: number) => api<{ messages: AIMessage[]; nextBefore: number | null; operations: Record<string, OpSummary> }>('GET', `/ai/chat/earlier${qs({ before })}`),
  /** clientId: one per message, reused when the same message is sent again after a failure (answered once) */
  send: (text: string, mode: ChatMode, clientId: string) =>
    api<{ conversationId: string; messages: AIMessage[]; operations: Record<string, OpSummary>; duplicate?: boolean }>('POST', '/ai/messages', { text, mode, clientId }),
  regenerate: () => api<{ conversationId: string; messages: AIMessage[]; operations: Record<string, OpSummary> }>('POST', '/ai/chat/regenerate', {}),
  documents: () => api<{ items: KbDocument[] }>('GET', '/ai/documents'),
  usage: (days = 30) => api<AIUsage>('GET', `/ai/usage${qs({ days })}`),
  uploadDocument: (file: File, onProgress?: (pct: number) => void) => uploadWithProgress<KbDocument>('/ai/documents', 'file', file, onProgress),
  reprocessDocument: (id: string) => api<KbDocument>('POST', `/ai/documents/${id}/reprocess`, {}),
  deleteDocument: (id: string) => api<void>('DELETE', `/ai/documents/${id}`),
  /** Opens the PDF in a new tab at the cited page (fetched with the session token). */
  openDocument: (id: string, page?: number) => openPdf(`/ai/documents/${id}/file`, page),
  transcribe: (audio: Blob, language?: string, signal?: AbortSignal) => {
    const f = new FormData();
    f.append('audio', audio, `speech.${audio.type.includes('wav') ? 'wav' : audio.type.includes('ogg') ? 'ogg' : audio.type.includes('mp4') ? 'm4a' : 'webm'}`);
    if (language) f.append('language', language);
    return api<{ text: string; language?: string }>('POST', '/ai/audio/transcribe', f, undefined, signal);
  },
  operations: (status?: string, limit = 20) => api<{ items: OpSummary[] }>('GET', `/ai/operations${qs({ status, limit })}`),
  confirm: (id: string) => api<OpSummary>('POST', `/ai/operations/${id}/confirm`, {}),
  cancel: (id: string) => api<OpSummary>('POST', `/ai/operations/${id}/cancel`, {}),
  startImport: (file: File, kind: 'products' | 'customers' | 'suppliers' = 'products') => {
    const f = new FormData();
    f.append('file', file);
    f.append('kind', kind);
    return api<ImportView>('POST', '/ai/imports', f);
  },
  import: (id: string, tab = 'all', offset = 0, limit = 200) => api<ImportView>('GET', `/ai/imports/${id}${qs({ tab, offset, limit })}`),
  updateImport: (id: string, change: { mapping?: { index: number; field: string }[]; fixes?: { row: number; sellingPrice?: number; purchasePrice?: number; stock?: number; name?: string; mobile?: string }[] }) =>
    api<ImportView>('PATCH', `/ai/imports/${id}`, change),
  undoImport: (id: string) => api<ImportView>('POST', `/ai/imports/${id}/undo`, {}),
  skippedRows: (id: string) => download(`/ai/imports/${id}/skipped`, 'skipped-rows.csv'),
  scanBill: (file: File) => {
    const f = new FormData();
    f.append('file', file);
    return api<ScanResult>('POST', '/ai/scan-bill', f);
  },
};
