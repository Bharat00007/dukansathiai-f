import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { form, Modal } from '@/components/ui/Modal';
import { useFieldErrors } from '@/components/ui/FieldError';
import { check } from '@/utils/validation';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { erp } from '@/services/erpService';
import { cx } from '@/utils/format';
import { fmtDateTime, money, when } from '@/utils/money';
import s from '../common/Screen.module.css';
import { MoneyDialog } from './MoneyDialog';

type Tab = '' | 'cash' | 'bank';

/** How much money do I have: cash in the drawer and in each bank account. */
export function CashBankPage() {
  const [tab, setTab] = useState<Tab>('');
  const [dialog, setDialog] = useState<'move' | 'bank' | 'in' | 'out' | null>(null);
  const sum = useQuery({ queryKey: ['cash-bank'], queryFn: erp.cashBank });
  const txns = useQuery({ queryKey: ['cash-bank', 'txns', tab], queryFn: () => erp.moneyTxns(tab || undefined, 30) });

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>Cash &amp; Bank</h1><p>{sum.data ? `Updated ${when(sum.data.updatedAt)}` : 'Your money in the drawer and in the bank'}</p></div>
        <div className={s.btns}>
          <button type="button" className={cx(s.b, s.bBlue)} onClick={() => setDialog('move')}>⇄ Move money</button>
          <button type="button" className={cx(s.b, s.bGreen)} onClick={() => setDialog('in')}>+ Money in</button>
          <button type="button" className={cx(s.b, s.bOrange)} onClick={() => setDialog('out')}>− Money out</button>
        </div>
      </div>
      {sum.isLoading && <Loading />}
      {sum.isError && <ErrorState error={sum.error} onRetry={() => sum.refetch()} />}
      {sum.data && (
        <>
          <div className={s.cards}>
            <div className={cx(s.card, s.cBlue)}><span className={s.label}>Total money</span><span className={s.value}>{money(sum.data.total)}</span><span className={s.note}>cash + all banks</span></div>
            {sum.data.accounts.map((a) => (
              <div key={a.id} className={s.card}>
                <span className={s.label}>{a.role === 'cash' ? '💵 ' : '🏦 '}{a.name}{a.accountNo4 ? ` ••${a.accountNo4}` : ''}</span>
                <span className={s.value}>{money(a.balance)}</span>
                <span className={s.note}>{a.bankName || (a.role === 'cash' ? 'Cash in drawer' : 'Bank')}</span>
              </div>
            ))}
          </div>
          <div className={s.cards}>
            <div className={cx(s.card, s.cGreen)}><span className={s.label}>Received today</span><span className={cx(s.value, s.valueGreen)}>{money(sum.data.receivedToday)}</span></div>
            <div className={cx(s.card, s.cRed)}><span className={s.label}>Paid today</span><span className={cx(s.value, s.valueRed)}>{money(sum.data.paidToday)}</span></div>
            <div className={s.card}><span className={s.label}>Deposited to bank this month</span><span className={s.value}>{money(sum.data.depositedMonth)}</span>
              <button type="button" className={s.link} onClick={() => setDialog('bank')}>+ Add a bank account</button></div>
          </div>
        </>
      )}
      <section className={s.panel}>
        <div className={s.panelHead}>
          <h2>Recent transactions</h2>
          <div role="tablist" aria-label="Account" className={s.tabs}>
            {([['', 'All'], ['cash', 'Cash'], ['bank', 'Bank']] as [Tab, string][]).map(([k, l]) => (
              <button key={l} type="button" role="tab" aria-selected={tab === k} className={cx(s.tab, tab === k && s.tabOn)} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
        </div>
        {txns.isLoading && <Loading compact />}
        {txns.isError && <ErrorState compact error={txns.error} onRetry={() => txns.refetch()} />}
        {txns.data?.items.length === 0 && <Empty compact title="No money movements yet">Cash and UPI sales, payments and deposits show up here.</Empty>}
        {!!txns.data?.items.length && (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>When</th><th>Details</th><th>Account</th><th>How</th><th className={s.r}>Amount</th></tr></thead>
              <tbody>
                {txns.data.items.map((t, i) => (
                  <tr key={`${t.id}${i}`}>
                    <td>{fmtDateTime(t.date)}</td><td style={{ fontWeight: 600 }}>{t.details}</td><td>{t.accountName}</td><td>{t.method || '—'}</td>
                    <td className={cx(s.r, t.amount >= 0 ? s.in : s.out)}>{t.amount >= 0 ? '+ ' : '− '}{money(Math.abs(t.amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {dialog === 'move' && <MoveDialog onClose={() => setDialog(null)} />}
      {dialog === 'bank' && <BankDialog onClose={() => setDialog(null)} />}
      {(dialog === 'in' || dialog === 'out') && <MoneyDialog direction={dialog} onClose={() => setDialog(null)} />}
    </main>
  );
}

function MoveDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const accs = useQuery({ queryKey: ['accounts', 'cash,bank'], queryFn: () => erp.accounts('cash,bank') });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState('');
  const items = accs.data?.items ?? [];
  const fromId = from || items.find((a) => a.role === 'cash')?.id || '';
  const toId = to || items.find((a) => a.role === 'bank')?.id || '';
  const fe = useFieldErrors<'to' | 'amount' | 'details'>();
  const submit = () => {
    if (save.isPending) return;
    if (fe.run({
      to: !fromId || !toId ? 'Add a bank account first.' : fromId === toId ? 'Choose two different accounts.' : '',
      amount: check.amount(amount), details: details.length > 200 ? 'Keep the details under 200 characters.' : '',
    })) save.mutate();
  };
  const save = useMutation({
    mutationFn: () => erp.transfer({ fromAccountId: fromId, toAccountId: toId, amount: Math.round(Number(amount) * 100), details: details || undefined }),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  return (
    <Modal title="Move money" onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className={form.row}>
          <label className={form.field}>From<select className={form.select} value={fromId} onChange={(e) => setFrom(e.target.value)}>{items.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(a.balance)}</option>)}</select></label>
          <label className={form.field}>To<select className={form.select} value={toId} onChange={(e) => { setTo(e.target.value); fe.clear('to'); }} {...fe.field('to')}>{items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>{fe.msg('to')}</label>
        </div>
        <label className={form.field}>Amount (₹)<input className={form.input} type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => { setAmount(e.target.value); fe.clear('amount'); }} {...fe.field('amount')} />{fe.msg('amount')}</label>
        <label className={form.field}>Details (optional)<input className={form.input} maxLength={200} value={details} onChange={(e) => { setDetails(e.target.value); fe.clear('details'); }} placeholder="e.g. deposited today’s cash" {...fe.field('details')} />{fe.msg('details')}</label>
        <ErrorBanner error={save.error} />
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={save.isPending} aria-busy={save.isPending || undefined}>{save.isPending ? 'Moving…' : 'Move'}</button>
        </div>
      </form>
    </Modal>
  );
}

function BankDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [last4, setLast4] = useState('');
  const [opening, setOpening] = useState('');
  const fe = useFieldErrors<'name' | 'bank' | 'last4' | 'opening'>();
  const submit = () => {
    if (save.isPending) return;
    if (fe.run({
      name: check.text(name, 'a name for the account', 2, 80), bank: bank.length > 60 ? 'The bank name is too long.' : '',
      last4: last4 && !/^\d{4}$/.test(last4) ? 'Enter exactly the last 4 digits.' : '',
      opening: check.amount(opening, { required: false, allowZero: true, label: 'the balance' }),
    })) save.mutate();
  };
  const save = useMutation({
    mutationFn: () => erp.createAccount({ name, kind: 'bank', bankName: bank || undefined, accountNo4: last4 || undefined, opening: Math.round((Number(opening) || 0) * 100) }),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  return (
    <Modal title="Add a bank account" onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label className={form.field}>Name<input className={form.input} required maxLength={80} value={name} onChange={(e) => { setName(e.target.value); fe.clear('name'); }} placeholder="e.g. SBI Current A/c" {...fe.field('name')} />{fe.msg('name')}</label>
        <div className={form.row}>
          <label className={form.field}>Bank<input className={form.input} maxLength={60} value={bank} onChange={(e) => { setBank(e.target.value); fe.clear('bank'); }} {...fe.field('bank')} />{fe.msg('bank')}</label>
          <label className={form.field}>Last 4 digits<input className={form.input} inputMode="numeric" maxLength={4} value={last4} onChange={(e) => { setLast4(e.target.value); fe.clear('last4'); }} {...fe.field('last4')} />{fe.msg('last4')}</label>
        </div>
        <label className={form.field}>Balance today (₹)<input className={form.input} type="number" inputMode="decimal" min="0" step="0.01" value={opening} onChange={(e) => { setOpening(e.target.value); fe.clear('opening'); }} {...fe.field('opening')} />{fe.msg('opening')}</label>
        <p className={form.hint}>Only the last 4 digits are saved — never the full account number.</p>
        <ErrorBanner error={save.error} />
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={save.isPending} aria-busy={save.isPending || undefined}>{save.isPending ? 'Adding…' : 'Add account'}</button>
        </div>
      </form>
    </Modal>
  );
}
