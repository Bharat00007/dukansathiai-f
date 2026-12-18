import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { aiApi, erp } from '@/services/erpService';
import type { OpSummary } from '@/types/erp';
import { cx } from '@/utils/format';
import { fmtLongDate, money, shortMoney, when } from '@/utils/money';
import s from './DashboardPage.module.css';

type Range = 'day' | 'week' | 'month';
const RANGES: [Range, string][] = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']];
const TAG_LABEL = { low: 'Low stock', restock: 'Restock', trend: 'Trend', pay: 'Payments', odd: 'Unusual', perf: 'Performance' } as const;
const STATUS_LABEL: Record<OpSummary['status'], string> = { awaiting_confirmation: 'Waiting for you', completed: 'Done', failed: 'Failed', cancelled: 'Cancelled', processing: 'Working' };
const TONE: Record<string, string | undefined> = { receivables: 'orange', payables: 'red', profit: 'green' };
const SUGGESTIONS: [string, string][] = [
  ['Import products from Excel', ROUTES.aiImport],
  ['Add a new product', ROUTES.aiSathi],
  ['Record a purchase', ROUTES.aiSathi],
  ['Who owes me money?', ROUTES.aiSathi],
  ['What was my profit last month?', ROUTES.aiSathi],
];

export const opLink = (o: OpSummary) =>
  o.kind.startsWith('import.') ? `/ai-sathi/import/${o.id}` : ROUTES.aiSathi;

export function DashboardPage() {
  const navigate = useNavigate();
  const dash = useQuery({ queryKey: ['dashboard'], queryFn: erp.dashboard, staleTime: 30_000 });
  const ops = useQuery({ queryKey: ['ai', 'operations', 4], queryFn: () => aiApi.operations(undefined, 4), staleTime: 30_000 });
  const [range, setRange] = useState<Range>('week');
  const [question, setQuestion] = useState('');

  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (question.trim()) navigate(ROUTES.aiSathi, { state: { prompt: question.trim() } });
  };

  if (dash.isLoading) return <main className={s.main}><Loading label="Loading your business numbers…" /></main>;
  if (dash.isError || !dash.data) return <main className={s.main}><ErrorState error={dash.error} onRetry={() => dash.refetch()} /></main>;
  const data = dash.data;
  const series = data.charts[range];
  const max = Math.max(1, ...series.points.map((p) => p.value));

  return (
    <main className={s.main}>
      <div className={s.head}>
        <div><p className={s.date}>{fmtLongDate(data.date)}</p><h1>Your business at a glance</h1></div>
        <Link to={ROUTES.sales} className={s.newSale}><Icon name="plus" strokeWidth={2.5} />New Sale</Link>
      </div>

      <section aria-labelledby="askai" className={s.ask}>
        <div className={s.askHead}>
          <span className={s.askIcon}><Icon name="sparkles" size={28} /></span>
          <div className={s.askTitle}><h2 id="askai">Ask AI Sathi anything about your business</h2><span>Type, speak, or drop an Excel, PDF or photo</span></div>
        </div>
        <form className={s.askBox} onSubmit={ask}>
          <label htmlFor="dashask" className="sr-only">Ask AI Sathi</label>
          <input id="dashask" type="text" placeholder="e.g. “Add 20 packets of Parle-G to stock” or “Who owes me money?”" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button type="button" aria-label="Upload a file" className={s.askTool} onClick={() => navigate(ROUTES.aiSathi, { state: { pickFile: true } })}><Icon name="paperclip" /></button>
          <button type="button" aria-label="Speak" className={s.askTool} onClick={() => navigate(ROUTES.aiSathi, { state: { listen: true } })}><Icon name="mic" /></button>
          <button type="submit" className={s.askBtn}>Ask</button>
        </form>
        <div className={s.chips}>
          {SUGGESTIONS.map(([label, to]) => <Link key={label} to={to} state={to === ROUTES.aiSathi && label.endsWith('?') ? { prompt: label } : undefined} className={s.chip}>{label}</Link>)}
        </div>
      </section>

      <section aria-label="Key numbers" className={s.kpis}>
        {data.kpis.map((k) => {
          const tone = TONE[k.key];
          return (
            <div key={k.key} className={cx(s.kpi, tone && s[tone])}>
              <span className={s.kpiLabel}>{k.label}</span>
              <span className={cx(s.kpiValue, money(k.value).length > 9 && s.kpiLong)}>{money(k.value)}</span>
              <span className={cx(s.kpiNote, k.trend !== undefined && (k.trend >= 0 ? s.noteGreen : s.noteRed))}>{k.note}</span>
            </div>
          );
        })}
      </section>

      <div className={s.row}>
        <section aria-labelledby="ins" className={s.insights}>
          <div className={s.sectionHead}>
            <h2 id="ins"><Icon name="sparkle" style={{ color: 'var(--blue-deep)' }} />AI Insights</h2>
            <span className={s.tapHint}>Tap one to ask AI Sathi</span>
          </div>
          {data.insights.length === 0 && (
            <p className={s.emptyNote}>
              {data.empty
                ? 'Add your products and make your first sale. Tips about low stock, udhaar and sales trends will show up here.'
                : 'Nothing needs your attention right now. Tips appear here when stock runs low, customers owe money or sales change.'}
            </p>
          )}
          {data.insights.map((i) => (
            <Link key={i.title} to={i.to} state={{ prompt: i.title }} className={s.insight}>
              <span className={cx(s.insightTag, s[`tag-${i.kind}`])}>{TAG_LABEL[i.kind]}</span>
              <span className={s.insightText}><strong>{i.title}</strong><br /><span>{i.detail}</span></span>
              <span className={s.askLink}>Ask →</span>
            </Link>
          ))}
        </section>

        <section aria-labelledby="sales" className={s.sales}>
          <div className={s.salesHead}>
            <div><h2 id="sales">Sales {series.label}</h2><span className={s.salesTotal}>Total {money(series.total)}</span></div>
            <div role="tablist" aria-label="Chart period" className={s.tabs}>
              {RANGES.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={range === k} className={cx(s.tab, range === k && s.tabOn)} onClick={() => setRange(k)}>{label}</button>
              ))}
            </div>
          </div>
          <div className={s.bars}>
            {series.points.map((p, idx) => (
              <div key={p.key} className={s.barCol}>
                <span className={s.barValue}>{shortMoney(p.value)}</span>
                <div className={cx(s.bar, idx === series.points.length - 1 && s.barLast)} style={{ height: Math.max(3, Math.round((p.value / max) * 170)) }} />
              </div>
            ))}
          </div>
          <div className={s.barLabels}>{series.points.map((p) => <span key={p.key}>{p.label}</span>)}</div>
          <Link to={ROUTES.aiSathi} state={{ prompt: 'Why did my sales change this week?' }} className={s.whyLink}>Ask AI Sathi why sales changed →</Link>
        </section>
      </div>

      <section aria-labelledby="ops" className={s.work}>
        <div className={s.workHead}><h2 id="ops">Recent work done by AI Sathi</h2><Link to={ROUTES.aiSathi}>Open AI Sathi</Link></div>
        {ops.isError && <ErrorState compact error={ops.error} onRetry={() => ops.refetch()} />}
        {ops.data && ops.data.items.length === 0 && (
          <p className={s.emptyNote}>Nothing yet. Ask AI Sathi to add a product, import your Excel list or record a purchase.</p>
        )}
        {ops.data?.items.map((w) => (
          <div key={w.id} className={s.workRow}>
            <span className={cx(s.status, s[`st-${w.status}`])}>{STATUS_LABEL[w.status]}</span>
            <span className={s.workText}>
              <strong>{w.summary}</strong>
              {w.status === 'failed' && w.failureReason ? `: ${w.failureReason}` : ` · ${when(w.createdAt)}`}
            </span>
            {w.status === 'awaiting_confirmation'
              ? <Link to={opLink(w)} className={s.review}>Review &amp; confirm</Link>
              : <Link to={opLink(w)} className={s.view}>View</Link>}
          </div>
        ))}
      </section>
    </main>
  );
}
