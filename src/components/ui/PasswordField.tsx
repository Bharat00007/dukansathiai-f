import { useEffect, useId, useState, type InputHTMLAttributes } from 'react';
import { Icon } from '@/components/ui/Icon';
import { checkPassword, PASSWORD_MAX, type PasswordCheck } from '@/utils/passwordPolicy';
import { cx } from '@/utils/format';
import s from './PasswordField.module.css';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** new passwords: shows the strength meter and the policy message */
  meter?: boolean;
  /** the person's mobile, name and shop name, which the password must not be built from */
  personal?: string[];
  /** reports whether the password meets the policy (for disabling the save button) */
  onCheck?: (c: PasswordCheck | null) => void;
  inputClassName?: string;
  labelClassName?: string;
  /** a message from the form's own checks (empty field, mismatch…); shown under the field, marks it invalid */
  error?: string;
}

const TONE: Record<string, string | undefined> = { Weak: s.weak, Fair: s.fair, Strong: s.strong, 'Very strong': s.vstrong };

/** A password input with show/hide, and for new passwords a strength meter (Weak, Fair, Strong, Very strong). Pasting is allowed. */
export function PasswordField({ label, value, onChange, meter = false, personal, onCheck, inputClassName, labelClassName, error, id, ...rest }: Props) {
  const [show, setShow] = useState(false);
  const [check, setCheck] = useState<PasswordCheck | null>(null);
  const hintId = useId();
  const autoId = useId();
  const inputId = id ?? autoId;
  const errId = `${inputId}-err`;
  const key = personal?.join('|') ?? '';
  useEffect(() => {
    if (!meter) return;
    if (!value) { setCheck(null); onCheck?.(null); return; }
    let live = true;
    const t = window.setTimeout(() => {
      void checkPassword(value, personal).then((c) => { if (live) { setCheck(c); onCheck?.(c); } });
    }, 120);
    return () => { live = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, meter, key]);

  return (
    <div className={s.wrap}>
      {/* the show/hide button sits outside the <label>: inside it, a tap is passed on through the label and the button toggles twice */}
      <div className={labelClassName}>
        <label htmlFor={inputId}>{label}</label>
        <span className={s.box}>
          <input
            {...rest} id={inputId} className={cx(inputClassName, s.input)} type={show ? 'text' : 'password'} value={value} maxLength={PASSWORD_MAX * 2}
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            aria-describedby={[error ? errId : '', meter ? hintId : ''].filter(Boolean).join(' ') || undefined}
            aria-invalid={error ? true : meter && check && value ? !check.ok : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
          <button type="button" className={s.eye} onClick={() => setShow((x) => !x)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
            <Icon name={show ? 'eyeOff' : 'eye'} size={20} />
          </button>
        </span>
      </div>
      {error && <span id={errId} className={s.problem} role="alert">{error}</span>}
      {meter && (
        <div id={hintId} className={s.hint} aria-live="polite">
          {check ? (
            <>
              <span className={s.meter} aria-hidden="true">
                {[0, 1, 2, 3].map((i) => <span key={i} className={cx(s.seg, i < Math.max(1, check.score) && TONE[check.label])} />)}
              </span>
              <span className={cx(s.label, TONE[check.label])}>Strength: {check.label}</span>
              {check.problem && <span className={s.problem}>{check.problem}</span>}
            </>
          ) : <span className={s.rule}>Use at least 12 characters. Combine uppercase and lowercase letters, numbers and special characters. Spaces are not allowed.</span>}
        </div>
      )}
    </div>
  );
}
