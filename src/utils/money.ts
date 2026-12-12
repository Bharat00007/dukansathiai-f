/** Money helpers. The API sends integer paise (₹1 = 100); the screens show rupees. */
export const toRupees = (p: number) => p / 100;
export const toPaise = (r: number) => Math.round(r * 100);

/** ₹ in Indian grouping. Whole rupees unless there are paise (or `always` decimals). */
export function money(p: number | null | undefined, always = false): string {
  const v = (p ?? 0) / 100;
  const neg = v < 0;
  const a = Math.abs(v);
  const frac = always || Math.round(a * 100) % 100 !== 0 ? 2 : 0;
  const s = a.toLocaleString('en-IN', { minimumFractionDigits: frac, maximumFractionDigits: frac });
  return (neg ? '− ₹' : '₹') + s;
}

/** Short chart labels: ₹26.2k, ₹5.5L. */
export function shortMoney(p: number): string {
  const v = p / 100;
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 100000) return `${sign}₹${(a / 100000).toFixed(1)}L`;
  if (a >= 1000) return `${sign}₹${(a / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(a)}`;
}

/** Quantities without trailing zeros: 2, 2.5, 0.25. */
export const qty = (q: number) => String(Math.round(q * 1000) / 1000);

const IST: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Kolkata' };
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit' }).toUpperCase();
export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;
export const fmtLongDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { ...IST, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** "Today · 7:40 PM", "Yesterday", "5 Dec". */
export function when(iso: string): string {
  const d = new Date(iso);
  const key = (x: Date) => x.toLocaleDateString('en-CA', IST);
  const now = new Date();
  const y = new Date(now.getTime() - 86400000);
  if (key(d) === key(now)) return `Today · ${fmtTime(iso)}`;
  if (key(d) === key(y)) return 'Yesterday';
  return fmtDay(iso);
}

/** YYYY-MM-DD in India time, for API date filters. */
export const isoDay = (d: Date) => d.toLocaleDateString('en-CA', IST);

export const PAY_LABEL: Record<string, string> = { cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank Transfer', other: 'Other', credit: 'Udhaar' };
