import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { form } from '@/components/ui/Modal';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { erp } from '@/services/erpService';
import { cx } from '@/utils/format';
import { fmtLongDate, money, shortMoney } from '@/utils/money';
import s from '../common/Screen.module.css';

const SLABS = [0, 5, 18, 40];

/** GST summary for a month: collected on bills, paid on purchases, what to pay. */
export function GSTPage() {
  const [month, setMonth] = useState<string | undefined>();
  const g = useQuery({ queryKey: ['gst', month], queryFn: () => erp.gst(month) });
  const dl = useMutation({ mutationFn: (f: 'pdf' | 'xlsx') => erp.downloadReport('gst', f, { month: g.data?.month }) });

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>GST Summary</h1><p>{g.data?.gstin ? `GSTIN ${g.data.gstin}` : 'Your GST for the month'}</p></div>
        <div className={s.btns}>
          <Link to={ROUTES.gstBill} className={cx(s.b, s.bOrange)}>+ New GST Bill</Link>
        </div>
      </div>
      {g.isLoading && <Loading />}
      {g.isError && <ErrorState error={g.error} onRetry={() => g.refetch()} />}
      {g.data && (() => {
        const d = g.data;
        const max = Math.max(1, ...d.months.flatMap((m) => [m.collected, m.paid]));
        return (
          <>
            {!d.registered && (
              <div className={form.note}>GST bills are off because no GSTIN is saved. Counter bills still work. <Link to={ROUTES.businessProfile}>Add your GSTIN in Business Profile →</Link></div>
            )}
            <div role="tablist" aria-label="Month" className={s.tabs}>
              {d.months.map((m) => (
                <button key={m.key} type="button" role="tab" aria-selected={d.month === m.key} className={cx(s.tab, d.month === m.key && s.tabOn)} onClick={() => setMonth(m.key)}>{m.label}</button>
              ))}
            </div>
            <div className={s.cards}>
              <div className={s.card}><span className={s.label}>GST collected on sales</span><span className={s.value}>{money(d.outputTax)}</span><span className={s.note}>on sales of {money(d.taxableSales)} before GST</span></div>
              <div className={s.card}><span className={s.label}>GST paid on purchases</span><span className={s.value}>{money(d.inputTax)}</span><span className={s.note}>you can take this back (input credit)</span></div>
              <div className={cx(s.card, d.netPayable > 0 ? s.cOrange : s.cGreen)}>
                <span className={s.label}>{d.netPayable >= 0 ? 'GST to pay' : 'Credit carried forward'}</span>
                <span className={s.value}>{money(Math.abs(d.netPayable))}</span>
                <span className={s.note}>GSTR-3B due {fmtLongDate(d.dueDate)}{d.daysLeft >= 0 ? ` · ${d.daysLeft} days left` : ''}</span>
              </div>
            </div>
            <div className={s.row}>
              <section className={cx(s.panel, s.grow2)}>
                <h2>Collected vs paid, last 6 months</h2>
                <div className={s.bars}>
                  {d.months.map((m) => (
                    <div key={m.key} className={s.barCol}>
                      <span className={s.barVal}>{shortMoney(m.net)}</span>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', width: '100%', justifyContent: 'center', height: '100%' }}>
                        <div className={s.bar} style={{ height: Math.max(3, (m.collected / max) * 150), maxWidth: 24 }} title={`Collected ${money(m.collected)}`} />
                        <div className={cx(s.bar, s.barPaid)} style={{ height: Math.max(3, (m.paid / max) * 150), maxWidth: 24 }} title={`Paid ${money(m.paid)}`} />
                      </div>
                      <span className={s.barLbl}>{m.label}</span>
                    </div>
                  ))}
                </div>
                <p className={s.note}><span className={cx(s.pill, s.pBlue)}>Blue</span> collected on sales · <span className={cx(s.pill, s.pOrange)}>Orange</span> paid on purchases</p>
                <h2 style={{ marginTop: 8 }}>By GST rate</h2>
                {d.rates.length === 0 ? <Empty compact title="No GST bills this month" /> : (
                  <div className={s.tableWrap}>
                    <table className={s.table}>
                      <thead><tr><th>On</th><th>Rate</th><th className={s.r}>Before GST</th><th className={s.r}>CGST</th><th className={s.r}>SGST</th><th className={s.r}>IGST</th></tr></thead>
                      <tbody>
                        {d.rates.map((r) => (
                          <tr key={`${r.purchase}${r.rate}`}><td>{r.purchase ? 'Purchases' : 'Sales'}</td><td>{r.rate}%</td><td className={s.r}>{money(r.taxable)}</td>
                            <td className={s.r}>{money(r.cgst, true)}</td><td className={s.r}>{money(r.sgst, true)}</td><td className={s.r}>{money(r.igst, true)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className={s.note}>{d.b2bInvoices} GST invoices to registered businesses · {d.b2cBills} bills to consumers</p>
                <div className={s.btns}>
                  <button type="button" className={s.small} onClick={() => dl.mutate('pdf')}>Download for your CA (PDF)</button>
                  <button type="button" className={s.small} onClick={() => dl.mutate('xlsx')}>Excel</button>
                </div>
                <ErrorBanner error={dl.error} />
              </section>
              <Calculator />
            </div>
          </>
        );
      })()}
    </main>
  );
}

/** Quick GST calculator: add GST to a price, or find the GST inside a price. Nothing is saved. */
function Calculator() {
  const [amount, setAmount] = useState('1000');
  const [rate, setRate] = useState(18);
  const [inclusive, setInclusive] = useState(false);
  const a = Math.round((Number(amount) || 0) * 100);
  const base = inclusive ? Math.round((a * 100) / (100 + rate)) : a;
  const tax = inclusive ? a - base : Math.round((a * rate) / 100);
  return (
    <section className={cx(s.panel, s.grow1)} aria-labelledby="calc">
      <h2 id="calc">GST calculator</h2>
      <label className={form.field}>Amount (₹)<input className={form.input} type="number" inputMode="decimal" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <div className={form.chips}>{SLABS.map((r) => <button key={r} type="button" className={cx(form.chip, rate === r && form.chipOn)} onClick={() => setRate(r)}>{r}%</button>)}</div>
      <div className={form.chips}>
        <button type="button" className={cx(form.chip, !inclusive && form.chipOn)} onClick={() => setInclusive(false)}>Add GST</button>
        <button type="button" className={cx(form.chip, inclusive && form.chipOn)} onClick={() => setInclusive(true)}>GST is included</button>
      </div>
      <div className={s.lines}>
        <div className={s.line}><span>Before GST</span><strong>{money(base, true)}</strong></div>
        <div className={cx(s.line, s.lineSub)}><span>CGST {rate / 2}%</span><span>{money(Math.floor(tax / 2), true)}</span></div>
        <div className={cx(s.line, s.lineSub)}><span>SGST {rate / 2}%</span><span>{money(tax - Math.floor(tax / 2), true)}</span></div>
        <div className={cx(s.line, s.lineTotal, s.cBlue)}><span>Total</span><span>{money(base + tax, true)}</span></div>
      </div>
    </section>
  );
}
