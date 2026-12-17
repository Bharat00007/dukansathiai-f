import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ROUTES } from '@/constants/routes';
import { aiApi } from '@/services/erpService';
import { cx } from '@/utils/format';
import { when } from '@/utils/money';
import { opLink } from '@/pages/dashboard/DashboardPage';
import s from './AIPanel.module.css';

const DOT: Record<string, string | undefined> = { completed: s.dotOk, failed: s.dotBad, awaiting_confirmation: s.dotWait, cancelled: s.dotOk, processing: s.dotWait };
const STATUS: Record<string, string> = { completed: 'Done', failed: 'Failed', awaiting_confirmation: 'Waiting for your OK', cancelled: 'Cancelled', processing: 'Working' };

export function AIPanel() {
  const { pathname } = useLocation();
  const ops = useQuery({ queryKey: ['ai', 'operations', 8], queryFn: () => aiApi.operations(undefined, 8), staleTime: 15_000 });

  return (
    <aside aria-label="AI Sathi work" className={s.panel}>
      {/* AI Sathi has one conversation: this goes back to it (it never starts a new one) */}
      <Link to={ROUTES.aiSathi} className={cx(s.conv, pathname === ROUTES.aiSathi && s.convActive)}>
        <span className={cx(s.tag, s.blue)}>AI</span>
        <span className={s.convText}><span className={s.convTitle}>Your conversation</span><span className={s.convWhen}>Everything you asked AI Sathi</span></span>
      </Link>
      <Link to={ROUTES.aiDocuments} className={cx(s.conv, s.docsLink, pathname === ROUTES.aiDocuments && s.convActive)}>
        <span className={cx(s.tag, s.red)}>PDF</span>
        <span className={s.convText}><span className={s.convTitle}>Your documents</span><span className={s.convWhen}>Upload PDFs and ask about them</span></span>
      </Link>
      <div className={s.group}>
        <h2 className={s.heading}>OPERATION HISTORY</h2>
        {ops.data?.items.length === 0 && <p className={s.opSub}>Nothing changed by AI Sathi yet.</p>}
        {ops.data?.items.map((o) => (
          <Link key={o.id} to={opLink(o)} className={s.op}>
            <span className={cx(s.dot, DOT[o.status])} />
            <span className={s.opText}>
              <span className={s.opTitle}>{o.summary}</span>
              <span className={s.opSub}>{o.status === 'failed' && o.failureReason ? o.failureReason : `${STATUS[o.status]} · ${when(o.createdAt)}`}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className={s.safe}>
        <strong>Safe by design.</strong> AI Sathi always shows you a preview and waits for your “Confirm” before changing any record.
      </div>
    </aside>
  );
}
