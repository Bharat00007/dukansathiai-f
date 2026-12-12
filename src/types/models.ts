/** Shapes returned by the Go API (money is in paise: ₹1 = 100). */
export type Role = 'owner' | 'helper';
export type BusinessType = 'kirana_grocery' | 'general_store' | 'wholesale' | 'medical_other';

export interface Address {
  line: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface User {
  id: string;
  businessId: string;
  name: string;
  mobile: string;
  role: Role;
  language: string;
}

export interface BusinessSettings {
  billPrefix: string;
  billFooter: string;
  aiReplyLanguage: 'en' | 'hi' | 'mr';
  aiVoice: boolean;
  aiReadFiles: boolean;
  aiDailyInsights: boolean;
  whatsappSummary: boolean;
  gstBillPrefix: string;
  defaultPrinter: 'thermal_3in' | 'thermal_2in' | 'a4';
  allowNegativeStock: boolean;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  type: BusinessType;
  mobile: string;
  address: Address;
  gstRegistered: boolean;
  gstin?: string;
  fyStartMonth: number;
  stateCode?: string;
  logoFileId?: string;
  settings: BusinessSettings;
}

export interface Session {
  token: string;
  expiresAt: string;
  user: User;
  business: Business;
}

export type AIOperationStatus = 'awaiting_confirmation' | 'processing' | 'completed' | 'cancelled' | 'failed';
