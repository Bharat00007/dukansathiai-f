import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { erp } from '@/services/erpService';
import { cx } from '@/utils/format';
import { fmtDate, fmtDateTime, isoDay, money } from '@/utils/money';
import s from '../common/Screen.module.css';
import { MoneyDialog } from './MoneyDialog';

type Range = 'today' | 'week' | 'month' | 'last_month';
const RANGES: [Range, string][] = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['last_month', 'Last month']];

function rangeDates(r: Range): { from: string; to: string } {
  const now = new Date();
  const d = (x: Date) => isoDay(x);
  if (r === 'today') return { from: d(now), to: d(now) };
  if (r === 'week') return { from: d(new Date(now.getTime() - 6 * 86400000)), to: d(now) };
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const first = new Date(ist.getFullYear(), ist.getMonth() - (r === 'last_month' ? 1 : 0), 1);
  const last = r === 'last_month' ? new Date(ist.getFullYear(), ist.getMonth(), 0) : ist;
  const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return { from: f(first), to: f(last) };
}

/** The khata: every rupee in and out of the cash drawer and bank, with running balance. */
export function LedgerPage() {
  const [range, setRange] = useState<Range>('month');
  const [account, setAccount] = useState('');
  const [dialog, setDialog] = useState<'in' | 'out' | null>(null);
  const dates = rangeDates(range);
  const accounts = useQuery({ queryKey: ['accounts', 'cash,bank'], queryFn: () => erp.accounts('cash,bank') });
  const led = useQuery({ queryKey: ['ledger', range, account], queryFn: ({ signal }) => erp.ledger({ ...dates, accountId: account || undefined }, signal) });
  const pdf = useMutation({ mutationFn: (format: 'pdf' | 'xlsx') => erp.downloadReport('ledger', format, dates) });

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>Ledger</h1><p>Every rupee that came in and went out</p></div>
        <div className={s.btns}>
          <button type="button" className={cx(s.b, s.bGreen)} onClick={() => setDialog('in')}>+ Money received</button>
          <button type="button" className={cx(s.b, s.bOrange)} onClick={() => setDialog('out')}>− Money paid</button>
        </div>
      </div>

      <div className={s.top}>
        <div role="tablist" aria-label="Period" className={s.tabs}>
          {RANGES.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={range === k} className={cx(s.tab, range === k && s.tabOn)} onClick={() => setRange(k)}>{l}</button>)}
        </div>
        <select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value)} className={s.small} style={{ minHeight: 52 }}>
          <option value="">Cash + all banks</option>
          {accounts.data?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {led.isLoading && <Loading />}
      {led.isError && <ErrorState error={led.error} onRetry={() => led.refetch()} />}
      {led.data && (
        <>
          <div className={s.cards}>
            <div className={s.card}><span className={s.label}>Opening balance</span><span className={s.value}>{money(led.data.opening)}</span><span className={s.note}>on {fmtDate(led.data.from)}</span></div>
            <div className={cx(s.card, s.cGreen)}><span className={s.label}>Money in</span><span className={cx(s.value, s.valueGreen)}>{money(led.data.in)}</span><span className={s.note}>sales, udhaar collected, other</span></div>
            <div className={cx(s.card, s.cRed)}><span className={s.label}>Money out</span><span className={cx(s.value, s.valueRed)}>{money(led.data.out)}</span><span className={s.note}>suppliers, rent, salary, other</span></div>
            <div className={cx(s.card, s.cBlue)}><span className={s.label}>Closing balance</span><span className={s.value}>{money(led.data.closing)}</span><span className={s.note}>cash in drawer + bank</span></div>
          </div>
          <section className={s.panel}>
            <div className={s.panelHead}>
              <h2>Entries</h2>
              <div className={s.btns}>
                <button type="button" className={s.small} onClick={() => pdf.mutate('pdf')}>Download PDF</button>
                <button type="button" className={s.small} onClick={() => pdf.mutate('xlsx')}>Excel</button>
              </div>
            </div>
            <ErrorBanner error={pdf.error} />
            {led.data.rows.length === 0 ? (
              <Empty compact title="No entries in this period">Sales paid in cash or UPI, udhaar payments and expenses show up here.</Empty>
            ) : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead><tr><th>Date</th><th>Details</th><th>Via</th><th className={s.r}>In</th><th className={s.r}>Out</th><th className={s.r}>Balance</th></tr></thead>
                  <tbody>
                    {led.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{fmtDateTime(r.date)}</td><td style={{ fontWeight: 600 }}>{r.details}</td><td>{r.via}</td>
                        <td className={cx(s.r, s.in)}>{r.in ? `+ ${money(r.in)}` : ''}</td>
                        <td className={cx(s.r, s.out)}>{r.out ? `− ${money(r.out)}` : ''}</td>
                        <td className={s.r}>{money(r.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {dialog && <MoneyDialog direction={dialog} onClose={() => setDialog(null)} />}
    </main>
  );
}
