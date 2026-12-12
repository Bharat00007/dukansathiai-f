import { useEffect, useRef } from 'react';

let seq = 0;
/** An entry whose sheet just closed; reused if the same sheet mounts again at once (React StrictMode runs effects twice). */
let pending: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;

/**
 * Android back button (and browser back) closes an open drawer or dialog instead of leaving the page.
 * While `open`, one history entry is added; pressing back pops it and calls onClose. Closing another way
 * removes that entry again, unless the app has already moved to another page.
 */
export function useBackToClose(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    let id: string;
    if (pending && window.history.state?.__sheet === pending.id) {
      clearTimeout(pending.timer);
      id = pending.id;
    } else {
      id = `sheet-${++seq}`;
      window.history.pushState({ ...(window.history.state ?? {}), __sheet: id }, '');
    }
    pending = null;
    let popped = false;
    const onPop = () => {
      if (window.history.state?.__sheet === id) return; // our entry is still the current one
      popped = true;
      close.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (popped || window.history.state?.__sheet !== id) return;
      const timer = setTimeout(() => {
        if (pending?.id === id) pending = null;
        if (window.history.state?.__sheet === id) window.history.back();
      }, 0);
      pending = { id, timer };
    };
  }, [open]);
}
