import type { IconName } from '@/components/ui/Icon';
import { ROUTES } from './routes';

export interface NavChild {
  label: string;
  to: string;
}

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  to: string;
  /** Path prefixes that make this item active. */
  match: string[];
  children?: NavChild[];
  dividerBefore?: boolean;
}

/** Sidebar of the approved v2 design (AI Sathi is the separate highlighted card above this list). */
export const SIDEBAR_ITEMS: NavItem[] = [
  { key: 'home', label: 'Dashboard', icon: 'home', to: ROUTES.dashboard, match: [ROUTES.dashboard] },
  { key: 'billing', label: 'Sales & Billing', icon: 'billing', to: ROUTES.sales, match: ['/sales'] },
  { key: 'inventory', label: 'Stock / Inventory', icon: 'stock', to: ROUTES.inventory, match: [ROUTES.inventory] },
  {
    key: 'acc', label: 'Accounting', icon: 'accounting', to: ROUTES.ledger, match: ['/accounting'],
    children: [
      { label: 'Ledger (Khata)', to: ROUTES.ledger },
      { label: 'Profit & Loss', to: ROUTES.profitLoss },
    ],
  },
  {
    key: 'gst', label: 'GST & Taxation', icon: 'gst', to: ROUTES.gst, match: ['/gst'],
    children: [
      { label: 'GST Summary', to: ROUTES.gst },
      { label: 'New GST Bill', to: ROUTES.gstBill },
    ],
  },
  { key: 'cash', label: 'Bank & Cash', icon: 'bank', to: ROUTES.bankCash, match: [ROUTES.bankCash] },
  { key: 'reports', label: 'Reports', icon: 'reports', to: ROUTES.reports, match: [ROUTES.reports] },
  { key: 'profile', label: 'Business Profile', icon: 'store', to: ROUTES.businessProfile, match: [ROUTES.businessProfile], dividerBefore: true },
  { key: 'settings', label: 'Settings', icon: 'settings', to: ROUTES.settings, match: [] },
];

/** Title shown in the top bar for each route. */
export const PAGE_TITLES: Record<string, string> = {
  [ROUTES.dashboard]: 'Namaste, {firstName} ji',
  [ROUTES.sales]: 'New Sale',
  [ROUTES.invoice]: 'Bill ready',
  [ROUTES.inventory]: 'Stock',
  [ROUTES.ledger]: 'Ledger (Khata)',
  [ROUTES.profitLoss]: 'Profit & Loss',
  [ROUTES.gst]: 'GST & Accounts',
  [ROUTES.gstBill]: 'New GST Bill',
  [ROUTES.bankCash]: 'Cash & Bank',
  [ROUTES.reports]: 'Reports',
  [ROUTES.businessProfile]: 'Business Profile',
};
export const AI_SATHI_TITLE = 'AI Sathi';
