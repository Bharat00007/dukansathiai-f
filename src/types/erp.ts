/** Shapes returned by the Go API for the ERP modules. Money is integer paise (₹1 = 100). */
export type Paise = number;

export interface List<T> { items: T[]; total: number; limit: number; offset: number }

export interface Product {
  id: string; name: string; sku?: string; category?: string; unit: string;
  purchasePrice: Paise; sellingPrice: Paise; gstRate: number; hsn?: string;
  stockQty: number; minStock: number; description?: string; imageFileIds?: string[];
  archived: boolean; hiddenInBilling: boolean; createdAt: string; updatedAt: string;
}
export type StockStatus = 'ok' | 'low' | 'out';
export interface ProductView extends Product { status: StockStatus; stockValue: Paise }
export interface CategoryCount { name: string; count: number }
export interface StockSummary { products: number; ok: number; low: number; out: number; stockValue: Paise; units: number }

export interface Movement {
  id: string; productId: string; productName: string; type: 'in' | 'out' | 'adjust';
  quantity: number; balanceQty: number; reason?: string; sourceType: string; sourceRef?: string; createdAt: string;
}

export interface Address { line: string; city?: string; state?: string; pincode?: string }
export interface Party {
  id: string; kind: 'customer' | 'supplier'; name: string; mobile?: string; address: Address; gstin?: string;
  supplies?: string; notes?: string; outstanding: Paise; oldestDueAt?: string; archived: boolean; createdAt: string; updatedAt: string;
}
export interface PartyTotals { amount: Paise; count: number }
export interface StatementLine { date: string; details: string; ref?: string; debit: Paise; credit: Paise; balance: Paise; sourceType: string; sourceId?: string }

export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other' | 'credit';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface LineItem {
  productId: string; name: string; hsn?: string; unit?: string; category?: string; quantity: number; rate: Paise; gstRate: number;
  gross: Paise; discount: Paise; taxable: Paise; cgst: Paise; sgst: Paise; igst: Paise; tax: Paise; amount: Paise;
  newSellingPrice?: Paise;
}
export interface TaxSplit { cgst: Paise; sgst: Paise; igst: Paise }
export interface PartySnapshot { name: string; mobile?: string; address?: string; gstin?: string }

export interface Sale {
  id: string; kind: 'counter' | 'gst'; billNumber: string; customerId?: string; customer?: PartySnapshot; placeOfSupply?: string;
  intraState: boolean; items: LineItem[]; subtotal: Paise; discount: Paise; taxable: Paise; tax: TaxSplit; roundOff: Paise; total: Paise;
  paymentMethod: PaymentMethod; amountPaid: Paise; paymentStatus: PaymentStatus; status: 'active' | 'cancelled'; cancelReason?: string;
  notes?: string; soldAt: string; createdAt: string;
}
export interface SaleQuote {
  lines: unknown[]; subtotal: Paise; discount: Paise; taxable: Paise; cgst: Paise; sgst: Paise; igst: Paise; tax: Paise;
  roundOff: Paise; total: Paise; items: LineItem[]; intraState: boolean; warnings: string[];
}
export interface SaleInput {
  kind?: 'counter' | 'gst'; customerId?: string; newCustomer?: { name: string; mobile?: string; gstin?: string; address?: string };
  items: { productId: string; quantity: number; rate?: number }[]; discount: number; paymentMethod: PaymentMethod;
  amountPaid?: number; accountId?: string; placeOfSupply?: string; notes?: string; idempotencyKey?: string;
}
export interface BillBusiness { name: string; address: Address; mobile: string; gstin?: string; gstRegistered: boolean; billFooter: string }

export interface Purchase {
  id: string; number: string; supplierId: string; supplier: PartySnapshot; supplierBillNo?: string; intraState: boolean;
  items: LineItem[]; subtotal: Paise; discount: Paise; taxable: Paise; tax: TaxSplit; roundOff: Paise; total: Paise;
  amountPaid: Paise; paymentMethod?: PaymentMethod; paymentStatus: PaymentStatus; status: 'draft' | 'active' | 'cancelled';
  purchasedAt: string; sourceFileId?: string; createdAt: string;
}
export interface PurchaseLineInput { productId?: string; newProduct?: { name: string; unit?: string; sellingPrice?: number }; quantity: number; rate: number; gstRate: number; hsn?: string }

export interface Account {
  id: string; code: string; name: string; type: 'asset' | 'liability' | 'equity' | 'income' | 'expense'; role: string;
  system: boolean; bankName?: string; accountNo4?: string; isDefault: boolean; balance: Paise; naturalBalance: Paise;
}
export interface JournalEntry { id: string; date: string; narration: string; sourceType: string; method?: string; reference?: string }

export interface LedgerRow { id: string; date: string; details: string; via: string; in: Paise; out: Paise; balance: Paise; sourceType: string; sourceId?: string }
export interface Ledger { from: string; to: string; opening: Paise; in: Paise; out: Paise; closing: Paise; rows: LedgerRow[] }
export interface CashBank { accounts: Account[]; cash: Paise; bank: Paise; total: Paise; receivedToday: Paise; paidToday: Paise; depositedMonth: Paise; updatedAt: string }
export interface MoneyTxn { id: string; account: 'cash' | 'bank'; accountName: string; details: string; date: string; method: string; amount: Paise }
export interface MoneyInput {
  kind: 'receipt' | 'income' | 'supplier_payment' | 'expense'; amount: number; method: Exclude<PaymentMethod, 'credit'>;
  accountId?: string; partyId?: string; headId?: string; docId?: string; details?: string; reference?: string; date?: string;
}

export interface Point { key: string; label: string; value: Paise }
export interface SalesChart { label: string; total: Paise; points: Point[] }
export interface KPI { key: string; label: string; value: Paise; note: string; trend?: number }
export interface Insight { kind: 'low' | 'restock' | 'trend' | 'pay' | 'odd' | 'perf'; title: string; detail: string; to: string }
export interface Dashboard { date: string; kpis: KPI[]; charts: Record<'day' | 'week' | 'month', SalesChart>; insights: Insight[]; empty: boolean; pendingConfirmations: number }

export interface PLLine { name: string; amount: Paise }
export interface ProfitLoss { from: string; to: string; sales: Paise; purchases: Paise; gross: Paise; expenses: PLLine[]; expenseTotal: Paise; otherIncome: Paise; net: Paise }
export interface PLResponse { current: ProfitLoss; previous: ProfitLoss; months: Point[] }

export interface GSTMonth { key: string; label: string; collected: Paise; paid: Paise; net: Paise }
export interface GSTRateRow { rate: number; taxable: Paise; cgst: Paise; sgst: Paise; igst: Paise; purchase: boolean }
export interface GSTSummary {
  gstin: string; state: string; registered: boolean; month: string; from: string; to: string; taxableSales: Paise;
  outputTax: Paise; outputSplit: TaxSplit; inputTax: Paise; inputSplit: TaxSplit; netPayable: Paise;
  b2bInvoices: number; b2cBills: number; dueDate: string; daysLeft: number; rates: GSTRateRow[]; months: GSTMonth[];
}

export interface Share { name: string; amount: Paise; percent: number }
export interface ReportSummary {
  period: string; from: string; to: string; sales: Paise; prevSales: Paise; changePct: number | null; purchases: Paise; profit: Paise;
  bills: number; avgBill: Paise; categories: Share[]; paymentModes: Share[]; topProducts: Share[];
}

export interface Reorder { productId: string; name: string; unit: string; stock: number; perDay: number; daysLeft: number | null; suggest: number; why: string; status: StockStatus }
export interface Mover { productId: string; name: string; changePct: number; stock: number; note?: string }
export interface StockAdvice {
  basedOnDays: number; hasHistory: boolean; reorder: Reorder[]; fast: Mover[]; slow: Mover[]; thisWeek: Point[]; expected: Point[];
  nextWeek: Paise; monthForecast: Paise; bestSeller: string;
}

export interface AuditLog { id: string; via: 'app' | 'ai'; action: string; entityType: string; entityId?: string; summary: string; createdAt: string }
export interface UserRow { id: string; name: string; mobile: string; role: 'owner' | 'helper'; language: string; createdAt: string }
export interface StateCode { code: string; name: string }

// ---- AI Sathi ----
export type OpStatus = 'awaiting_confirmation' | 'processing' | 'completed' | 'cancelled' | 'failed';
export interface OpSummary {
  id: string; kind: string; summary: string; status: OpStatus; failureReason?: string; conversationId: string;
  createdAt: string; completedAt?: string; result?: Record<string, unknown>;
}
export type ChatMode = 'general' | 'pdf' | 'hybrid';
export interface Citation { n: number; documentId: string; name: string; page: number; snippet: string }
export interface AIMessage {
  id: string; role: 'user' | 'assistant'; operationId?: string; text: string; cardType?: string;
  cardData?: Record<string, unknown>; createdAt: string; citations?: Citation[]; mode?: ChatMode;
}
/** The person's one AI Sathi conversation, as saved in MongoDB. */
export interface Chat {
  id: string; mode: ChatMode; updatedAt: string;
  /** false until the first message: only then is the welcome screen shown */
  started: boolean; startedAt?: string;
  /** older messages were moved to the archive ("Show earlier messages") */
  earlier: boolean;
  messages: AIMessage[];
}
export interface AIStatus {
  connected: boolean; provider?: string; model?: string; readsDocuments: boolean;
  knowledge?: { embeddings: boolean; rerank: boolean; ocr: boolean; storage: string; maxUploadMb: number; maxPages: number } | null;
  speech?: { connected: boolean; provider?: string; model?: string };
}
export interface AIUsageRow { kind: string; model: string; requests: number; errors: number; rateLimited: number; inputTokens: number; outputTokens: number; cachedTokens: number; avgLatencyMs: number; p95LatencyMs: number | null }
export interface AIUsage {
  days: number; since: string; total: { requests: number; inputTokens: number; outputTokens: number; errors: number; rateLimited: number };
  items: AIUsageRow[]; cost: null; costNote: string; cache: { hits: number; misses: number };
}
export type KbStatus = 'queued' | 'processing' | 'ready' | 'failed';
export interface KbDocument {
  id: string; name: string; sizeBytes: number; status: KbStatus; stage?: string; error?: string; pages?: number; chunks?: number;
  ocrPages?: number; unreadablePages?: number[]; searchMode?: 'vector' | 'keyword'; createdAt: string; updatedAt: string; processedAt?: string;
}

export type RowKind = 'new' | 'upd' | 'fix' | 'dup';
export interface ImportRecord {
  row: number; name: string; sku: string; category: string; unit: string; purchasePrice: Paise | null; sellingPrice: Paise | null;
  stock: number; minStock: number; gstRate: number; mobile: string; address: string; city: string; gstin: string; opening: Paise;
  kind: RowKind; issues: string[] | null; fixField?: string; matchId?: string; matchNote?: string; dupOf?: number;
}
export interface ColumnMatch { index: number; column: string; field: string; example: string; sure: boolean }
export interface ImportField { key: string; label: string; required: boolean }
export interface ImportTotals { found: number; new: number; update: number; duplicates: number; fix: number; unitsAdded: number }
export interface ImportView {
  operationId: string; conversationId: string; status: OpStatus; failureReason?: string; kind: 'products' | 'customers' | 'suppliers';
  fileName: string; sizeBytes: number; headers: string[]; preview: string[][]; dataRows: number; mapping: ColumnMatch[];
  fields: ImportField[]; existing: number; totals: ImportTotals; records: ImportRecord[]; recordsTotal: number;
  result?: { created?: number; updated?: number; skipped?: number; unitsAdded?: number; failed?: string[] }; undone: boolean;
  createdAt: string; completedAt?: string;
}
export interface ScanResult { conversationId: string; operationId: string; purchase: Purchase; unclear: { index: number; note: string }[]; /** things about the whole bill to check */ warnings?: string[]; printedTotal: Paise }
