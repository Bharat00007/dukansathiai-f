/**
 * Indian mobile numbers as the API stores them: 10 digits, always a string (never a number, so nothing is lost).
 * Same rules as backend/src/utils/validate.ts normalizeMobile — keep the two in step.
 * "+91 98230-11245", "919823011245", "0091 98230 11245", "098230 11245", Devanagari digits and numbers pasted
 * from Contacts/WhatsApp (with invisible direction marks) all become "9823011245".
 */
export function normalizeMobile(v: string): string {
  let s = v
    .normalize('NFKC')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\p{Cf}\s\-.()/]/gu, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (s.startsWith('0091') && s.length === 14) s = s.slice(4);
  else if (s.startsWith('91') && s.length === 12) s = s.slice(2);
  if (s.startsWith('0') && s.length === 11) s = s.slice(1);
  return s;
}

export const isIndianMobile = (v: string) => /^[6-9]\d{9}$/.test(normalizeMobile(v));
