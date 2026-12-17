// Field checks shared by the website's forms. They mirror the API's own rules (backend/src/utils/validate.ts
// and the Zod schemas), so a form only sends what the server will accept; the server still checks everything.
import { isIndianMobile } from './mobile';

export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

const has = (v: string) => v.trim().length > 0;

export const check = {
  /** Required text that is not only spaces, with a minimum length in characters. */
  text: (v: string, label: string, min = 2, max = 120) =>
    !has(v) ? `Enter ${label}.` : [...v.trim()].length < min ? `${cap(label)} is too short (at least ${min} characters).` : [...v.trim()].length > max ? `${cap(label)} is too long (at most ${max} characters).` : '',
  /** Indian mobile number; empty is allowed when not required. */
  mobile: (v: string, required = true) =>
    !has(v) ? (required ? 'Enter the 10-digit mobile number.' : '') : isIndianMobile(v) ? '' : 'Enter a valid 10-digit mobile number (it starts with 6, 7, 8 or 9).',
  pincode: (v: string) => (!has(v) ? '' : /^[1-9]\d{5}$/.test(v.trim()) ? '' : 'A PIN code is 6 digits and does not start with 0.'),
  gstin: (v: string) => (!has(v) ? '' : /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.trim().toUpperCase()) ? '' : 'A GSTIN has 15 characters, like 27ABCDE1234F1Z5.'),
  /** A rupee amount: a number, not negative, at most 2 decimals; min 0.01 unless zero is allowed. */
  amount: (v: string, opts: { required?: boolean; allowZero?: boolean; label?: string } = {}) => {
    const { required = true, allowZero = false, label = 'the amount' } = opts;
    if (!has(v)) return required ? `Enter ${label}.` : '';
    const n = Number(v);
    if (!Number.isFinite(n)) return `Enter ${label} as a number.`;
    if (n < 0) return `${cap(label)} cannot be negative.`;
    if (!allowZero && n === 0) return `${cap(label)} must be more than ₹0.`;
    if (!/^\d+(\.\d{1,2})?$/.test(v.trim())) return 'Use at most 2 digits after the point (paise).';
    if (n > 1e11) return `${cap(label)} is too large.`;
    return '';
  },
  /** A quantity: a number, not negative (zero only when allowed). */
  quantity: (v: string, allowZero = false) => {
    if (!has(v)) return 'Enter how many.';
    const n = Number(v);
    if (!Number.isFinite(n)) return 'Enter a number.';
    if (n < 0) return 'This cannot be negative.';
    if (!allowZero && n === 0) return 'This must be more than 0.';
    if (n > 1e9) return 'This number is too large.';
    return '';
  },
};

function cap(s: string) { const t = s.replace(/^(the|your|a|an) /i, ''); return t.charAt(0).toUpperCase() + t.slice(1); }

export const hasErrors = (e: FieldErrors) => Object.values(e).some(Boolean);

/** Moves focus to the first field marked invalid (after React has drawn the messages) and scrolls it into view. */
export function focusFirstInvalid(root?: HTMLElement | null) {
  window.requestAnimationFrame(() => {
    const el = (root ?? document).querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
