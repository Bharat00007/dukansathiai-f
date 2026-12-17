// The website's copy of the password policy (the server's copy in backend/src/lib/password.ts decides).
// zxcvbn and its dictionaries (~800 KB) load only when a password is being typed.
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
export type StrengthLabel = 'Weak' | 'Fair' | 'Strong' | 'Very strong';
export interface PasswordCheck { ok: boolean; score: number; label: StrengthLabel; problem?: string }

type Zx = typeof import('@zxcvbn-ts/core');
let zx: Promise<Zx['zxcvbn']> | null = null;
export const loadChecker = () => (zx ??= (async () => {
  const [core, common, en] = await Promise.all([import('@zxcvbn-ts/core'), import('@zxcvbn-ts/language-common'), import('@zxcvbn-ts/language-en')]);
  core.zxcvbnOptions.setOptions({ dictionary: { ...common.dictionary, ...en.dictionary }, graphs: common.adjacencyGraphs, translations: en.translations });
  return core.zxcvbn;
})());

const LABELS: StrengthLabel[] = ['Weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

export function personalWords(...values: (string | undefined)[]): string[] {
  const out = new Set<string>(['dukansathi', 'dukaansathi', 'dukan', 'sathi']);
  for (const v of values) {
    if (!v) continue;
    const digits = v.replace(/\D/g, '');
    if (digits.length >= 6) { out.add(digits); out.add(digits.slice(-10)); }
    for (const w of v.toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3) out.add(w);
  }
  return [...out];
}

export async function checkPassword(raw: string, personal: string[] = []): Promise<PasswordCheck> {
  const p = raw.normalize('NFC');
  const len = [...p].length;
  const r = (await loadChecker())(p.slice(0, 256), personal);
  const score = r.score;
  const base = { score, label: LABELS[score]! };
  if (!p) return { ...base, ok: false, score: 0, label: 'Weak' };
  if (!p.trim()) return { ...base, ok: false, score: 0, label: 'Weak', problem: 'The password cannot be only spaces.' };
  // no spaces, tabs or line breaks anywhere — and nothing is trimmed: the password is used exactly as typed
  if (/\s/u.test(p)) return { ...base, ok: false, score: Math.min(score, 1), label: 'Weak', problem: 'Spaces are not allowed in the password.' };
  if (len < PASSWORD_MIN) return { ...base, ok: false, problem: `Use at least ${PASSWORD_MIN} characters. Combine uppercase and lowercase letters, numbers and special characters. Spaces are not allowed.` };
  if (len > PASSWORD_MAX) return { ...base, ok: false, problem: `Use at most ${PASSWORD_MAX} characters.` };
  const common = r.sequence.length === 1 && r.sequence[0]!.pattern === 'dictionary';
  const ownChars = r.sequence.filter((m) => m.pattern === 'dictionary' && (m as { dictionaryName?: string }).dictionaryName === 'userInputs').reduce((n, m) => n + m.token.length, 0);
  if (common || score < 2 || ownChars * 2 >= p.length) {
    return {
      ...base, ok: false, score: Math.min(score, 1), label: 'Weak',
      problem: ownChars > 0 ? "Don't use your mobile number, name or shop name in the password."
        : 'This password is too common or easy to guess. Add more words or mix in something only you know.',
    };
  }
  return { ...base, ok: true };
}
