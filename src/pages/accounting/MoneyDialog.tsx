import { useRef, useState } from 'react';
import { useDebounced } from '@/hooks/useDebounced';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { form, Modal } from '@/components/ui/Modal';
import { useFieldErrors } from '@/components/ui/FieldError';
import { check } from '@/utils/validation';
import { ErrorBanner } from '@/components/ui/States';
import { newIdempotencyKey } from '@/api/client';
import { erp } from '@/services/erpService';
import type { MoneyInput, Party } from '@/types/erp';
import { cx } from '@/utils/format';
import { money } from '@/utils/money';

type Kind = MoneyInput['kind'];
const METHODS: [MoneyInput['method'], string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank'], ['other', 'Other']];

/** "+ Money received" and "− Money paid": udhaar collected, other income, supplier payments, running costs. */
export function MoneyDialog({ direction, onClose }: { direction: 'in' | 'out'; onClose: () => void }) {
  const qc = useQueryClient();
  const options: [Kind, string][] = direction === 'in' ? [['receipt', 'Customer paid udhaar'], ['income', 'Other money in']] : [['expense', 'Running cost (rent, salary…)'], ['supplier_payment', 'Paid a supplier']];
  const [kind, setKind] = useState<Kind>(options[0]![0]);
  const [party, setParty] = useState<Party | null>(null);
  const [q, setQ] = useState('');
  const [head, setHead] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<MoneyInput['method']>('cash');
  const [details, setDetails] = useState('');
  const [reference, setReference] = useState('');
  const key = useRef(newIdempotencyKey());

  const needsParty = kind === 'receipt' || kind === 'supplier_payment';
  const partyKind = kind === 'receipt' ? 'customer' : 'supplier';
  const dq = useDebounced(q.trim());
  const parties = useQuery({ queryKey: ['parties', partyKind, 'owes', dq], queryFn: ({ signal }) => erp.parties(partyKind, { q: dq, owes: !dq, limit: 8 }, signal), enabled: needsParty && !party });
  const heads = useQuery({ queryKey: ['accounts', kind], queryFn: () => erp.accounts(kind === 'income' ? 'income' : 'expense'), enabled: !needsParty });
  const fe = useFieldErrors<'party' | 'head' | 'amount' | 'reference' | 'details'>();
  const submit = () => {
    if (save.isPending) return;
    if (fe.run({
      party: needsParty && !party ? (kind === 'receipt' ? 'Choose the customer who paid.' : 'Choose the supplier you paid.') : '',
      head: kind === 'expense' && !head ? 'Choose what this money was for.' : '',
      amount: check.amount(amount),
      reference: reference.length > 60 ? 'Keep the reference under 60 characters.' : '',
      details: details.length > 200 ? 'Keep the details under 200 characters.' : '',
    })) save.mutate();
  };
  const save = useMutation({
    mutationFn: () => erp.recordMoney({ kind, amount: Math.round(Number(amount) * 100), method, partyId: party?.id, headId: head || undefined, details: details || undefined, reference: reference || undefined }, key.current),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });

  return (
    <Modal title={direction === 'in' ? '+ Money received' : '− Money paid'} onClose={onClose}>
      <div className={form.chips}>
        {options.map(([k, label]) => (
          <button key={k} type="button" className={cx(form.chip, kind === k && form.chipOn)} onClick={() => { setKind(k); setParty(null); setHead(''); fe.run({}); }}>{label}</button>
        ))}
      </div>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {needsParty && (party ? (
          <div className={form.note}>
            <strong>{party.name}</strong> · {kind === 'receipt' ? 'owes you' : 'you owe'} {money(party.outstanding)}
            <button type="button" className={form.chip} style={{ minHeight: 32, marginLeft: 8 }} onClick={() => setParty(null)}>Change</button>
          </div>
        ) : (
          <div className={form.field}>
            {kind === 'receipt' ? 'Which customer?' : 'Which supplier?'}
            <input className={form.input} placeholder="Type name or mobile" value={q} onChange={(e) => setQ(e.target.value)} {...fe.field('party')} />
            {fe.msg('party')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {parties.data?.items.map((p) => (
                <button key={p.id} type="button" className={form.chip} style={{ textAlign: 'left', borderRadius: 12 }} onClick={() => { setParty(p); fe.clear('party'); if (!amount && p.outstanding > 0) setAmount(String(p.outstanding / 100)); }}>
                  {p.name} <span className={form.hint}>· {money(p.outstanding)}</span>
                </button>
              ))}
              {parties.data?.items.length === 0 && <span className={form.hint}>{q ? 'No match.' : kind === 'receipt' ? 'No customer owes you money.' : 'You don’t owe any supplier.'}</span>}
            </div>
          </div>
        ))}
        {!needsParty && (
          <label className={form.field}>{kind === 'income' ? 'What was it?' : 'What was it for?'}
            <select className={form.select} value={head} onChange={(e) => { setHead(e.target.value); fe.clear('head'); }} {...fe.field('head')}>
              <option value="">{kind === 'income' ? 'Other income' : 'Choose…'}</option>
              {heads.data?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            {fe.msg('head')}
          </label>
        )}
        <div className={form.row}>
          <label className={form.field}>Amount (₹)<input className={form.input} type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => { setAmount(e.target.value); fe.clear('amount'); }} {...fe.field('amount')} />{fe.msg('amount')}</label>
          <label className={form.field}>Reference (optional)<input className={form.input} maxLength={60} value={reference} onChange={(e) => { setReference(e.target.value); fe.clear('reference'); }} placeholder="UPI ref, cheque no." {...fe.field('reference')} />{fe.msg('reference')}</label>
        </div>
        <div className={form.field}>Paid by
          <div className={form.chips}>{METHODS.map(([m, l]) => <button key={m} type="button" className={cx(form.chip, method === m && form.chipOn)} onClick={() => setMethod(m)}>{l}</button>)}</div>
        </div>
        <label className={form.field}>Details (optional)<input className={form.input} maxLength={200} value={details} onChange={(e) => { setDetails(e.target.value); fe.clear('details'); }} placeholder={kind === 'expense' ? 'e.g. December rent' : ''} {...fe.field('details')} />{fe.msg('details')}</label>
        <ErrorBanner error={save.error} />
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={save.isPending} aria-busy={save.isPending || undefined}>{save.isPending ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
