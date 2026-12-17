/** Every route of the approved v2 design. Retired v1 screens (Products, Customers, Suppliers, Purchases) have no route. */
export const ROUTES = {
  login: '/login',
  dashboard: '/dashboard',
  aiSathi: '/ai-sathi',
  aiImport: '/ai-sathi/import',
  aiImportJob: '/ai-sathi/import/:id',
  /** AI Sathi has one conversation, at aiSathi. These older addresses only redirect there. */
  aiConversation: '/ai-sathi/c/:id',
  aiProducts: '/ai-sathi/products',
  aiCustomers: '/ai-sathi/customers',
  aiPurchases: '/ai-sathi/purchases',
  aiAsk: '/ai-sathi/ask',
  aiScan: '/ai-sathi/scan-bill',
  aiAdvice: '/ai-sathi/stock-advice',
  aiDocuments: '/ai-sathi/documents',
  aiDocsChat: '/ai-sathi/ask-documents',
  sales: '/sales',
  invoice: '/sales/invoice',
  inventory: '/inventory',
  ledger: '/accounting/ledger',
  profitLoss: '/accounting/profit-loss',
  gst: '/gst',
  gstBill: '/gst/new-bill',
  bankCash: '/bank-cash',
  reports: '/reports',
  businessProfile: '/business-profile',
  settings: '/business-profile#settings',
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];
