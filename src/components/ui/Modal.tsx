import { useEffect, useRef, type ReactNode } from 'react';
import { useBackToClose } from '@/hooks/useBackToClose';
import s from './Modal.module.css';

/** A simple dialog for forms opened from a screen's buttons (Stock In, Money received…). */
export function Modal({ title, onClose, children, width = 520 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useBackToClose(true, onClose);
  // Runs once, when the dialog opens. Callers often pass a new onClose arrow on every render; if this effect
  // re-ran for each, it would move focus back to the first control on every parent re-render, pulling it out
  // of whatever box the user is typing in.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    // on touch phones, focusing a text box would pop up the keyboard over the dialog straight away
    const touch = window.matchMedia('(pointer: coarse)').matches;
    box.current?.querySelector<HTMLElement>(touch ? 'button:not([aria-label="Close"]), select' : 'input, select, textarea, button')?.focus({ preventScroll: true });
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, []);
  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={s.box} style={{ width }}>
        <div className={s.head}>
          <h2>{title}</h2>
          <button type="button" aria-label="Close" className={s.close} onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const form = s;
