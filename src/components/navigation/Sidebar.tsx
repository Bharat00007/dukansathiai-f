import { Fragment } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@/components/ui/Icon';
import { LANGUAGES, LOGO_SRC, PRODUCT_NAME } from '@/constants/brand';
import { SIDEBAR_ITEMS, type NavItem } from '@/constants/navigation';
import { ROUTES } from '@/constants/routes';
import { erp } from '@/services/erpService';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { cx, initials } from '@/utils/format';
import s from './Sidebar.module.css';

function isActive(item: NavItem, pathname: string, hash: string): boolean {
  if (item.key === 'settings') return pathname === ROUTES.businessProfile && hash === '#settings';
  if (item.key === 'profile') return pathname === ROUTES.businessProfile && hash !== '#settings';
  return item.match.some((m) => pathname === m || pathname.startsWith(m + '/'));
}

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((st) => st.user);
  const business = useAuthStore((st) => st.business);
  const logout = useAuthStore((st) => st.logout);
  const aiActive = pathname.startsWith(ROUTES.aiSathi);
  const { language, setLanguage } = useUIStore();
  const pickLanguage = (code: typeof language) => {
    setLanguage(code);
    erp.updateMe({ language: code }).catch(() => undefined);
  };

  return (
    <nav aria-label="Main menu" className={s.nav}>
      <div className={s.brandRow}>
        <Link to={ROUTES.dashboard} className={s.brand}>
          <img src={LOGO_SRC} alt="DukanSathi logo" width={48} height={48} />
          <div className={s.brandText}>
            <span className={s.brandName}>{PRODUCT_NAME}</span>
            <span className={s.brandSub}>{business?.name ?? ''}</span>
          </div>
        </Link>
        {onClose && <button type="button" className={s.closeMenu} aria-label="Close menu" onClick={onClose}><Icon name="close" /></button>}
      </div>

      <Link to={ROUTES.aiSathi} className={cx(s.aiCard, aiActive && s.aiCardActive)}>
        <span className={s.aiIcon}><Icon name="sparkles" size={24} /></span>
        <span className={s.aiText}>
          <span className={s.aiTitle}>AI Sathi</span>
          <span className={s.aiSub}>Type, upload or speak</span>
        </span>
        <Icon name="micSmall" size={20} />
      </Link>

      <div className={s.list}>
        {SIDEBAR_ITEMS.map((item) => {
          const active = isActive(item, pathname, hash);
          return (
            <Fragment key={item.key}>
              {item.dividerBefore && <span className={s.divider} />}
              {/* closes the phone drawer even when this is the page already open (no route change then) */}
              <Link to={item.to} className={cx(s.item, active && s.itemActive)} aria-current={active ? 'page' : undefined} onClick={() => onClose?.()}>
                <Icon name={item.icon} />
                {item.label}
              </Link>
              {active && item.children && (
                <div className={s.sub}>
                  {item.children.map((child) => (
                    <Link key={child.to} to={child.to} className={cx(s.subItem, pathname === child.to && s.subItemActive)}>
                      {child.label}
                    </Link>
                  ))}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>

      {/* on phones the top bar has no room for the language switch, so it lives here */}
      <div role="group" aria-label="Language" className={s.lang}>
        {LANGUAGES.map((l) => (
          <button key={l.code} type="button" aria-pressed={language === l.code} className={cx(s.langBtn, language === l.code && s.langBtnOn)} onClick={() => pickLanguage(l.code)}>
            {l.label}
          </button>
        ))}
      </div>

      <div className={s.footer}>
        <div className={s.avatar}>{initials(user?.name ?? '')}</div>
        <div className={s.who}>
          <span className={s.whoName}>{user?.name}</span>
          <span className={s.whoRole}>{user?.role === 'owner' ? 'Owner' : 'Helper'}</span>
        </div>
        <button
          type="button"
          aria-label="Log out"
          className={s.logout}
          onClick={() => {
            // ends the session on the server too (every device), then forgets it here
            erp.logout().catch(() => undefined).finally(() => { logout(); navigate(ROUTES.login); });
          }}
        >
          <Icon name="logout" size={20} />
        </button>
      </div>
    </nav>
  );
}
