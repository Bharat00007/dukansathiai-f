import { useState } from 'react';
import { useDebounced } from '@/hooks/useDebounced';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { form, Modal } from '@/components/ui/Modal';
import { useFieldErrors } from '@/components/ui/FieldError';
import { check } from '@/utils/validation';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { erp } from '@/services/erpService';
import { ApiError } from '@/types/api';
import type { Movement, Product, ProductView, StockStatus } from '@/types/erp';
import { cx } from '@/utils/format';
import { fmtDateTime, fmtTime, isoDay, money, qty, toPaise } from '@/utils/money';
import s from './InventoryPage.module.css';

type Filter = '' | StockStatus;
type Kind = 'in' | 'out' | 'adjust';

export function InventoryPage() {
  const [filter, setFilter] = useState<Filter>('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  const [dialog, setDialog] = useState<{ kind: Kind; product?: ProductView } | null>(null);
  const [history, setHistory] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<Product | null>(null);

  const dq = useDebounced(q.trim());
  const sum = useQuery({ queryKey: ['stock', 'summary'], queryFn: erp.stockSummary });
  const list = useQuery({
    queryKey: ['products', 'stock', filter, dq, limit], placeholderData: keepPreviousData,
    queryFn: ({ signal }) => erp.products({ status: filter || undefined, q: dq, sort: 'stock', limit }, signal),
  });
  const today = useQuery({ queryKey: ['movements', 'today'], queryFn: () => erp.movements({ from: isoDay(new Date()), limit: 12 }) });

  const cards: [Filter, string, string | undefined, number | undefined, string][] = [
    ['', 'All products', s.dAll, sum.data?.products, sum.data ? `Worth ${money(sum.data.stockValue)} at cost` : ''],
    ['ok', 'Enough stock', s.dOk, sum.data?.ok, 'No action needed'],
    ['low', 'Running low', s.dLow, sum.data?.low, 'Order these soon'],
    ['out', 'Finished', s.dOut, sum.data?.out, 'Customers can’t buy these'],
  ];

  return (
    <main className={s.main}>
      <div className={s.top}>
        <h1>What's in my shop</h1>
        <div className={s.btns}>
          <button type="button" className={cx(s.b, s.new)} onClick={() => { setAdded(null); setAdding(true); }}><Icon name="plus" strokeWidth={2.5} />Add New Item</button>
          <button type="button" className={cx(s.b, s.in)} onClick={() => setDialog({ kind: 'in' })}><Icon name="plus" strokeWidth={2.5} />Stock In</button>
          <button type="button" className={cx(s.b, s.out)} onClick={() => setDialog({ kind: 'out' })}><span aria-hidden="true">−</span>Stock Out</button>
          <button type="button" className={cx(s.b, s.adj)} onClick={() => setDialog({ kind: 'adjust' })}>Adjust Count</button>
        </div>
      </div>

      {added && <div role="status" className={s.added}>✓ {added.name} added · {qty(added.stockQty)} {added.unit} in stock.</div>}

      <Link to={ROUTES.aiImport} className={s.ai}>
        <span className={s.aiIcon}><Icon name="sparkles" /></span>
        <span className={s.aiText}><strong>Add or update products with AI Sathi</strong><br /><span>Upload your Excel or CSV list, or just say “add 20 Parle-G to stock”. You'll see a preview before anything changes.</span></span>
        <span className={s.aiBtn}>Import from Excel</span>
      </Link>

      <div role="tablist" aria-label="Stock status" className={s.cards}>
        {cards.map(([k, name, dot, count, note]) => (
          <button key={name} type="button" role="tab" aria-selected={filter === k} className={cx(s.card, filter === k && s.cardOn)} onClick={() => { setFilter(k); setLimit(50); }}>
            <span className={s.cardName}><span className={cx(s.dot, dot)} />{name}</span>
            <span className={s.count}>{count ?? '…'}</span>
            <span className={s.note}>{note}</span>
          </button>
        ))}
      </div>

      <div className={s.row}>
        <section aria-label="Products by stock" className={s.list}>
          <input type="search" className={s.search} placeholder="Find a product" aria-label="Find a product" value={q} onChange={(e) => setQ(e.target.value)} />
          {list.isLoading && <Loading compact />}
          {list.isError && <ErrorState compact error={list.error} onRetry={() => list.refetch()} />}
          {list.data?.items.length === 0 && (
            <Empty compact title={q || filter ? 'Nothing here' : 'No products yet'} action={!q && !filter ? <><button type="button" className={s.addBtn} onClick={() => setAdding(true)}>+ Add your first item</button><Link to={ROUTES.aiImport}>Import your product list →</Link></> : undefined}>
              {q || filter ? 'No product matches this view.' : 'Add items one by one, import your Excel list, or ask AI Sathi to add them.'}
            </Empty>
          )}
          {list.data?.items.map((p) => <ProductRow key={p.id} p={p} onAdd={() => setDialog({ kind: 'in', product: p })} />)}
          {list.data && list.data.total > list.data.items.length && (
            <div className={s.pager}><button type="button" className={s.addBtn} onClick={() => setLimit((l) => l + 50)}>Show more ({list.data.total - list.data.items.length} more)</button></div>
          )}
        </section>

        <section aria-labelledby="hist" className={s.hist}>
          <h2 id="hist">Stock movement today</h2>
          {today.isLoading && <Loading compact />}
          {today.data?.items.length === 0 && <p className={s.note}>No stock moved today yet.</p>}
          {today.data?.items.map((m) => <MoveRow key={m.id} m={m} time={fmtTime(m.createdAt)} />)}
          <button type="button" className={s.more} onClick={() => setHistory(true)}>View full stock history →</button>
        </section>
      </div>

      {dialog && <StockDialog kind={dialog.kind} product={dialog.product} onClose={() => setDialog(null)} />}
      {adding && <NewItemDialog onClose={() => setAdding(false)} onAdded={(p) => { setAdding(false); setAdded(p); }} />}
      {history && <HistoryDialog onClose={() => setHistory(false)} />}
    </main>
  );
}

function ProductRow({ p, onAdd }: { p: ProductView; onAdd: () => void }) {
  const full = Math.max(p.minStock * 3, 1);
  const pct = Math.min(100, Math.max(0, (p.stockQty / full) * 100));
  const [fill, label, text] = p.status === 'out'
    ? [s.fOut, s.lOut, 'Finished']
    : p.status === 'low' ? [s.fLow, s.lLow, `Only ${qty(p.stockQty)} ${p.unit} left`] : [s.fOk, s.lOk, `${qty(p.stockQty)} ${p.unit} in stock`];
  return (
    <div className={s.item}>
      <div className={s.itemName}><div>{p.name}</div><div>Warn below {qty(p.minStock)} · {p.category || 'No category'}</div></div>
      <div className={s.level}>
        <div className={s.track}><div className={cx(s.fill, fill)} style={{ width: `${p.status === 'out' ? 0 : Math.max(pct, 4)}%` }} /></div>
        <span className={label}>{text}</span>
      </div>
      <button type="button" className={s.addBtn} onClick={onAdd}>+ Add stock</button>
    </div>
  );
}

function MoveRow({ m, time }: { m: Movement; time: string }) {
  const sign = m.type === 'adjust' ? '=' : m.quantity > 0 ? '+' : '−';
  const cls = m.type === 'adjust' ? s.mAdj : m.quantity > 0 ? s.mIn : s.mOut;
  const title = m.type === 'adjust' ? `${m.productName} set to ${qty(m.balanceQty)}` : `${m.quantity > 0 ? '+' : '−'}${qty(Math.abs(m.quantity))} ${m.productName}`;
  return (
    <div className={s.mv}>
      <span className={cx(s.mvIcon, cls)}>{sign}</span>
      <div className={s.mvText}><div>{title}</div><div>{m.reason ?? m.sourceType} · {time}</div></div>
    </div>
  );
}

const TITLES: Record<Kind, string> = { in: 'Stock In', out: 'Stock Out', adjust: 'Adjust Count' };

function StockDialog({ kind: initial, product, onClose }: { kind: Kind; product?: ProductView; onClose: () => void }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<Kind>(initial);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<ProductView | undefined>(product);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const dq = useDebounced(q.trim());
  const found = useQuery({ queryKey: ['products', 'pick', dq], queryFn: ({ signal }) => erp.products({ q: dq, limit: 8 }, signal), enabled: !picked, placeholderData: keepPreviousData });
  const save = useMutation({
    mutationFn: () => erp.moveStock({ productId: picked!.id, type: kind, quantity: Number(amount), reason: reason || undefined }),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  const n = Number(amount);
  const fe = useFieldErrors<'amount' | 'reason'>();
  const submit = () => {
    if (save.isPending || !picked) return;
    const q = check.quantity(amount, kind === 'adjust');
    const after = kind === 'in' ? picked.stockQty + Number(amount) : kind === 'out' ? picked.stockQty - Number(amount) : Number(amount);
    if (fe.run({
      amount: q || (kind === 'out' && after < 0 ? `Only ${qty(picked.stockQty)} ${picked.unit} in stock.` : ''),
      reason: reason.length > 200 ? 'Keep the reason under 200 characters.' : '',
    })) save.mutate();
  };
  const after = picked ? (kind === 'in' ? picked.stockQty + n : kind === 'out' ? picked.stockQty - n : n) : 0;
  return (
    <Modal title={TITLES[kind]} onClose={onClose}>
      <div className={form.chips}>
        {(['in', 'out', 'adjust'] as Kind[]).map((k) => (
          <button key={k} type="button" className={cx(form.chip, kind === k && form.chipOn)} onClick={() => setKind(k)}>{TITLES[k]}</button>
        ))}
      </div>
      {!picked ? (
        <>
          <input className={form.input} placeholder="Type product name" value={q} onChange={(e) => setQ(e.target.value)} />
          {found.isLoading && <Loading compact />}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {found.data?.items.map((p) => (
              <button key={p.id} type="button" className={form.chip} style={{ textAlign: 'left', borderRadius: 12 }} onClick={() => setPicked(p)}>
                {p.name} <span className={form.hint}>· {qty(p.stockQty)} {p.unit} in stock</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className={form.note}><strong>{picked.name}</strong> · now {qty(picked.stockQty)} {picked.unit} {!product && <button type="button" className={form.chip} style={{ minHeight: 32, marginLeft: 8 }} onClick={() => setPicked(undefined)}>Change</button>}</div>
          <label className={form.field}>{kind === 'adjust' ? `Counted stock (${picked.unit})` : `How many ${picked.unit}?`}
            <input className={form.input} type="number" inputMode="decimal" min="0" step="any" required autoFocus value={amount} onChange={(e) => { setAmount(e.target.value); fe.clear('amount'); }} {...fe.field('amount')} />
            {fe.msg('amount')}
          </label>
          <label className={form.field}>{kind === 'in' ? 'Note (optional)' : 'Reason'}
            <input className={form.input} maxLength={200} value={reason} onChange={(e) => { setReason(e.target.value); fe.clear('reason'); }} placeholder={kind === 'out' ? 'e.g. damaged, expired, used in shop' : kind === 'adjust' ? 'e.g. counted on shelf' : 'e.g. bought from market'} {...fe.field('reason')} />
            {fe.msg('reason')}
          </label>
          {amount !== '' && <div className={form.hint}>After this: {qty(after)} {picked.unit}</div>}
          <ErrorBanner error={save.error} />
          <div className={form.actions}>
            <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
            <button type="submit" className={form.primary} disabled={save.isPending} aria-busy={save.isPending || undefined}>{save.isPending ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

const UNITS = ['piece', 'packet', 'kg', 'gram', 'litre', 'ml', 'box', 'bag', 'bottle', 'dozen', 'metre'];
const GST_RATES = [0, 0.25, 3, 5, 18, 40];
type ItemField = 'name' | 'stock' | 'price' | 'cost' | 'gst' | 'min' | 'category';

/** One new product with the stock already in the shop. The server records that stock as "Opening stock". */
function NewItemDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (p: Product) => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: '', stock: '', unit: 'piece', price: '', cost: '', gst: '', min: '', category: '' });
  const fe = useFieldErrors<ItemField>();
  const cats = useQuery({ queryKey: ['products', 'categories'], queryFn: erp.categories });
  const save = useMutation({
    mutationFn: () => erp.createProduct({
      name: v.name.trim(), unit: v.unit, openingStock: Number(v.stock), sellingPrice: toPaise(Number(v.price)), purchasePrice: toPaise(Number(v.cost || 0)),
      gstRate: Number(v.gst), minStock: Number(v.min || 0), category: v.category.trim() || undefined,
    }),
    onSuccess: (p) => { void qc.invalidateQueries(); onAdded(p); },
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => { setV((x) => ({ ...x, [k]: e.target.value })); if (k !== 'unit') fe.clear(k); if (save.error) save.reset(); };
  const submit = () => {
    if (save.isPending) return;
    if (fe.run({
      name: check.text(v.name, 'the item name'),
      stock: check.quantity(v.stock, true),
      price: check.amount(v.price, { label: 'the selling price' }),
      cost: check.amount(v.cost, { required: false, allowZero: true, label: 'the purchase price' }),
      gst: v.gst === '' ? 'Choose the GST rate.' : '',
      min: v.min.trim() ? check.quantity(v.min, true) : '',
      category: v.category.trim().length > 60 ? 'Keep the category under 60 characters.' : '',
    })) save.mutate();
  };
  const num = { className: form.input, type: 'number', inputMode: 'decimal', min: '0', step: 'any' } as const;
  return (
    <Modal title="Add New Item" onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className={s.newForm}>
        <label className={form.field}>Item name
          <input className={form.input} maxLength={120} autoComplete="off" placeholder="e.g. Tata Salt 1 kg" value={v.name} onChange={set('name')} {...fe.field('name')} />
          {fe.msg('name')}
        </label>
        <div className={s.pair}>
          <label className={form.field}>Stock now
            <input {...num} placeholder="e.g. 20" value={v.stock} onChange={set('stock')} {...fe.field('stock')} />
            {fe.msg('stock')}
          </label>
          <label className={form.field}>Unit
            <select className={form.select} value={v.unit} onChange={set('unit')}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          </label>
        </div>
        <div className={s.pair}>
          <label className={form.field}>Selling price (₹)
            <input {...num} placeholder="With GST" value={v.price} onChange={set('price')} {...fe.field('price')} />
            {fe.msg('price')}
          </label>
          <label className={form.field}>Purchase price (₹)
            <input {...num} placeholder="Optional" value={v.cost} onChange={set('cost')} {...fe.field('cost')} />
            {fe.msg('cost')}
          </label>
        </div>
        <div className={s.pair}>
          <label className={form.field}>GST rate
            <select className={form.select} value={v.gst} onChange={set('gst')} {...fe.field('gst')}>
              <option value="">Choose</option>
              {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
            {fe.msg('gst')}
          </label>
          <label className={form.field}>Warn below
            <input {...num} placeholder="Optional" value={v.min} onChange={set('min')} {...fe.field('min')} />
            {fe.msg('min')}
          </label>
        </div>
        <label className={form.field}>Category (optional)
          <input className={form.input} maxLength={60} list="item-categories" autoComplete="off" placeholder="e.g. Grocery" value={v.category} onChange={set('category')} {...fe.field('category')} />
          <datalist id="item-categories">{cats.data?.items.map((c) => <option key={c.name} value={c.name} />)}</datalist>
          {fe.msg('category')}
        </label>
        <ErrorBanner error={save.error} />
        {save.error instanceof ApiError && save.error.code === 'product_exists' && <div className={form.hint}>To add more of an item you already have, close this and use Stock In.</div>}
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={save.isPending} aria-busy={save.isPending || undefined}>{save.isPending ? 'Saving…' : 'Save Item'}</button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryDialog({ onClose }: { onClose: () => void }) {
  const [offset, setOffset] = useState(0);
  const h = useQuery({ queryKey: ['movements', 'all', offset], queryFn: () => erp.movements({ limit: 30, offset }), placeholderData: keepPreviousData });
  return (
    <Modal title="Stock history" onClose={onClose} width={640}>
      {h.isLoading && <Loading compact />}
      {h.isError && <ErrorState compact error={h.error} onRetry={() => h.refetch()} />}
      {h.data?.items.length === 0 && <Empty compact title="No stock movements yet" />}
      <div>{h.data?.items.map((m) => <MoveRow key={m.id} m={m} time={fmtDateTime(m.createdAt)} />)}</div>
      {h.data && h.data.total > 30 && (
        <div className={form.actions}>
          <button type="button" className={form.secondary} disabled={offset === 0} onClick={() => setOffset((o) => o - 30)}>← Newer</button>
          <button type="button" className={form.secondary} disabled={offset + 30 >= h.data.total} onClick={() => setOffset((o) => o + 30)}>Older →</button>
        </div>
      )}
    </Modal>
  );
}
