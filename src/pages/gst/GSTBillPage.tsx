import { useRef, useState } from 'react';
import { useDebounced } from '@/hooks/useDebounced';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { newIdempotencyKey } from '@/api/client';
import { form } from '@/components/ui/Modal';
import { ErrorBanner, Loading } from '@/components/ui/States';
import { CustomerPicker } from '@/pages/sales/BillingPage';
import { erp } from '@/services/erpService';
import { useAuthStore } from '@/stores/authStore';
import type { Party, PaymentMethod, ProductView } from '@/types/erp';
import { cx } from '@/utils/format';
import { money, qty } from '@/utils/money';
import s from '../common/Screen.module.css';

interface Line { p: ProductView; q: string; rate: string }
const PAYS: [PaymentMethod, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank Transfer'], ['credit', 'Udhaar']];

/** A GST tax invoice: price before GST, CGST+SGST or IGST worked out by the server. */
export function GSTBillPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gstin = useAuthStore((st) => st.business?.gstin);
  const [customer, setCustomer] = useState<Party | null>(null);
  const [picking, setPicking] = useState(false);
  const [other, setOther] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<PaymentMethod>('cash');
  const key = useRef(newIdempotencyKey());
  const states = useQuery({ queryKey: ['states'], queryFn: erp.states, staleTime: Infinity });
  const dq = useDebounced(q.trim());
  const found = useQuery({ queryKey: ['products', 'gst', dq], queryFn: ({ signal }) => erp.products({ q: dq, limit: 6, billing: true }, signal), enabled: dq.length > 0 });

  const input = {
    kind: 'gst' as const, customerId: customer?.id, placeOfSupply: other || undefined, discount: 0, paymentMethod: pay,
    items: lines.map((l) => ({ productId: l.p.id, quantity: Number(l.q) || 0, rate: l.rate ? Math.round(Number(l.rate) * 100) : undefined })),
  };
  const valid = lines.length > 0 && lines.every((l) => Number(l.q) > 0);
  const quoteInput = useDebounced(input, 250);
  const quote = useQuery({ queryKey: ['quote', quoteInput], queryFn: ({ signal }) => erp.quote(quoteInput, signal), enabled: valid, placeholderData: keepPreviousData, retry: false });
  const save = useMutation({
    mutationFn: () => erp.createSale({ ...input, idempotencyKey: key.current }),
    onSuccess: (sale) => { qc.invalidateQueries(); navigate(`/sales/invoice?id=${sale.id}`); },
  });

  const add = (p: ProductView) => { setLines((ls) => [...ls, { p, q: '1', rate: '' }]); setQ(''); key.current = newIdempotencyKey(); };
  const set = (i: number, k: 'q' | 'rate', v: string) => { setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l))); key.current = newIdempotencyKey(); };
  const items = quote.data?.items ?? [];

  return (
    <main className={s.main}>
      <div className={s.top}><div><h1>New GST Bill</h1><p>Tax invoice{gstin ? ` · GSTIN ${gstin}` : ''}</p></div></div>
      {!gstin && <div className={form.note}>Add your GSTIN in Business Profile to make GST bills. Without it, GST is not charged.</div>}
      <div className={s.row}>
        <section className={cx(s.panel, s.grow2)}>
          <div className={form.row}>
            <div className={form.field}>Bill to
              <button type="button" className={form.input} style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setPicking(true)}>
                {customer ? `${customer.name}${customer.gstin ? ` · ${customer.gstin}` : ''}` : 'Choose customer (or walk-in)'}
              </button>
            </div>
            <label className={form.field}>Place of supply
              <select className={form.select} value={other} onChange={(e) => setOther(e.target.value)}>
                <option value="">Same state as my shop (CGST + SGST)</option>
                {states.data?.items.map((st) => <option key={st.code} value={st.code}>{st.name} ({st.code})</option>)}
              </select>
            </label>
          </div>
          <label className={form.field}>Add item
            <input className={form.input} placeholder="Type product name" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          {found.isLoading && <Loading compact />}
          {q && <div className={form.chips}>{found.data?.items.map((p) => <button key={p.id} type="button" className={form.chip} onClick={() => add(p)}>{p.name} · {money(p.sellingPrice)}</button>)}</div>}
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Item</th><th>HSN</th><th className={s.r}>Qty</th><th className={s.r}>Rate before GST (₹)</th><th className={s.r}>GST</th><th className={s.r}>Amount</th><th /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 600 }}>{l.p.name}</td><td>{l.p.hsn ?? '—'}</td>
                    <td className={s.r}><input aria-label="Quantity" className={form.input} style={{ width: 80, minHeight: 40 }} type="number" inputMode="decimal" min="0" step="any" value={l.q} onChange={(e) => set(i, 'q', e.target.value)} /></td>
                    <td className={s.r}><input aria-label="Rate" className={form.input} style={{ width: 110, minHeight: 40 }} type="number" inputMode="decimal" min="0" step="0.01" placeholder={items[i] ? String(items[i].rate / 100) : ''} value={l.rate} onChange={(e) => set(i, 'rate', e.target.value)} /></td>
                    <td className={s.r}>{l.p.gstRate}%</td>
                    <td className={s.r}>{items[i] ? money(items[i].amount, true) : '…'}</td>
                    <td><button type="button" className={s.link} aria-label={`Remove ${l.p.name}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>
                ))}
                {lines.length === 0 && <tr><td colSpan={7} className={s.note}>Add items above. Rates start from your shelf price without GST; change them if needed.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <aside className={cx(s.panel, s.grow1)}>
          <h2>Bill total</h2>
          <div className={s.lines}>
            <div className={s.line}><span>Taxable amount</span><strong>{money(quote.data?.taxable ?? 0, true)}</strong></div>
            {quote.data?.intraState === false
              ? <div className={cx(s.line, s.lineSub)}><span>IGST</span><span>{money(quote.data.igst, true)}</span></div>
              : <>
                <div className={cx(s.line, s.lineSub)}><span>CGST</span><span>{money(quote.data?.cgst ?? 0, true)}</span></div>
                <div className={cx(s.line, s.lineSub)}><span>SGST</span><span>{money(quote.data?.sgst ?? 0, true)}</span></div>
              </>}
            {!!quote.data?.roundOff && <div className={cx(s.line, s.lineSub)}><span>Round off</span><span>{money(quote.data.roundOff, true)}</span></div>}
            <div className={cx(s.line, s.lineTotal, s.cOrange)}><span>Total</span><span>{money(quote.data?.total ?? 0)}</span></div>
          </div>
          {quote.data?.warnings.map((w) => <div key={w} className={s.note}>⚠ {w}</div>)}
          <div className={form.chips}>{PAYS.map(([k, l]) => <button key={k} type="button" className={cx(form.chip, pay === k && form.chipOn)} onClick={() => setPay(k)}>{l}</button>)}</div>
          <ErrorBanner error={quote.error ?? save.error} />
          <button type="button" className={cx(s.b, s.bOrange)} disabled={!valid || save.isPending || quote.isError || quote.isPlaceholderData || JSON.stringify(quoteInput) !== JSON.stringify(input) || (pay === 'credit' && !customer)} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : 'Save GST Bill'}
          </button>
          {pay === 'credit' && !customer && <span className={s.note}>Choose the customer for udhaar.</span>}
          {lines.length > 0 && <span className={s.note}>{lines.length} items · {qty(lines.reduce((a, l) => a + (Number(l.q) || 0), 0))} units</span>}
        </aside>
      </div>
      {picking && <CustomerPicker onClose={() => setPicking(false)} onPick={(c) => { setCustomer(c); setPicking(false); }} />}
    </main>
  );
}
