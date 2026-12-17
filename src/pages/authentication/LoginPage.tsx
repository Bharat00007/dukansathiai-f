import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { PasswordField } from '@/components/ui/PasswordField';
import { checkPassword, personalWords } from '@/utils/passwordPolicy';
import { FieldError } from '@/components/ui/FieldError';
import { check, focusFirstInvalid, hasErrors, type FieldErrors } from '@/utils/validation';

type RegField = 'ownerName' | 'mobile' | 'businessName' | 'businessType' | 'businessAddress' | 'password' | 'confirm';
type LoginField = 'mobile' | 'password' | 'resetMobile' | 'newPassword' | 'newConfirm';
import { LOGO_SRC } from '@/constants/brand';
import { ROUTES } from '@/constants/routes';
import { authService, isOtpRequired, type OtpChallenge, type OtpPurpose, type OtpRequired, type RegisterInput } from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';
import type { BusinessType } from '@/types/models';
import { ApiError } from '@/types/api';
import { cx } from '@/utils/format';
import s from './LoginPage.module.css';

type View = 'login' | 'forgot' | 'reg' | 'otp' | 'newpw';

const SHOP_TYPES: { value: BusinessType; label: string }[] = [
  { value: 'kirana_grocery', label: 'Kirana / Grocery' },
  { value: 'general_store', label: 'General Store' },
  { value: 'wholesale', label: 'Wholesale' },
  { value: 'medical_other', label: 'Medical / Other' },
];
const STEP_TITLES = ['', 'About you', 'About your shop', 'Keep it safe'] as const;
const OTP_LENGTH = 6;
const emptyOtp = () => Array<string>(OTP_LENGTH).fill('');
const secondsUntil = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000));

const errorText = (e: unknown) => (e instanceof ApiError ? Object.values(e.details)[0] ?? e.message : 'Could not reach the server. Please try again.');

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((st) => st.setSession);
  const [view, setView] = useState<View>('login');
  const [step, setStep] = useState(1);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('register');
  const [otpMobile, setOtpMobile] = useState('');
  const [verified, setVerified] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [login, setLogin] = useState({ mobile: '', password: '' });
  const [reg, setReg] = useState<RegisterInput & { confirm: string }>({
    ownerName: '', mobile: '', businessName: '', businessType: 'kirana_grocery', businessAddress: '', password: '', confirm: '',
  });
  const [otp, setOtp] = useState<string[]>(emptyOtp);
  const [resetToken, setResetToken] = useState('');
  const [newPw, setNewPw] = useState({ password: '', confirm: '' });
  const [formError, setFormError] = useState('');
  // per-field messages (shown under each field, the field turns red, focus moves to the first one)
  const [regErr, setRegErr] = useState<FieldErrors<RegField>>({});
  const [logErr, setLogErr] = useState<FieldErrors<LoginField>>({});
  const creating = useRef(false); // one account request at a time, however many taps
  const checking = useRef(false); // a Next/Create tap is still being validated (the password check is async)

  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const autoFilled = useRef<string | null>(null); // otpSessionId already auto-filled
  const autoTimers = useRef<number[]>([]); // pending development auto-fill steps
  const submitted = useRef<string | null>(null); // otpSessionId whose code is being or was verified
  const stopAutoFill = () => { autoTimers.current.forEach(window.clearTimeout); autoTimers.current = []; };

  const startOtp = (r: OtpRequired) => {
    setChallenge(r.otp); setOtpPurpose(r.purpose); setOtpMobile(r.mobile);
    setOtp(emptyOtp()); setVerified(false); go('otp');
  };

  const loginMutation = useMutation({
    mutationFn: () => authService.login(login.mobile, login.password),
    onSuccess: (res) => {
      if (isOtpRequired(res)) return startOtp(res);
      setSession(res); navigate(ROUTES.dashboard);
    },
    onError: (e) => setFormError(errorText(e)),
  });
  const newPwMutation = useMutation({
    mutationFn: () => authService.resetPassword(resetToken, newPw.password),
    onSuccess: (res) => { setResetToken(''); setSession(res); navigate(ROUTES.dashboard); },
    onError: (e) => setFormError(errorText(e)),
  });
  const resetMutation = useMutation({
    mutationFn: () => authService.requestResetOtp(login.mobile),
    onSuccess: startOtp,
    onError: (e) => setFormError(errorText(e)),
  });
  const resendMutation = useMutation({
    mutationFn: (id: string) => authService.resendOtp(id),
    onSuccess: ({ otp: ch }) => { setChallenge(ch); setOtp(emptyOtp()); setFormError(''); otpRefs.current[0]?.focus(); },
    onError: (e) => setFormError(errorText(e)),
  });
  const verifyMutation = useMutation({
    mutationFn: ({ id, code }: { id: string; code: string }) => authService.verifyOtp(id, code),
    onSuccess: (res) => {
      setVerified(true);
      window.setTimeout(() => {
        if ('token' in res) { setSession(res); navigate(ROUTES.dashboard); return; }
        // reset: the one-time token stays in memory only and is used once for the new password
        setResetToken(res.resetToken); setNewPw({ password: '', confirm: '' }); go('newpw');
      }, 700);
    },
    onError: (e) => { submitted.current = null; setFormError(errorText(e)); setOtp(emptyOtp()); otpRefs.current[0]?.focus(); },
  });
  const registerMutation = useMutation({
    onSettled: () => { creating.current = false; },
    mutationFn: () =>
      authService.register({
        ownerName: reg.ownerName, mobile: reg.mobile, businessName: reg.businessName,
        businessType: reg.businessType, businessAddress: reg.businessAddress, password: reg.password,
      }),
    onSuccess: startOtp,
    onError: (e) => setFormError(errorText(e)),
  });

  const go = (v: View, st = 1) => { setFormError(''); setRegErr({}); setLogErr({}); setView(v); setStep(st); };
  // the policy is checked when the button is pressed (the meter may still be catching up with fast typing)
  const saveNewPassword = async (e: FormEvent) => {
    e.preventDefault(); setFormError('');
    if (newPwMutation.isPending) return;
    const c = await checkPassword(newPw.password, personalWords(otpMobile));
    const errs: FieldErrors<LoginField> = {
      newPassword: !newPw.password ? 'Enter a new password.' : c.ok ? '' : c.problem ?? 'Please choose a stronger password.',
      newConfirm: !newPw.confirm ? 'Type the new password again.' : newPw.confirm !== newPw.password ? 'The two passwords don’t match.' : '',
    };
    setLogErr(errs);
    if (hasErrors(errs)) return focusFirstInvalid();
    newPwMutation.mutate();
  };
  const onLogin = (e: FormEvent) => {
    e.preventDefault(); setFormError('');
    if (loginMutation.isPending) return;
    const errs: FieldErrors<LoginField> = { mobile: check.mobile(login.mobile), password: login.password ? '' : 'Enter your password.' };
    setLogErr(errs);
    if (hasErrors(errs)) return focusFirstInvalid();
    loginMutation.mutate();
  };
  const sendResetCode = () => {
    setFormError('');
    if (resetMutation.isPending) return;
    const errs: FieldErrors<LoginField> = { resetMobile: check.mobile(login.mobile) };
    setLogErr(errs);
    if (hasErrors(errs)) return focusFirstInvalid();
    resetMutation.mutate();
  };
  /** The checks for one sign-up step (the same rules the API applies to the whole request). */
  const stepErrors = async (st: number): Promise<FieldErrors<RegField>> => {
    if (st === 1) return { ownerName: check.text(reg.ownerName, 'your name', 2, 80), mobile: check.mobile(reg.mobile) };
    if (st === 2) {
      return {
        businessName: check.text(reg.businessName, 'the shop name', 2, 120),
        businessType: SHOP_TYPES.some((t) => t.value === reg.businessType) ? '' : 'Choose what kind of shop it is.',
        businessAddress: check.text(reg.businessAddress, 'the shop address', 5, 300),
      };
    }
    const c = await checkPassword(reg.password, personalWords(reg.mobile, reg.ownerName, reg.businessName));
    return {
      password: !reg.password ? 'Create a password.' : c.ok ? '' : c.problem ?? 'Please choose a stronger password.',
      confirm: !reg.confirm ? 'Type the password again.' : reg.confirm !== reg.password ? 'The two passwords don’t match.' : '',
    };
  };
  // Next validates the step it is on and stays there until every field is right; the last step also
  // re-checks steps 1–2 (in case of a Back) and sends the account request once.
  const next = async () => {
    setFormError('');
    // taps that arrive while this one is still being checked are ignored (otherwise each would send a request)
    if (checking.current || creating.current || registerMutation.isPending) return;
    checking.current = true;
    try {
      const errs = await stepErrors(step);
      setRegErr(errs);
      if (hasErrors(errs)) return focusFirstInvalid();
      if (step < 3) return setStep(step + 1);
      for (const st of [1, 2]) {
        const earlier = await stepErrors(st);
        if (hasErrors(earlier)) { setRegErr(earlier); setStep(st); return focusFirstInvalid(); }
      }
      creating.current = true;
      registerMutation.mutate();
    } finally {
      checking.current = false;
    }
  };
  /** Typing in a field clears its message. */
  const setRegField = (k: RegField, v: string) => { setReg((r) => ({ ...r, [k]: v })); if (regErr[k]) setRegErr((e) => ({ ...e, [k]: '' })); };
  const regInput = (k: RegField) => ({
    id: `reg-${k}`, value: reg[k], 'aria-invalid': regErr[k] ? true : undefined, 'aria-describedby': regErr[k] ? `reg-${k}-err` : undefined,
    onChange: (e: { target: { value: string } }) => setRegField(k, e.target.value),
  });
  const verify = (code = otp.join('')) => {
    if (!challenge || verifyMutation.isPending || verified) return;
    if (!/^\d{6}$/.test(code)) return setFormError(`Please enter all ${OTP_LENGTH} digits.`);
    setFormError('');
    // Timers and handlers can hold an older render's state, so a ref makes sure each code is sent only once.
    if (submitted.current === challenge.otpSessionId) return;
    submitted.current = challenge.otpSessionId;
    stopAutoFill();
    verifyMutation.mutate({ id: challenge.otpSessionId, code });
  };
  // One digit moves to the next box. Several digits at once (a pasted code, or the phone/browser's one-time-code
  // suggestion, which puts the whole code in one box) are spread across the boxes; a full code is verified.
  const setDigit = (i: number, v: string) => {
    stopAutoFill(); // the person is typing or pasting: their entry wins
    const ascii = v.normalize('NFKC').replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966)); // ०–९, full-width
    const digits = (new RegExp(`\\d{${OTP_LENGTH}}`).exec(ascii)?.[0]) ?? ascii.replace(/\D/g, ''); // "Your code is 123456…"
    const typedOver = digits.length === 2 && otp[i]; // a digit typed into a box that already had one
    if (digits.length > 1 && !typedOver) {
      const code = digits.slice(0, OTP_LENGTH);
      const start = code.length === OTP_LENGTH ? 0 : i;
      const next = otp.map((x, j) => (j >= start && j < start + code.length ? code[j - start]! : x));
      setOtp(next);
      otpRefs.current[Math.min(start + code.length, OTP_LENGTH - 1)]?.focus();
      if (next.every(Boolean)) verify(next.join(''));
      return;
    }
    const d = typedOver ? (digits[0] === otp[i] ? digits[1]! : digits[0]!) : digits.slice(-1);
    setOtp((o) => o.map((x, j) => (j === i ? d : x)));
    if (d && i < OTP_LENGTH - 1) otpRefs.current[i + 1]?.focus();
  };
  const onOtpKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus();
  };

  // Development only: the backend includes devOtp solely when APP_ENV=development and auto-fill is on
  // (see backend config). Fill the boxes one by one, then run the normal verify; typing or pasting stops it.
  useEffect(() => {
    const code = challenge?.devOtp;
    if (view !== 'otp' || !challenge || !code || autoFilled.current === challenge.otpSessionId) return;
    autoFilled.current = challenge.otpSessionId;
    const timers = code.split('').map((d, i) =>
      window.setTimeout(() => setOtp((o) => o.map((x, j) => (j === i ? d : x))), 120 * (i + 1)));
    timers.push(window.setTimeout(() => verify(code), 120 * (code.length + 1) + 150));
    autoTimers.current = timers;
    return stopAutoFill;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, challenge]);

  // Resend countdown from the server's resendAfter.
  useEffect(() => {
    if (view !== 'otp' || !challenge) return;
    setResendIn(secondsUntil(challenge.resendAfter));
    const t = window.setInterval(() => setResendIn(secondsUntil(challenge.resendAfter)), 1000);
    return () => window.clearInterval(t);
  }, [view, challenge]);
  const mobileShown = otpMobile || login.mobile || reg.mobile;

  return (
    <div className={s.page}>
      <section aria-label="About DukanSathi" className={s.about}>
        <div className={s.brand}><img src={LOGO_SRC} alt="DukanSathi logo" /><span>DukanSathi AI</span></div>
        <div className={s.pitch}>
          <h1>Your shop's smart helper.</h1>
          <p>Billing, stock, udhaar and GST — all in one simple app. <span lang="hi">आपकी दुकान का साथी।</span></p>
          <div className={s.benefits}>
            <div className={s.benefit}><span className={s.benefitIcon} style={{ color: 'var(--blue-deep)' }}><Icon name="receiptShort" /></span>Make a bill in 10 seconds</div>
            <div className={s.benefit}><span className={s.benefitIcon} style={{ color: 'var(--orange-text)' }}><Icon name="box" /></span>Know what's running low</div>
            <div className={s.benefit}><span className={s.benefitIcon} style={{ color: 'var(--green)' }}><Icon name="rupee" /></span>Track every rupee of udhaar</div>
          </div>
        </div>
        <p className={s.foot}>Works in English, हिंदी and मराठी</p>
      </section>

      <section className={s.formSide}>
        <div className={s.card}>
          {formError && <div role="alert" className={s.error}>{formError}</div>}

          {view === 'login' && (
            <form className={s.stack} onSubmit={onLogin} noValidate>
              <div className={s.heading}><h2>Welcome back</h2><p>Log in with your mobile number</p></div>
              <label className={s.field}>Mobile number
                <span className={s.phone}><span>+91</span><input id="login-mobile" type="tel" inputMode="numeric" autoComplete="tel" required maxLength={16} value={login.mobile}
                  aria-invalid={logErr.mobile ? true : undefined} aria-describedby={logErr.mobile ? 'login-mobile-err' : undefined}
                  onChange={(e) => { setLogin({ ...login, mobile: e.target.value }); if (logErr.mobile) setLogErr((x) => ({ ...x, mobile: '' })); }} /></span>
                <FieldError id="login-mobile-err" message={logErr.mobile} />
              </label>
              <PasswordField label="Password" labelClassName={s.field} inputClassName={s.input} autoComplete="current-password" required id="login-password" error={logErr.password}
                value={login.password} onChange={(v) => { setLogin({ ...login, password: v }); if (logErr.password) setLogErr((x) => ({ ...x, password: '' })); }} />
              <button type="button" className={cx(s.link, s.forgot)} onClick={() => go('forgot')}>Forgot password?</button>
              <button type="submit" className={s.primary} disabled={loginMutation.isPending} aria-busy={loginMutation.isPending || undefined}>{loginMutation.isPending ? 'Logging in…' : 'Log in'}</button>
              <div className={s.or}><span />New to DukanSathi?<span /></div>
              <button type="button" className={s.orange} onClick={() => go('reg')}>Create My Business Account</button>
            </form>
          )}

          {view === 'newpw' && (
            <form className={s.stack} onSubmit={(e) => void saveNewPassword(e)} noValidate>
              <div className={s.heading}><h2 style={{ fontSize: 30 }}>Set a new password</h2><p>Code verified for +91 {mobileShown}. Choose a new password to log in.</p></div>
              <input type="text" autoComplete="username" value={otpMobile} readOnly hidden />
              <PasswordField label="New password" labelClassName={s.field} inputClassName={s.input} placeholder="At least 12 characters" autoComplete="new-password" required
                id="new-password" error={logErr.newPassword}
                meter personal={personalWords(otpMobile)} value={newPw.password} onChange={(v) => { setNewPw({ ...newPw, password: v }); if (logErr.newPassword) setLogErr((x) => ({ ...x, newPassword: '' })); }} />
              <PasswordField label="Type it again" labelClassName={s.field} inputClassName={s.input} autoComplete="new-password" required id="new-confirm" error={logErr.newConfirm}
                value={newPw.confirm} onChange={(v) => { setNewPw({ ...newPw, confirm: v }); if (logErr.newConfirm) setLogErr((x) => ({ ...x, newConfirm: '' })); }} />
              {!logErr.newConfirm && newPw.confirm && newPw.confirm !== newPw.password && <p className={s.mismatch} role="status">The two passwords don’t match yet.</p>}
              <button type="submit" className={s.primary} disabled={newPwMutation.isPending || !resetToken} aria-busy={newPwMutation.isPending || undefined}>{newPwMutation.isPending ? 'Saving…' : <>Save password &amp; log in</>}</button>
              <button type="button" className={s.link} onClick={() => { setResetToken(''); go('forgot'); }}>← Ask for a new code</button>
            </form>
          )}

          {view === 'forgot' && (
            <div className={s.stack}>
              <div className={s.heading}><h2 style={{ fontSize: 30 }}>Forgot password?</h2><p>No problem. We'll send a 6-digit code to your mobile.</p></div>
              <label className={s.field}>Mobile number<input id="reset-mobile" className={s.input} type="tel" inputMode="numeric" autoComplete="tel" maxLength={16} value={login.mobile}
                aria-invalid={logErr.resetMobile ? true : undefined} aria-describedby={logErr.resetMobile ? 'reset-mobile-err' : undefined}
                onChange={(e) => { setLogin({ ...login, mobile: e.target.value }); if (logErr.resetMobile) setLogErr((x) => ({ ...x, resetMobile: '' })); }}
                onKeyDown={(e) => { if (e.key === 'Enter') sendResetCode(); }} />
                <FieldError id="reset-mobile-err" message={logErr.resetMobile} /></label>
              <button type="button" className={s.primary} onClick={sendResetCode} disabled={resetMutation.isPending} aria-busy={resetMutation.isPending || undefined}>{resetMutation.isPending ? 'Sending…' : 'Send code'}</button>
              <button type="button" className={s.link} onClick={() => go('login')}>← Back to log in</button>
            </div>
          )}

          {view === 'reg' && (
            <div className={s.stack}>
              <div><p className={s.step}>Step {step} of 3</p><h2 style={{ fontSize: 30 }}>{STEP_TITLES[step]}</h2></div>
              <div className={s.dots}>{[1, 2, 3].map((i) => <span key={i} className={i <= step ? s.done : undefined} />)}</div>
              {step === 1 && (
                <div className={s.stack16}>
                  <label className={s.field}>Your name<input className={s.input} placeholder="e.g. Rajesh Sharma" autoComplete="name" maxLength={80} {...regInput('ownerName')} />
                    <FieldError id="reg-ownerName-err" message={regErr.ownerName} /></label>
                  <label className={s.field}>Mobile number<input className={s.input} type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit number" maxLength={16} {...regInput('mobile')} />
                    <FieldError id="reg-mobile-err" message={regErr.mobile} /></label>
                </div>
              )}
              {step === 2 && (
                <div className={s.stack16}>
                  <label className={s.field}>Shop name<input className={s.input} placeholder="e.g. Sharma Kirana Store" autoComplete="organization" maxLength={120} {...regInput('businessName')} />
                    <FieldError id="reg-businessName-err" message={regErr.businessName} /></label>
                  <div className={s.field}><span>What kind of shop?</span>
                    <div className={s.types}>
                      {SHOP_TYPES.map((t) => (
                        <button key={t.value} type="button" aria-pressed={reg.businessType === t.value} className={cx(s.type, reg.businessType === t.value && s.typeOn)} onClick={() => setRegField('businessType', t.value)}>{t.label}</button>
                      ))}
                    </div>
                    <FieldError id="reg-businessType-err" message={regErr.businessType} />
                  </div>
                  <label className={s.field}>Shop address<input className={s.input} placeholder="Street, area, city, PIN" autoComplete="street-address" maxLength={300} {...regInput('businessAddress')} />
                    <FieldError id="reg-businessAddress-err" message={regErr.businessAddress} /></label>
                </div>
              )}
              {step === 3 && (
                <div className={s.stack16}>
                  <PasswordField label="Create a password" labelClassName={s.field} inputClassName={s.input} placeholder="At least 12 characters" autoComplete="new-password"
                    id="reg-password" error={regErr.password}
                    meter personal={personalWords(reg.mobile, reg.ownerName, reg.businessName)} value={reg.password} onChange={(v) => setRegField('password', v)} />
                  <PasswordField label="Type it again" labelClassName={s.field} inputClassName={s.input} autoComplete="new-password" id="reg-confirm" error={regErr.confirm} value={reg.confirm} onChange={(v) => setRegField('confirm', v)} />
                  {!regErr.confirm && reg.confirm && reg.confirm !== reg.password && <p className={s.mismatch} role="status">The two passwords don’t match yet.</p>}
                </div>
              )}
              <button type="button" className={step === 3 ? s.orange : s.primary} onClick={() => void next()} disabled={registerMutation.isPending} aria-busy={registerMutation.isPending || undefined}>
                {step === 3 ? (registerMutation.isPending ? 'Creating your account…' : 'Create My Business Account') : 'Next →'}
              </button>
              <button type="button" className={s.link} onClick={() => { setRegErr({}); setFormError(''); if (step === 1) go('login'); else setStep(step - 1); }}>← Back</button>
            </div>
          )}

          {view === 'otp' && (
            <div className={cx(s.stack, s.otpView)}>
              <span className={s.otpIcon}><Icon name="phone" size={34} /></span>
              <div className={s.heading}><h2 style={{ fontSize: 30 }}>Enter the code</h2><p>We sent a 6-digit code by SMS to +91 {mobileShown}</p></div>
              <div className={cx(s.otpBoxes, verified && s.verified)}>
                {otp.map((d, i) => (
                  <input key={i} ref={(el) => { otpRefs.current[i] = el; }} aria-label={`Digit ${i + 1}`} inputMode="numeric" pattern="[0-9]*" autoComplete={i === 0 ? 'one-time-code' : 'off'} placeholder=" " value={d} readOnly={verified}
                    onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => onOtpKey(i, e)} onFocus={(e) => e.target.select()}
                    onPaste={(e) => { e.preventDefault(); setDigit(i, e.clipboardData.getData('text')); }} />
                ))}
              </div>
              {challenge?.devOtp && (
                // Development only: present solely when the API runs with APP_ENV=development and auto-fill on.
                <p className={s.devCode} data-testid="dev-otp">Development code (no SMS is sent): <strong>{challenge.devOtp}</strong></p>
              )}
              <button type="button" className={s.primary} onClick={() => verify()} disabled={verifyMutation.isPending || verified}>
                {verified ? '✓ Verified' : otpPurpose === 'reset' ? 'Verify code' : 'Verify & open my shop'}
              </button>
              <p className={s.resend}>Didn't get it?{' '}
                <button type="button" className={s.link} style={{ fontWeight: 700 }} disabled={resendIn > 0 || resendMutation.isPending || verified}
                  onClick={() => challenge && resendMutation.mutate(challenge.otpSessionId)}>
                  {resendIn > 0 ? `Resend in 0:${String(resendIn).padStart(2, '0')}` : 'Resend'}
                </button>
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
