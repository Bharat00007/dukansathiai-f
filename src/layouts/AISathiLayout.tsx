import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Loading } from '@/components/ui/States';
import { Icon } from '@/components/ui/Icon';
import { AIPanel } from '@/components/ai/AIPanel';
import { useBackToClose } from '@/hooks/useBackToClose';
import { cx } from '@/utils/format';
import s from './AISathiLayout.module.css';

/** Conversation list on the left, the active AI Sathi conversation on the right. On phones the list opens as a drawer. */
export function AISathiLayout() {
  const { pathname } = useLocation();
  const [list, setList] = useState(false);
  useBackToClose(list, () => setList(false));
  useEffect(() => { setList(false); }, [pathname]);
  return (
    <div className={s.row}>
      <div className={cx(s.panel, list && s.panelOpen)} id="ai-conversations"><AIPanel /></div>
      {list && <div className={s.scrim} onClick={() => setList(false)} aria-hidden="true" />}
      <section className={s.thread}>
        <button type="button" className={s.listBtn} aria-expanded={list} aria-controls="ai-conversations" onClick={() => setList(true)}>
          <Icon name="sparkle" size={20} />Past conversations &amp; AI work
        </button>
        <Suspense fallback={<Loading label="Opening…" />}><Outlet /></Suspense>
      </section>
    </div>
  );
}
