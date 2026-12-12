import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { erp } from '@/services/erpService';
import type { Share } from '@/types/erp';
import { cx } from '@/utils/format';
import { fmtDate, money } from '@/utils/money';
import s from '../common/Screen.module.css';

type Period = 'week' | 'month' | 'last_month' | 'year';
const PERIODS: [Period, string][] = [['week', 'Last 7 days'], ['month', 'This month'], ['last_month', 'Last month'], ['year', 'This year']];
const DOWNLOADS: [string, string, string][] = [
  ['sales', 'Sales report', 'Every bill with GST, discount and payment'],
  ['purchases', 'Purchase report', 'Stock bought from suppliers'],
  ['stock', 'Stock report', 'What is in the shop now and its value'],
  ['udhaar', 'Udhaar report', 'Who owes you money and since when'],
  ['gst', 'GST report', 'For your CA, this month'],
];

/** How is my business doing? Totals, categories, payment modes, top products and downloads. */
export function ReportsPage() {
  const [period, setPeriod] = useState<Period>('month');
  const r = useQuery({ queryKey: ['report', period], queryFn: () => erp.report({ period }) });
  const dl = useMutation({ mutationFn: ([kind, f]: [string, 'pdf' | 'xlsx']) => erp.downloadReport(kind, f, kind === 'gst' ? {} : { period }) });

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>Reports</h1><p>How is my business doing?{r.data ? ` · ${fmtDate(r.data.from)} – ${fmtDate(new Date(new Date(r.data.to).getTime() - 1).toISOString())}` : ''}</p></div>
        <div role="tablist" aria-label="Period" className={s.tabs}>
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} className={cx(s.tab, period === k && s.tabOn)} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
      </div>
      {r.isLoading && <Loading />}
      {r.isError && <ErrorState error={r.error} onRetry={() => r.refetch()} />}
      {r.data && (
        <>
          <div className={s.cards}>
            <div className={s.card}><span className={s.label}>Total sales</span><span className={s.value}>{money(r.data.sales)}</span>
              <span className={s.note}>{r.data.changePct === null ? 'No sales in the period before' : `${r.data.changePct >= 0 ? '▲' : '▼'} ${Math.abs(r.data.changePct)}% vs the period before`}</span></div>
            <div className={s.card}><span className={s.label}>Total purchases</span><span className={s.value}>{money(r.data.purchases)}</span><span className={s.note}>Stock bought</span></div>
            <div className={cx(s.card, r.data.profit >= 0 ? s.cGreen : s.cRed)}><span className={s.label}>Profit</span><span className={cx(s.value, r.data.profit >= 0 ? s.valueGreen : s.valueRed)}>{money(r.data.profit)}</span><span className={s.note}>After stock bought and expenses</span></div>
            <div className={s.card}><span className={s.label}>Bills made</span><span className={s.value}>{r.data.bills}</span><span className={s.note}>Average bill {money(r.data.avgBill)}</span></div>
          </div>
          {r.data.bills === 0 ? <Empty title="No sales in this period">Make bills on the Sales &amp; Billing screen and your reports fill in automatically.</Empty> : (
            <div className={s.row}>
              <section className={cx(s.panel, s.grow1)}><h2>Sales by category</h2><Shares items={r.data.categories} /></section>
              <section className={cx(s.panel, s.grow1)}>
                <h2>How customers paid</h2><Shares items={r.data.paymentModes} />
                {r.data.paymentModes[0] && <p className={s.note}>Most customers paid by {r.data.paymentModes[0].name} ({r.data.paymentModes[0].percent}%).</p>}
              </section>
              <section className={cx(s.panel, s.grow1)}>
                <h2>Top 5 products</h2>
                <div className={s.lines}>
                  {r.data.topProducts.map((p, i) => <div key={p.name} className={s.line}><span>{i + 1}. {p.name}</span><strong>{money(p.amount)}</strong></div>)}
                </div>
              </section>
            </div>
          )}
        </>
      )}
      <section className={s.panel}>
        <h2>Download a report</h2>
        {DOWNLOADS.map(([k, n, d]) => (
          <div key={k} className={s.dl}>
            <div className={s.dlName}><div>{n}</div><div>{d}</div></div>
            <button type="button" className={s.small} disabled={dl.isPending} onClick={() => dl.mutate([k, 'pdf'])}>PDF</button>
            <button type="button" className={s.small} disabled={dl.isPending} onClick={() => dl.mutate([k, 'xlsx'])}>Excel</button>
          </div>
        ))}
        <ErrorBanner error={dl.error} />
      </section>
    </main>
  );
}

function Shares({ items }: { items: Share[] }) {
  if (items.length === 0) return <p className={s.note}>Nothing yet.</p>;
  return (
    <>
      {items.map((c) => (
        <div key={c.name} className={s.share}>
          <div className={s.shareHead}><span>{c.name}</span><strong>{c.percent}% · {money(c.amount)}</strong></div>
          <div className={s.track}><div className={s.fill} style={{ width: `${c.percent}%` }} /></div>
        </div>
      ))}
    </>
  );
}
