import type { ReactNode } from 'react';
import { ApiError } from '@/types/api';
import { cx } from '@/utils/format';
import s from './States.module.css';

/** Loading, empty and error states in the DukanSathi design language. */
export function Loading({ label = 'Loading…', compact = false, lines = compact ? 2 : 4 }: { label?: string; compact?: boolean; lines?: number }) {
  // a skeleton in the shape of the content that is coming, with the words for screen readers and slow phones
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cx(s.box, s.skeletonBox, compact && s.compact)}>
      <span className={s.skeleton} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <span key={i} className={s.bone} style={{ width: `${[92, 76, 84, 60, 70][i % 5]}%` }} />)}
      </span>
      <span className={s.loadingText}>{label}</span>
    </div>
  );
}

export function Empty({ title, children, action, compact = false }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx(s.box, s.empty, compact && s.compact)}>
      <strong className={s.title}>{title}</strong>
      {children && <span className={s.text}>{children}</span>}
      {action}
    </div>
  );
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const first = Object.values(e.details)[0];
    return first ?? e.message;
  }
  return 'Something went wrong. Please try again.';
}

export function ErrorState({ error, onRetry, compact = false, title, text }: { error: unknown; onRetry?: () => void; compact?: boolean; title?: string; text?: string }) {
  return (
    <div role="alert" className={cx(s.box, s.error, compact && s.compact)}>
      <strong className={s.title}>{title ?? 'Couldn’t load this'}</strong>
      <span className={s.text}>{text ?? errorMessage(error)}</span>
      {onRetry && <button type="button" className={s.retry} onClick={onRetry}>Try again</button>}
    </div>
  );
}

/** Inline banner for a failed action (save, confirm…). */
export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null;
  return <div role="alert" className={s.banner}>{errorMessage(error)}</div>;
}
