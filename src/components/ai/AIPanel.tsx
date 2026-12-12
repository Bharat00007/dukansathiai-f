import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { ROUTES } from '@/constants/routes';
import { aiApi } from '@/services/erpService';
import { cx } from '@/utils/format';
import { when } from '@/utils/money';
import { opLink } from '@/pages/dashboard/DashboardPage';
import s from './AIPanel.module.css';

const DOT: Record<string, string | undefined> = { completed: s.dotOk, failed: s.dotBad, awaiting_confirmation: s.dotWait, cancelled: s.dotOk, processing: s.dotWait };
const TOPIC: Record<string, [string, string]> = {
  product: ['P', 'blue'], customer: ['C', 'orange'], purchase: ['₹', 'orange'], scan: ['PDF', 'red'], import: ['XLS', 'green'],
  advice: ['AI', 'blue'], ask: ['?', 'green'],
};
const STATUS: Record<string, string> = { completed: 'Done', failed: 'Failed', awaiting_confirmation: 'Waiting for your OK', cancelled: 'Cancelled', processing: 'Working' };

export function AIPanel() {
  const { pathname } = useLocation();
  const convs = useQuery({ queryKey: ['ai', 'conversations'], queryFn: aiApi.conversations, staleTime: 15_000 });
  const ops = useQuery({ queryKey: ['ai', 'operations', 8], queryFn: () => aiApi.operations(undefined, 8), staleTime: 15_000 });

  return (
    <aside aria-label="AI Sathi conversations" className={s.panel}>
      <Link to={ROUTES.aiSathi} className={s.newConv}>
        <Icon name="plus" size={20} strokeWidth={2.5} />
        New conversation
      </Link>
      <Link to={ROUTES.aiDocuments} className={cx(s.conv, s.docsLink, pathname === ROUTES.aiDocuments && s.convActive)}>
        <span className={cx(s.tag, s.red)}>PDF</span>
        <span className={s.convText}><span className={s.convTitle}>Your documents</span><span className={s.convWhen}>Upload PDFs and ask about them</span></span>
      </Link>

      <div className={s.group}>
        <h2 className={s.heading}>RECENT CONVERSATIONS</h2>
        {convs.data?.items.length === 0 && <p className={s.opSub}>Your conversations will show here.</p>}
        {convs.isError && <p className={s.opSub}>Couldn’t load conversations.</p>}
        {convs.data?.items.slice(0, 8).map((c) => {
          const to = `/ai-sathi/c/${c.id}`;
          const [tag, tone] = c.mode === 'pdf' || c.topic === 'docs' ? ['PDF', 'red'] : c.mode === 'hybrid' ? ['PDF+', 'blue'] : TOPIC[c.topic] ?? ['?', 'green'];
          return (
            <Link key={c.id} to={to} className={cx(s.conv, pathname === to && s.convActive)}>
              <span className={cx(s.tag, s[tone])}>{tag}</span>
              <span className={s.convText}>
                <span className={s.convTitle}>{c.title}</span>
                <span className={s.convWhen}>{when(c.updatedAt)}</span>
              </span>
            </Link>
          );
        })}
      </div>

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
