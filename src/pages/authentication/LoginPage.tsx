import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { PasswordField } from '@/components/ui/PasswordField';
import { checkPassword, personalWords } from '@/utils/passwordPolicy';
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
    mutationFn: () =>
      authService.register({
        ownerName: reg.ownerName, mobile: reg.mobile, businessName: reg.businessName,
        businessType: reg.businessType, businessAddress: reg.businessAddress, password: reg.password,
      }),
    onSuccess: startOtp,
    onError: (e) => setFormError(errorText(e)),
  });

  const go = (v: View, st = 1) => { setFormError(''); setView(v); setStep(st); };
  // the policy is checked when the button is pressed (the meter may still be catching up with fast typing)
  const saveNewPassword = async (e: FormEvent) => {
    e.preventDefault(); setFormError('');
    const c = await checkPassword(newPw.password, personalWords(otpMobile));
    if (!c.ok) return setFormError(c.problem ?? 'Please choose a stronger password.');
    if (newPw.password !== newPw.confirm) return setFormError('The two passwords don’t match.');
    newPwMutation.mutate();
  };
  const onLogin = (e: FormEvent) => { e.preventDefault(); setFormError(''); loginMutation.mutate(); };
  const next = async () => {
    setFormError('');
    if (step < 3) return setStep(step + 1);
    const c = await checkPassword(reg.password, personalWords(reg.mobile, reg.ownerName, reg.businessName));
    if (!c.ok) return setFormError(c.problem ?? 'Please choose a stronger password.');
    if (reg.password !== reg.confirm) return setFormError('The two passwords don’t match.');
    registerMutation.mutate();
  };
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
  const field = (k: keyof typeof reg) => ({ value: reg[k], onChange: (e: { target: { value: string } }) => setReg({ ...reg, [k]: e.target.value }) });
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
            <form className={s.stack} onSubmit={onLogin}>
              <div className={s.heading}><h2>Welcome back</h2><p>Log in with your mobile number</p></div>
              <label className={s.field}>Mobile number
                <span className={s.phone}><span>+91</span><input type="tel" inputMode="numeric" autoComplete="tel" required value={login.mobile} onChange={(e) => setLogin({ ...login, mobile: e.target.value })} /></span>
              </label>
              <PasswordField label="Password" labelClassName={s.field} inputClassName={s.input} autoComplete="current-password" required
                value={login.password} onChange={(v) => setLogin({ ...login, password: v })} />
              <button type="button" className={cx(s.link, s.forgot)} onClick={() => go('forgot')}>Forgot password?</button>
              <button type="submit" className={s.primary} disabled={loginMutation.isPending}>Log in</button>
              <div className={s.or}><span />New to DukanSathi?<span /></div>
              <button type="button" className={s.orange} onClick={() => go('reg')}>Create My Business Account</button>
            </form>
          )}

          {view === 'newpw' && (
            <form className={s.stack} onSubmit={saveNewPassword}>
              <div className={s.heading}><h2 style={{ fontSize: 30 }}>Set a new password</h2><p>Code verified for +91 {mobileShown}. Choose a new password to log in.</p></div>
              <input type="text" autoComplete="username" value={otpMobile} readOnly hidden />
              <PasswordField label="New password" labelClassName={s.field} inputClassName={s.input} placeholder="At least 12 characters" autoComplete="new-password" required
                meter personal={personalWords(otpMobile)} value={newPw.password} onChange={(v) => setNewPw({ ...newPw, password: v })} />
              <PasswordField label="Type it again" labelClassName={s.field} inputClassName={s.input} autoComplete="new-password" required value={newPw.confirm} onChange={(v) => setNewPw({ ...newPw, confirm: v })} />
              {newPw.confirm && newPw.confirm !== newPw.password && <p className={s.mismatch} role="status">The two passwords don’t match yet.</p>}
              <button type="submit" className={s.primary} disabled={newPwMutation.isPending || !resetToken}>Save password &amp; log in</button>
              <button type="button" className={s.link} onClick={() => { setResetToken(''); go('forgot'); }}>← Ask for a new code</button>
            </form>
          )}

          {view === 'forgot' && (
            <div className={s.stack}>
              <div className={s.heading}><h2 style={{ fontSize: 30 }}>Forgot password?</h2><p>No problem. We'll send a 6-digit code to your mobile.</p></div>
              <label className={s.field}>Mobile number<input className={s.input} type="tel" inputMode="numeric" autoComplete="tel" value={login.mobile} onChange={(e) => setLogin({ ...login, mobile: e.target.value })} /></label>
              <button type="button" className={s.primary} onClick={() => { setFormError(''); resetMutation.mutate(); }} disabled={resetMutation.isPending}>Send code</button>
              <button type="button" className={s.link} onClick={() => go('login')}>← Back to log in</button>
            </div>
          )}

          {view === 'reg' && (
            <div className={s.stack}>
              <div><p className={s.step}>Step {step} of 3</p><h2 style={{ fontSize: 30 }}>{STEP_TITLES[step]}</h2></div>
              <div className={s.dots}>{[1, 2, 3].map((i) => <span key={i} className={i <= step ? s.done : undefined} />)}</div>
              {step === 1 && (
                <div className={s.stack16}>
                  <label className={s.field}>Your name<input className={s.input} placeholder="e.g. Rajesh Sharma" {...field('ownerName')} /></label>
                  <label className={s.field}>Mobile number<input className={s.input} type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit number" {...field('mobile')} /></label>
                </div>
              )}
              {step === 2 && (
                <div className={s.stack16}>
                  <label className={s.field}>Shop name<input className={s.input} placeholder="e.g. Sharma Kirana Store" {...field('businessName')} /></label>
                  <div className={s.field}><span>What kind of shop?</span>
                    <div className={s.types}>
                      {SHOP_TYPES.map((t) => (
                        <button key={t.value} type="button" aria-pressed={reg.businessType === t.value} className={cx(s.type, reg.businessType === t.value && s.typeOn)} onClick={() => setReg({ ...reg, businessType: t.value })}>{t.label}</button>
                      ))}
                    </div>
                  </div>
                  <label className={s.field}>Shop address<input className={s.input} placeholder="Street, area, city, PIN" {...field('businessAddress')} /></label>
                </div>
              )}
              {step === 3 && (
                <div className={s.stack16}>
                  <PasswordField label="Create a password" labelClassName={s.field} inputClassName={s.input} placeholder="At least 12 characters" autoComplete="new-password"
                    meter personal={personalWords(reg.mobile, reg.ownerName, reg.businessName)} value={reg.password} onChange={(v) => setReg({ ...reg, password: v })} />
                  <PasswordField label="Type it again" labelClassName={s.field} inputClassName={s.input} autoComplete="new-password" value={reg.confirm} onChange={(v) => setReg({ ...reg, confirm: v })} />
                  {reg.confirm && reg.confirm !== reg.password && <p className={s.mismatch} role="status">The two passwords don’t match yet.</p>}
                </div>
              )}
              <button type="button" className={step === 3 ? s.orange : s.primary} onClick={next} disabled={registerMutation.isPending}>
                {step === 3 ? 'Create My Business Account' : 'Next →'}
              </button>
              <button type="button" className={s.link} onClick={() => (step === 1 ? go('login') : setStep(step - 1))}>← Back</button>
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
