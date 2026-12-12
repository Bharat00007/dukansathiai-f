import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ROUTES } from '@/constants/routes';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { erp } from '@/services/erpService';
import { cx } from '@/utils/format';
import { money, qty, shortMoney } from '@/utils/money';
import s from '../common/Screen.module.css';

/** What to order and what's coming, worked out from the shop's own sales history. */
export function StockAdvicePage() {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['advice'], queryFn: erp.advice });
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  if (q.isLoading) return <main className={s.main}><Loading /></main>;
  if (q.isError || !q.data) return <main className={s.main}><ErrorState error={q.error} onRetry={() => q.refetch()} /></main>;
  const a = q.data;
  const count = Object.values(picked).filter(Boolean).length;
  const max = Math.max(1, ...a.thisWeek.map((p) => p.value), ...a.expected.map((p) => p.value));
  const h = (v: number) => Math.round((v / max) * 180);
  const thisWeek = a.thisWeek.reduce((t, p) => t + p.value, 0);
  const change = thisWeek > 0 ? Math.round(((a.nextWeek - thisWeek) / thisWeek) * 100) : null;
  const order = a.reorder.filter((r) => picked[r.productId]);

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>What to order &amp; what's coming</h1><p>Based on your last {a.basedOnDays} days of sales.</p></div>
        <button type="button" className={cx(s.b, s.bBlue)} disabled={count === 0}
          onClick={() => navigate(ROUTES.aiPurchases, { state: { prompt: `Order list: ${order.map((r) => `${r.name} ${qty(r.suggest)} ${r.unit}`).join(', ')}` } })}>
          Order list · {count} items
        </button>
      </div>

      {!a.hasHistory ? (
        <Empty title="Not enough sales yet">Make bills for a week or two and AI Sathi will start predicting what you'll sell and what to order.</Empty>
      ) : (
        <div className={s.row}>
          <section className={cx(s.panel, s.grow2)}>
            <h2>Sales next week (expected)</h2>
            <div className={s.btns}>
              <span><span className={s.pill} style={{ background: 'var(--blue)', width: 14, height: 14, padding: 0 }} /> This week</span>
              <span><span className={s.pill} style={{ background: 'var(--orange-light)', border: '2px dashed var(--orange-text)', width: 14, height: 14, padding: 0 }} /> Expected</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 200 }}>
              {a.expected.map((p, i) => (
                <div key={p.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 4, width: '100%', height: 180 }}>
                    <div title={money(a.thisWeek[i]?.value ?? 0)} style={{ width: '38%', maxWidth: 26, borderRadius: '6px 6px 2px 2px', background: 'var(--blue)', height: h(a.thisWeek[i]?.value ?? 0) }} />
                    <div title={money(p.value)} style={{ width: '38%', maxWidth: 26, boxSizing: 'border-box', borderRadius: '6px 6px 2px 2px', background: 'var(--orange-light)', border: '2px dashed var(--orange-text)', height: h(p.value) }} />
                  </div>
                  <span className={s.note}>{p.label}</span>
                </div>
              ))}
            </div>
            <p>Expect about <strong>{money(a.nextWeek)}</strong> next week{change !== null ? ` — ${Math.abs(change)}% ${change >= 0 ? 'more' : 'less'} than this week.` : '.'}</p>
          </section>
          <section className={cx(s.panel, s.grow1)}>
            <span className={s.label}>This month forecast</span>
            <span className={s.value}>{shortMoney(a.monthForecast)}</span>
            <span className={s.note}>Expected sales</span>
            {a.bestSeller && <p><strong>Best seller:</strong> {a.bestSeller}</p>}
          </section>
        </div>
      )}

      <section className={s.panel}>
        <h2>Order now</h2>
        {a.reorder.length === 0 ? <p className={s.note}>Nothing is running low. 👍</p> : a.reorder.map((r) => {
          const on = Boolean(picked[r.productId]);
          return (
            <div key={r.productId} className={s.dl}>
              <div className={s.dlName}><div>{r.name} <span className={cx(s.pill, r.status === 'out' ? s.pRed : s.pOrange)}>{r.status === 'out' ? 'Finished' : `${qty(r.stock)} left`}</span></div><div>{r.why}</div></div>
              <button type="button" className={cx(s.b, on ? s.bGreen : s.bBlue)} aria-pressed={on} onClick={() => setPicked((o) => ({ ...o, [r.productId]: !on }))}>
                {on ? '✓ Added to order list' : `Add ${qty(r.suggest)} ${r.unit}`}
              </button>
            </div>
          );
        })}
      </section>

      <div className={s.row}>
        <section className={cx(s.panel, s.grow1)}>
          <h2>Selling fast</h2>
          {a.fast.length === 0 ? <p className={s.note}>Nothing stands out yet.</p> : a.fast.map((m) => (
            <div key={m.productId} className={s.line}><span>{m.name}</span><strong className={s.valueGreen}>▲ {m.changePct}%</strong></div>
          ))}
        </section>
        <section className={cx(s.panel, s.grow1)}>
          <h2>Slow – don't reorder yet</h2>
          {a.slow.length === 0 ? <p className={s.note}>Nothing stands out yet.</p> : a.slow.map((m) => (
            <div key={m.productId} className={s.dl}><div className={s.dlName}><div>{m.name} · {qty(m.stock)} left</div>{m.note && <div>{m.note}</div>}</div></div>
          ))}
        </section>
      </div>
    </main>
  );
}
