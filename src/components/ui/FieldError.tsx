import { useId, useState } from 'react';
import { focusFirstInvalid, hasErrors, type FieldErrors } from '@/utils/validation';
import s from './FieldError.module.css';

/** The message under a field that failed a check. Link it to the input with aria-describedby={id}. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <span id={id} className={s.err} role="alert">{message}</span>;
}

/**
 * Field-level validation for a form: `run(errors)` shows the messages, marks the fields invalid and moves
 * focus to the first one (returns false so the caller sends nothing); `field(k)` gives an input its id and
 * aria attributes; `msg(k)` renders the message; `clear(k)` removes it when the person edits the field.
 */
export function useFieldErrors<K extends string>() {
  const [errors, setErrors] = useState<FieldErrors<K>>({});
  const base = useId();
  const id = (k: K) => `${base}-${k}`;
  return {
    errors,
    run: (e: FieldErrors<K>) => { setErrors(e); if (hasErrors(e)) { focusFirstInvalid(); return false; } return true; },
    clear: (k: K) => { if (errors[k]) setErrors((x) => ({ ...x, [k]: '' })); },
    field: (k: K) => ({ id: id(k), 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `${id(k)}-err` : undefined }),
    msg: (k: K) => <FieldError id={`${id(k)}-err`} message={errors[k]} />,
  };
}
