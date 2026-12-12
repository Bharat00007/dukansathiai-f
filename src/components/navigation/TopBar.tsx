import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '@/components/ui/Modal';
import { erp } from '@/services/erpService';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/ui/Icon';
import { LANGUAGES } from '@/constants/brand';
import { ROUTES } from '@/constants/routes';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { cx, initials } from '@/utils/format';
import s from './TopBar.module.css';

interface TopBarProps {
  title: string;
  /** Unread notification count shown on the bell. */
  notifications?: number;
  /** Phones: opens the menu drawer. */
  onMenu?: () => void;
  menuOpen?: boolean;
}

export function TopBar({ title, notifications = 0, onMenu, menuOpen = false }: TopBarProps) {
  const navigate = useNavigate();
  const business = useAuthStore((st) => st.business);
  const user = useAuthStore((st) => st.user);
  const { language, setLanguage } = useUIStore();
  const [question, setQuestion] = useState('');
  const [help, setHelp] = useState(false);

  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const pickLanguage = (code: typeof language) => {
    setLanguage(code);
    erp.updateMe({ language: code }).catch(() => undefined); // remembered for next login; AI Sathi replies in it
  };

  const ask = (e: FormEvent) => {
    e.preventDefault();
    navigate(ROUTES.aiSathi, { state: { prompt: question.trim() } });
  };

  const place = [business?.address.city, business?.address.line].find(Boolean);

  return (
    <header className={s.bar}>
      {onMenu && (
        <button type="button" className={s.menuBtn} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="main-menu" onClick={onMenu}>
          <Icon name="menu" />
        </button>
      )}
      <div className={s.titleBlock}>
        <span className={s.title}>{title}</span>
        <span className={s.subtitle}>{business?.name}{place ? ` · ${place}` : ''}</span>
      </div>

      <form className={s.ask} onSubmit={ask} role="search">
        <Icon name="sparkle" />
        <label htmlFor="askbar" className="sr-only">Ask AI Sathi or search</label>
        <input id="askbar" type="search" enterKeyHint="send" autoComplete="off" placeholder="Ask AI Sathi or search…" value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className={s.askBtn}>Ask</button>
      </form>

      <div role="group" aria-label="Language" className={s.lang}>
        {LANGUAGES.map((l) => (
          <button key={l.code} type="button" aria-pressed={language === l.code} className={cx(s.langBtn, language === l.code && s.langBtnOn)} onClick={() => pickLanguage(l.code)}>
            {l.label}
          </button>
        ))}
      </div>

      <button type="button" aria-label={`Notifications, ${notifications} waiting for you`} className={s.iconBtn} onClick={() => navigate(ROUTES.aiSathi)}>
        <Icon name="bell" />
        {notifications > 0 && <span className={s.badge}>{notifications}</span>}
      </button>
      <button type="button" className={s.help} aria-label="Help" onClick={() => setHelp(true)}><Icon name="help" size={20} /><span className={s.helpText}>Help</span></button>
      <Link to={ROUTES.businessProfile} className={s.avatar} aria-label={`${user?.name ?? ''} profile and settings`}>{initials(user?.name ?? '')}</Link>
      {help && (
        <Modal title="How to use DukanSathi" onClose={() => setHelp(false)}>
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingLeft: 20, fontSize: 17, lineHeight: 1.45 }}>
            <li><Link to={ROUTES.sales} onClick={() => setHelp(false)}>Sales &amp; Billing</Link>: tap products, choose how the customer paid, then Complete Sale.</li>
            <li><Link to={ROUTES.inventory} onClick={() => setHelp(false)}>Stock</Link>: Stock In when goods arrive, Stock Out for damage, Adjust Count after counting.</li>
            <li><Link to={ROUTES.aiImport} onClick={() => setHelp(false)}>Import from Excel</Link>: upload your product list; you check it before anything is saved.</li>
            <li><Link to={ROUTES.ledger} onClick={() => setHelp(false)}>Ledger</Link>: record money received (udhaar paid) and money paid (rent, suppliers).</li>
            <li><Link to={ROUTES.aiSathi} onClick={() => setHelp(false)}>AI Sathi</Link>: ask questions or give instructions. It always asks you to Confirm before changing anything.</li>
          </ul>
        </Modal>
      )}
    </header>
  );
}
