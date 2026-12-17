import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/navigation/Sidebar';
import { TopBar } from '@/components/navigation/TopBar';
import { AI_SATHI_TITLE, PAGE_TITLES } from '@/constants/navigation';
import { ROUTES } from '@/constants/routes';
import { useQuery } from '@tanstack/react-query';
import { aiApi } from '@/services/erpService';
import { useAuthStore } from '@/stores/authStore';
import { useBackToClose } from '@/hooks/useBackToClose';
import { useTableLabels } from '@/hooks/useTableLabels';
import { cx } from '@/utils/format';
import { Loading } from '@/components/ui/States';
import s from './AppLayout.module.css';

function useTitle(): string {
  const { pathname } = useLocation();
  const name = useAuthStore((st) => st.user?.name ?? '');
  if (pathname.startsWith(ROUTES.aiSathi)) return AI_SATHI_TITLE;
  const title = PAGE_TITLES[pathname] ?? '';
  return title.replace('{firstName}', name.split(' ')[0] ?? '');
}

export function AppLayout() {
  const title = useTitle();
  const { pathname, hash } = useLocation();
  const [menu, setMenu] = useState(false);
  const side = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useBackToClose(menu, () => setMenu(false));
  useTableLabels();
  // a tap on a menu item opens the page and closes the drawer
  useEffect(() => { setMenu(false); }, [pathname, hash]);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [menu]);
  // Phone drawer: focus moves into it when it opens and back to the menu button when it closes; the page
  // behind it is inert meanwhile (no tapping, tabbing or screen-reader focus behind the scrim).
  useEffect(() => {
    const c = content.current;
    if (menu) {
      wasOpen.current = true;
      c?.setAttribute('inert', '');
      side.current?.querySelector<HTMLElement>('button, a[href]')?.focus();
    } else {
      c?.removeAttribute('inert');
      if (wasOpen.current) document.querySelector<HTMLElement>('[aria-controls="main-menu"]')?.focus();
      wasOpen.current = false;
    }
  }, [menu]);
  // the bell counts AI Sathi tasks waiting for the owner's Confirm
  const waiting = useQuery({ queryKey: ['ai', 'operations', 'waiting'], queryFn: () => aiApi.operations('awaiting_confirmation', 50), staleTime: 30_000, refetchInterval: 60_000 });
  return (
    <div className={s.shell}>
      {/* wide screens: the menu sits beside the page; phones: the same menu slides in from the left */}
      <div ref={side} className={cx(s.side, menu && s.sideOpen)} id="main-menu" aria-label="Main menu" {...(menu ? { role: 'dialog', 'aria-modal': true } : {})}>
        <Sidebar onClose={() => setMenu(false)} />
      </div>
      {menu && <div className={s.scrim} onClick={() => setMenu(false)} aria-hidden="true" />}
      <div ref={content} className={s.content}>
        <TopBar title={title} notifications={waiting.data?.items.length ?? 0} menuOpen={menu} onMenu={() => setMenu(true)} />
        <Suspense fallback={<div style={{ padding: 16 }}><Loading label="Opening…" /></div>}><Outlet /></Suspense>
      </div>
    </div>
  );
}
