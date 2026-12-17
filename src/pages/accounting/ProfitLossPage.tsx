import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { erp } from '@/services/erpService';
import { cx } from '@/utils/format';
import { fmtDate, money, shortMoney } from '@/utils/money';
import s from '../common/Screen.module.css';

type Period = 'month' | 'last_month' | 'year';
const PERIODS: [Period, string][] = [['month', 'This month'], ['last_month', 'Last month'], ['year', 'This year']];

/** Did I make money? Sales − stock bought − running costs, straight from the books. */
export function ProfitLossPage() {
  const [period, setPeriod] = useState<Period>('month');
  const pl = useQuery({ queryKey: ['pl', period], queryFn: () => erp.profitLoss(period) });
  const dl = useMutation({ mutationFn: (f: 'pdf' | 'xlsx') => erp.downloadReport('sales', f, { period }) });

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>Profit &amp; Loss</h1><p>Did my shop make money?</p></div>
        <div role="tablist" aria-label="Period" className={s.tabs}>
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} className={cx(s.tab, period === k && s.tabOn)} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
      </div>
      {pl.isLoading && <Loading />}
      {pl.isError && <ErrorState error={pl.error} onRetry={() => pl.refetch()} />}
      {pl.data && (() => {
        const c = pl.data.current;
        const p = pl.data.previous;
        const diff = c.net - p.net;
        const max = Math.max(1, ...pl.data.months.map((m) => Math.abs(m.value)));
        const to = new Date(new Date(c.to).getTime() - 1).toISOString();
        return (
          <>
            <div className={s.cards}>
              <div className={cx(s.card, c.net >= 0 ? s.cGreen : s.cRed)}>
                <span className={s.label}>{c.net >= 0 ? 'Profit' : 'Loss'} · {fmtDate(c.from)} – {fmtDate(to)}</span>
                <span className={cx(s.value, c.net >= 0 ? s.valueGreen : s.valueRed)}>{money(c.net)}</span>
                <span className={s.note}>{p.sales || p.purchases || p.expenseTotal ? `${diff >= 0 ? '▲' : '▼'} ${money(Math.abs(diff))} compared with the period before` : 'Nothing to compare with yet'}</span>
              </div>
              <div className={s.card}><span className={s.label}>Sales (before GST)</span><span className={s.value}>{money(c.sales)}</span><span className={s.note}>GST you collect is not your income</span></div>
              <div className={s.card}><span className={s.label}>Running costs</span><span className={s.value}>{money(c.expenseTotal)}</span><span className={s.note}>rent, salary, electricity…</span></div>
            </div>
            <div className={s.row}>
              <section className={cx(s.panel, s.grow2)} aria-labelledby="calc">
                <h2 id="calc">How it’s worked out</h2>
                <div className={s.lines}>
                  <div className={s.line}><span>Total sales</span><strong>{money(c.sales)}</strong></div>
                  <div className={s.line}><span>− Total purchases (stock bought)</span><strong>{money(c.purchases)}</strong></div>
                  <div className={s.line} style={{ fontWeight: 700 }}><span>= Gross profit</span><strong>{money(c.gross)}</strong></div>
                  <div className={s.line}><span>− Running costs (operating expenses)</span><strong>{money(c.expenseTotal)}</strong></div>
                  {c.expenses.map((e) => <div key={e.name} className={cx(s.line, s.lineSub)}><span>{e.name}</span><span>{money(e.amount)}</span></div>)}
                  {c.otherIncome !== 0 && <div className={s.line}><span>+ Other income</span><strong>{money(c.otherIncome)}</strong></div>}
                  <div className={cx(s.line, s.lineTotal, c.net >= 0 ? s.cGreen : s.cRed)}><span>= Net {c.net >= 0 ? 'profit' : 'loss'}</span><span>{money(c.net)}</span></div>
                </div>
                {c.sales === 0 && c.purchases === 0 && <p className={s.note}>No sales or purchases in this period yet. <Link to={ROUTES.sales}>Make a sale →</Link></p>}
              </section>
              <section className={cx(s.panel, s.grow1)} aria-labelledby="six">
                <h2 id="six">Profit, last 6 months</h2>
                <div className={s.bars}>
                  {pl.data.months.map((m) => (
                    <div key={m.key} className={s.barCol}>
                      <span className={s.barVal}>{shortMoney(m.value)}</span>
                      <div className={cx(s.bar, m.value < 0 && s.barNeg)} style={{ height: Math.max(3, (Math.abs(m.value) / max) * 160) }} />
                      <span className={s.barLbl}>{m.label}</span>
                    </div>
                  ))}
                </div>
                <div className={s.btns}>
                  <button type="button" className={s.small} onClick={() => dl.mutate('pdf')}>Download sales PDF</button>
                  <Link to={ROUTES.aiSathi} state={{ prompt: 'Why did my profit change this month?' }} className={s.small} style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Ask AI Sathi why</Link>
                </div>
                <ErrorBanner error={dl.error} />
              </section>
            </div>
          </>
        );
      })()}
    </main>
  );
}
