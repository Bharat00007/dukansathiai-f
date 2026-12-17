import { useEffect, useMemo, useRef, useState } from 'react';
import { useDebounced } from '@/hooks/useDebounced';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { form, Modal } from '@/components/ui/Modal';
import { useFieldErrors } from '@/components/ui/FieldError';
import { check } from '@/utils/validation';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { newIdempotencyKey } from '@/api/client';
import { erp } from '@/services/erpService';
import type { Party, PaymentMethod, ProductView } from '@/types/erp';
import { cx } from '@/utils/format';
import { money, qty } from '@/utils/money';
import s from './BillingPage.module.css';

const PAYS: [PaymentMethod, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank Transfer'], ['other', 'Other'], ['credit', 'Udhaar (pay later)']];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

interface Line { p: ProductView; q: number }

/** Touch phones: no keyboard popping up on its own when the screen opens. */
const TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export function BillingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [limit, setLimit] = useState(60);
  const [cart, setCart] = useState<Record<string, Line>>({});
  const [discount, setDiscount] = useState('');
  const [pay, setPay] = useState<PaymentMethod>('cash');
  const [customer, setCustomer] = useState<Party | null>(null);
  const [picking, setPicking] = useState(false);
  const key = useRef(newIdempotencyKey());

  const dq = useDebounced(q.trim());
  const cats = useQuery({ queryKey: ['categories'], queryFn: erp.categories, staleTime: 60_000 });
  const prods = useQuery({
    queryKey: ['products', 'billing', dq, cat, limit],
    queryFn: ({ signal }) => erp.products({ q: dq, category: cat === 'All' ? undefined : cat, billing: true, limit }, signal),
    placeholderData: keepPreviousData,
  });

  const lines = Object.values(cart);
  const discPaise = Math.round((Number(discount) || 0) * 100);
  const input = { items: lines.map((l) => ({ productId: l.p.id, quantity: l.q })), discount: discPaise, paymentMethod: pay, customerId: customer?.id };
  const quoteInput = useDebounced(input, 150); // tapping + five times asks for one quote, not five
  // the server works out the bill (prices, GST, discount) — the screen only shows it
  const quote = useQuery({
    queryKey: ['quote', quoteInput], queryFn: ({ signal }) => erp.quote({ ...quoteInput, kind: 'counter' }, signal), enabled: quoteInput.items.length > 0,
    placeholderData: keepPreviousData, retry: false,
  });

  // the total on screen must be the one for this exact bill before it can be completed
  const quoteStale = lines.length > 0 && (quote.isPlaceholderData || JSON.stringify(quoteInput) !== JSON.stringify(input));
  const sell = useMutation({
    mutationFn: () => erp.createSale({ ...input, kind: 'counter', idempotencyKey: key.current }),
    onSuccess: (sale) => {
      qc.invalidateQueries();
      key.current = newIdempotencyKey();
      setCart({});
      setDiscount('');
      navigate(`/sales/invoice?id=${sale.id}`);
    },
  });
  useEffect(() => { key.current = newIdempotencyKey(); }, [JSON.stringify(input)]); // a changed bill is a new sale

  const add = (p: ProductView) => setCart((c) => ({ ...c, [p.id]: { p, q: (c[p.id]?.q ?? 0) + 1 } }));
  const setQty = (id: string, v: number) => setCart((c) => {
    const n = { ...c };
    if (v <= 0) delete n[id];
    else if (n[id]) n[id] = { ...n[id], q: Math.round(v * 1000) / 1000 };
    return n;
  });
  const lineTotal = useMemo(() => new Map((quote.data?.items ?? []).map((it) => [it.productId, it.gross])), [quote.data]);

  const subtotal = quote.data?.subtotal ?? lines.reduce((a, l) => a + l.p.sellingPrice * l.q, 0);
  const total = quote.data?.total ?? Math.max(0, subtotal - discPaise);
  const needCustomer = pay === 'credit' && !customer;

  return (
    <main className={s.main}>
      <section aria-label="Pick products" className={s.pick}>
        <label className={s.search}>
          <Icon name="search" />
          <span className="sr-only">Search product</span>
          <input type="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type product name or scan barcode" autoFocus={!TOUCH} />
          <span className={s.scan}><Icon name="scan" size={18} />Scan</span>
        </label>
        <div role="tablist" aria-label="Categories" className={s.cats}>
          {['All', ...(cats.data?.items.map((c) => c.name).filter(Boolean) ?? [])].map((c) => (
            <button key={c} type="button" role="tab" aria-selected={cat === c} className={cx(s.cat, cat === c && s.catOn)} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        {prods.isLoading && <Loading label="Loading products…" />}
        {prods.isError && <ErrorState error={prods.error} onRetry={() => prods.refetch()} />}
        {prods.data && prods.data.items.length === 0 && (
          <Empty title={q || cat !== 'All' ? 'No product matches' : 'No products yet'}
            action={<button type="button" className={s.more} onClick={() => navigate('/ai-sathi/import')}>Import products from Excel</button>}>
            {q || cat !== 'All' ? 'Try another name or category.' : 'Add your products first — import your Excel list or ask AI Sathi.'}
          </Empty>
        )}
        <div className={s.grid}>
          {prods.data?.items.map((p, i) => (
            <button key={p.id} type="button" className={s.tileBtn} onClick={() => add(p)}>
              <span className={cx(s.ini, s[`t${i % 4}`])}>{initials(p.name)}</span>
              <span className={s.pname}>{p.name}</span>
              <span className={s.pfoot}>
                <span className={s.price}>{money(p.sellingPrice)}</span>
                <span className={cx(s.left, p.status !== 'ok' && s.leftLow)}>{qty(p.stockQty)} left</span>
              </span>
            </button>
          ))}
        </div>
        {prods.data && prods.data.total > prods.data.items.length && (
          <button type="button" className={s.more} onClick={() => setLimit((l) => l + 60)}>Show more products ({prods.data.total - prods.data.items.length} more)</button>
        )}
      </section>

      <aside aria-labelledby="cart" className={s.cart}>
        <div className={s.cartHead}>
          <h2 id="cart">Bill</h2>
          <button type="button" className={s.clear} onClick={() => { setCart({}); setDiscount(''); }}>Clear all</button>
        </div>
        <div className={s.cust}>
          <Icon name="user" />
          <div className={s.custText}><div>Customer</div><div>{customer ? `${customer.name}${customer.mobile ? ` · ${customer.mobile}` : ''}` : 'Walk-in customer'}</div></div>
          <button type="button" className={s.change} onClick={() => setPicking(true)}>Change</button>
        </div>
        {lines.length === 0 && <div className={s.emptyCart}>Tap a product to add it to the bill.</div>}
        <div>
          {lines.map((l) => (
            <div key={l.p.id} className={s.line}>
              <div className={s.lineText}><div>{l.p.name}</div><div>{money(l.p.sellingPrice)} each</div></div>
              <div className={s.stepper}>
                <button type="button" aria-label="Less" onClick={() => setQty(l.p.id, l.q - 1)}>−</button>
                <input aria-label={`Quantity of ${l.p.name}`} type="number" inputMode="decimal" min="0" step="any" value={l.q} onChange={(e) => setQty(l.p.id, Number(e.target.value))} />
                <button type="button" aria-label="More" onClick={() => setQty(l.p.id, l.q + 1)}>+</button>
              </div>
              <span className={s.lineTotal}>{money(lineTotal.get(l.p.id) ?? Math.round(l.p.sellingPrice * l.q))}</span>
            </div>
          ))}
        </div>
        <label className={s.disc}>
          <span>Discount (₹)</span>
          <input type="number" inputMode="decimal" min="0" enterKeyHint="done" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </label>
        <div className={s.sums}>
          <div><span>Subtotal</span><span style={{ fontWeight: 600 }}>{money(subtotal)}</span></div>
          <div className={s.green}><span>Discount</span><span style={{ fontWeight: 600 }}>− {money(quote.data?.discount ?? discPaise)}</span></div>
          <div className={s.totalRow}><span>Total to pay</span><span>{money(total)}</span></div>
        </div>
        {quote.data?.warnings.map((w) => <div key={w} className={s.warn}>⚠ {w}</div>)}
        <ErrorBanner error={quote.error} />
        <fieldset className={s.pays}>
          <legend>How is the customer paying?</legend>
          <div className={s.payGrid}>
            {PAYS.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={pay === k} className={cx(s.pay, pay === k && s.payOn)} onClick={() => setPay(k)}
                style={k === 'credit' ? { gridColumn: '1 / -1' } : undefined}>{label}</button>
            ))}
          </div>
        </fieldset>
        {needCustomer && <div className={s.warn}>Choose the customer to write this bill as udhaar.</div>}
        <ErrorBanner error={sell.error} />
        <button type="button" className={s.complete} disabled={lines.length === 0 || needCustomer || sell.isPending || quote.isError || quoteStale} onClick={() => sell.mutate()}>
          <Icon name="receipt" />{sell.isPending ? 'Saving bill…' : 'Complete Sale & Generate Bill'}
        </button>
      </aside>

      {/* phones: the bill sits below the products, so a bar at the bottom shows the total and jumps to it */}
      {lines.length > 0 && (
        <button type="button" className={s.jump} onClick={() => document.getElementById('cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <span>{lines.length} {lines.length === 1 ? 'item' : 'items'} · <strong>{money(total)}</strong></span>
          <span>View bill ↓</span>
        </button>
      )}

      {picking && <CustomerPicker onClose={() => setPicking(false)} onPick={(c) => { setCustomer(c); setPicking(false); }} />}
    </main>
  );
}

/** Search a customer, add a new one, or go back to walk-in. */
export function CustomerPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: Party | null) => void }) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [nc, setNc] = useState({ name: '', mobile: '', gstin: '', line: '', city: '', state: '', pincode: '' });
  const fe = useFieldErrors<keyof typeof nc>();
  const set = (k: keyof typeof nc) => (e: { target: { value: string } }) => { setNc((v) => ({ ...v, [k]: e.target.value })); fe.clear(k); };
  const submit = () => {
    if (create.isPending) return;
    if (fe.run({
      name: check.text(nc.name, 'the customer name', 2, 120), mobile: check.mobile(nc.mobile, false), gstin: check.gstin(nc.gstin),
      line: nc.line.length > 300 ? 'The address is too long.' : '', city: nc.city.length > 80 ? 'The city name is too long.' : '', pincode: check.pincode(nc.pincode),
    })) create.mutate();
  };
  const dq = useDebounced(q.trim());
  const list = useQuery({ queryKey: ['customers', dq], queryFn: ({ signal }) => erp.parties('customer', { q: dq, limit: 20, sort: 'recent' }, signal), placeholderData: keepPreviousData });
  const states = useQuery({ queryKey: ['states'], queryFn: erp.states, staleTime: Infinity, enabled: adding });
  const create = useMutation({
    mutationFn: () => {
      const t = (x: string) => x.trim() || undefined;
      const address = { line: nc.line.trim(), city: t(nc.city), state: t(nc.state), pincode: t(nc.pincode) };
      return erp.createParty('customer', {
        name: nc.name, mobile: t(nc.mobile), gstin: t(nc.gstin.toUpperCase()),
        // left out when empty, so the server can take the state from the GSTIN
        address: address.line || address.city || address.state || address.pincode ? address : undefined,
      });
    },
    onSuccess: onPick,
  });
  return (
    <Modal title="Choose customer" onClose={onClose}>
      {!adding ? (
        <>
          <input className={form.input} placeholder="Search name or mobile" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className={s.custList}>
            <button type="button" className={s.custItem} onClick={() => onPick(null)}>Walk-in customer<small>No name on the bill</small></button>
            {list.isLoading && <Loading compact />}
            {list.data?.items.map((c) => (
              <button key={c.id} type="button" className={s.custItem} onClick={() => onPick(c)}>
                {c.name}<small>{c.mobile ?? 'No mobile'}{c.outstanding > 0 ? ` · owes ${money(c.outstanding)}` : ''}</small>
              </button>
            ))}
          </div>
          <div className={form.actions}><button type="button" className={form.primary} onClick={() => setAdding(true)}>+ New customer</button></div>
        </>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className={form.field}>Name<input className={form.input} required maxLength={120} autoComplete="off" value={nc.name} onChange={set('name')} {...fe.field('name')} />{fe.msg('name')}</label>
          <label className={form.field}>Mobile (optional)<input className={form.input} type="tel" inputMode="numeric" maxLength={16} autoComplete="off" value={nc.mobile} onChange={set('mobile')} {...fe.field('mobile')} />{fe.msg('mobile')}</label>
          <label className={form.field}>GSTIN (optional, for business customers)
            <input className={form.input} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={15} pattern="[0-9A-Za-z]{15}" title="15 letters and numbers"
              placeholder="e.g. 27ABCDE1234F1Z5" value={nc.gstin} onChange={set('gstin')} {...fe.field('gstin')} />
            {fe.msg('gstin')}
          </label>
          <label className={form.field}>Address (optional)<input className={form.input} maxLength={300} autoComplete="off" placeholder="Shop / street" value={nc.line} onChange={set('line')} {...fe.field('line')} />{fe.msg('line')}</label>
          <div className={form.row}>
            <label className={form.field}>City<input className={form.input} maxLength={80} autoComplete="off" value={nc.city} onChange={set('city')} {...fe.field('city')} />{fe.msg('city')}</label>
            <label className={form.field}>Pincode<input className={form.input} inputMode="numeric" autoComplete="off" maxLength={6} value={nc.pincode} onChange={set('pincode')} {...fe.field('pincode')} />{fe.msg('pincode')}</label>
          </div>
          <label className={form.field}>State
            <select className={form.select} value={nc.state} onChange={set('state')}>
              <option value="">{nc.gstin.trim() ? 'From the GSTIN' : 'Not given'}</option>
              {states.data?.items.map((st) => <option key={st.code} value={st.name}>{st.name}</option>)}
            </select>
          </label>
          <ErrorBanner error={create.error} />
          <div className={form.actions}>
            <button type="button" className={form.secondary} onClick={() => setAdding(false)}>Back</button>
            <button type="submit" className={form.primary} disabled={create.isPending} aria-busy={create.isPending || undefined}>{create.isPending ? 'Adding…' : 'Add customer'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
