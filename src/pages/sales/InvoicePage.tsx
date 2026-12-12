import { useState } from 'react';
import { useDebounced } from '@/hooks/useDebounced';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { form, Modal } from '@/components/ui/Modal';
import { Empty, ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { erp } from '@/services/erpService';
import { useAuthStore } from '@/stores/authStore';
import type { Sale } from '@/types/erp';
import { cx } from '@/utils/format';
import { fmtDateTime, money, PAY_LABEL, qty } from '@/utils/money';
import s from './InvoicePage.module.css';

/** "Bill ready" after a sale (?id=…), or the list of past bills when opened without one. */
export function InvoicePage() {
  const [params] = useSearchParams();
  const id = params.get('id');
  return id ? <Bill id={id} /> : <BillHistory />;
}

function payText(x: Sale) {
  const m = PAY_LABEL[x.paymentMethod] ?? x.paymentMethod;
  if (x.paymentStatus === 'paid') return `Paid · ${m}`;
  if (x.paymentStatus === 'partial') return `${money(x.amountPaid)} paid · ${money(x.total - x.amountPaid)} udhaar`;
  return 'Udhaar · not paid yet';
}

function Bill({ id }: { id: string }) {
  const qc = useQueryClient();
  const isOwner = useAuthStore((st) => st.user?.role === 'owner');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['sale', id], queryFn: () => erp.sale(id) });
  const pdf = useMutation({ mutationFn: () => erp.billPdf(id, q.data!.sale.billNumber) });
  const cancel = useMutation({ mutationFn: () => erp.cancelSale(id, reason), onSuccess: () => { qc.invalidateQueries(); setCancelling(false); } });

  if (q.isLoading) return <main className={s.main}><Loading label="Opening bill…" /></main>;
  if (q.isError || !q.data) return <main className={s.main}><ErrorState error={q.error} onRetry={() => q.refetch()} /></main>;
  const { sale: x, business: b } = q.data;
  const gst = x.kind === 'gst';
  const cancelled = x.status === 'cancelled';
  const addr = [b.address.line, b.address.city, b.address.pincode].filter(Boolean).join(', ');

  const whatsapp = () => {
    const lines = [
      `*${b.name}*`, `Bill ${x.billNumber} · ${fmtDateTime(x.soldAt)}`, '',
      ...x.items.map((it) => `${it.name} × ${qty(it.quantity)} = ${money(gst ? it.amount : it.gross)}`), '',
      x.discount > 0 ? `Discount: − ${money(x.discount)}` : '', `*Total: ${money(x.total)}*`, payText(x), '', b.billFooter,
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
    const phone = x.customer?.mobile ? `91${x.customer.mobile}` : '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
  };

  return (
    <main className={s.main}>
      <div className={s.col}>
        <div role="status" className={cx(s.saved, s.noPrint, cancelled && s.savedCancel)}>
          <span className={s.savedIcon}><Icon name={cancelled ? 'plus' : 'check'} strokeWidth={3} style={cancelled ? { transform: 'rotate(45deg)' } : undefined} /></span>
          <div className={s.savedText}>
            {cancelled
              ? <><div>This bill was cancelled.</div><div>Stock was put back and the money entry reversed{x.cancelReason ? ` · ${x.cancelReason}` : ''}.</div></>
              : <><div>Sale saved! {x.paymentStatus === 'unpaid' ? `${money(x.total)} written as udhaar.` : `${money(x.amountPaid)} received by ${PAY_LABEL[x.paymentMethod]}.`}</div><div>Stock has been updated automatically.</div></>}
          </div>
        </div>

        <article aria-label={`Invoice ${x.billNumber}`} className={s.bill}>
          <header className={s.billHead}>
            <div className={s.shop}>
              <span className={s.logo} aria-hidden="true">{b.name.slice(0, 1)}</span>
              <div className={s.shopText}>
                <h1>{b.name}</h1>
                {addr && <div>{addr}</div>}
                <div>Phone: {b.mobile}{b.gstin ? ` · GSTIN ${b.gstin}` : ''}</div>
              </div>
            </div>
            <div className={s.meta}>
              <div className={s.kind}>{gst ? 'TAX INVOICE' : 'BILL'}</div>
              <div>No. <strong>{x.billNumber}</strong></div>
              <div>{fmtDateTime(x.soldAt)}</div>
            </div>
          </header>
          <div className={s.parties}>
            <div style={{ lineHeight: 1.4 }}>
              <div className={s.small}>BILL TO</div>
              <div className={s.who}>{x.customer?.name ?? 'Walk-in customer'}</div>
              {x.customer && <div className={s.sub}>{[x.customer.mobile, x.customer.address].filter(Boolean).join(' · ')}</div>}
              {x.customer?.gstin && <div className={s.sub}>GSTIN {x.customer.gstin}</div>}
            </div>
            <div style={{ textAlign: 'right', lineHeight: 1.4 }}>
              <div className={s.small}>PAYMENT</div>
              <span className={cx(s.payTag, x.paymentStatus === 'paid' ? s.paid : s.due)}>{payText(x)}</span>
            </div>
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr>
                <th>#</th><th>Item</th>{gst && <th>HSN</th>}<th className={s.r}>Qty</th><th className={s.r}>{gst ? 'Rate' : 'Price'}</th>
                {gst && <th className={s.r}>GST</th>}<th className={s.r}>Amount</th>
              </tr></thead>
              <tbody>
                {x.items.map((it, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td><td>{it.name}</td>{gst && <td>{it.hsn ?? '—'}</td>}
                    <td className={s.r}>{qty(it.quantity)}</td><td className={s.r}>{money(it.rate)}</td>
                    {gst && <td className={s.r}>{it.gstRate}%</td>}
                    <td className={s.r} style={{ fontWeight: 600 }}>{money(gst ? it.taxable : it.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.totals}>
            {gst ? (
              <>
                <div><span>Taxable amount</span><span>{money(x.taxable)}</span></div>
                {x.intraState
                  ? <><div><span>CGST</span><span>{money(x.tax.cgst, true)}</span></div><div><span>SGST</span><span>{money(x.tax.sgst, true)}</span></div></>
                  : <div><span>IGST</span><span>{money(x.tax.igst, true)}</span></div>}
                {x.roundOff !== 0 && <div><span>Round off</span><span>{money(x.roundOff, true)}</span></div>}
              </>
            ) : (
              <>
                <div><span>Subtotal</span><span>{money(x.subtotal)}</span></div>
                {x.discount > 0 && <div className={s.green}><span>Discount</span><span>− {money(x.discount)}</span></div>}
              </>
            )}
            <div className={s.grand}><span>Total</span><span>{money(x.total)}</span></div>
            {!gst && x.tax.cgst + x.tax.sgst + x.tax.igst > 0 && <div className={s.sub} style={{ fontSize: 14 }}><span>Includes GST</span><span>{money(x.tax.cgst + x.tax.sgst + x.tax.igst, true)}</span></div>}
          </div>
          {b.billFooter && <footer className={s.foot}>{b.billFooter}</footer>}
        </article>
      </div>

      <aside aria-label="Bill actions" className={cx(s.side, s.noPrint)}>
        <h2>What next?</h2>
        <button type="button" className={cx(s.act, s.wa)} onClick={whatsapp}><Icon name="whatsapp" />Send on WhatsApp</button>
        <button type="button" className={cx(s.act, s.printBtn)} onClick={() => window.print()}><Icon name="print" />Print Bill</button>
        <button type="button" className={cx(s.act, s.pdf)} onClick={() => pdf.mutate()} disabled={pdf.isPending}><Icon name="download" />{pdf.isPending ? 'Preparing…' : 'Download PDF'}</button>
        <ErrorBanner error={pdf.error} />
        <Link to={gst ? ROUTES.gstBill : ROUTES.sales} className={cx(s.act, s.next)}><Icon name="plus" strokeWidth={2.5} />Start next sale</Link>
        <Link to={ROUTES.invoice} className={s.home}>All bills</Link>
        <Link to={ROUTES.dashboard} className={s.home}>Back to Home</Link>
        {isOwner && !cancelled && <button type="button" className={s.cancel} onClick={() => setCancelling(true)}>Cancel this bill</button>}
      </aside>

      {cancelling && (
        <Modal title={`Cancel bill ${x.billNumber}?`} onClose={() => setCancelling(false)}>
          <p className={form.note}>The items go back into stock and the {money(x.total)} is taken out of your books. This can’t be undone.</p>
          <label className={form.field}>Reason (optional)<input className={form.input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. customer returned items" /></label>
          <ErrorBanner error={cancel.error} />
          <div className={form.actions}>
            <button type="button" className={form.secondary} onClick={() => setCancelling(false)}>Keep bill</button>
            <button type="button" className={form.primary} style={{ background: 'var(--red)' }} disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel bill</button>
          </div>
        </Modal>
      )}
    </main>
  );
}

function BillHistory() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const dq = useDebounced(q.trim());
  const list = useQuery({
    queryKey: ['sales', dq, status, offset], placeholderData: keepPreviousData,
    queryFn: ({ signal }) => erp.sales({ q: dq, paymentStatus: status || undefined, limit: 30, offset }, signal),
  });
  return (
    <main className={s.main}>
      <section className={s.history}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h1>Bills</h1>
          <Link to={ROUTES.sales} className={cx(s.act, s.next)} style={{ marginTop: 0, padding: '0 22px' }}><Icon name="plus" strokeWidth={2.5} />New Sale</Link>
        </div>
        <div className={s.filters}>
          <input type="search" placeholder="Bill number, customer or mobile" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} aria-label="Search bills" />
          <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }} aria-label="Payment status">
            <option value="">All bills</option><option value="paid">Paid</option><option value="partial">Part paid</option><option value="unpaid">Udhaar</option>
          </select>
        </div>
        {list.isLoading && <Loading />}
        {list.isError && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
        {list.data && list.data.items.length === 0 && <Empty title="No bills yet" action={<Link to={ROUTES.sales}>Make your first sale →</Link>}>Bills you make on the billing screen show up here.</Empty>}
        {list.data && list.data.items.length > 0 && (
          <div className={s.bill} style={{ padding: 18 }}>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead><tr><th>Bill</th><th>Date</th><th>Customer</th><th className={s.r}>Total</th><th>Payment</th></tr></thead>
                <tbody>
                  {list.data.items.map((x) => (
                    <tr key={x.id} className={s.rowLink} onClick={() => navigate(`/sales/invoice?id=${x.id}`)}>
                      <td><Link to={`/sales/invoice?id=${x.id}`}>{x.billNumber}</Link>{x.status === 'cancelled' && <span className={s.due} style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 6 }}>Cancelled</span>}</td>
                      <td>{fmtDateTime(x.soldAt)}</td>
                      <td>{x.customer?.name ?? 'Walk-in'}</td>
                      <td className={s.r} style={{ fontWeight: 700 }}>{money(x.total)}</td>
                      <td><span className={cx(s.payTag, x.paymentStatus === 'paid' ? s.paid : s.due)}>{payText(x)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {list.data && list.data.total > 30 && (
          <div className={s.filters}>
            <button type="button" className={s.cancel} style={{ color: 'var(--blue-deep)', borderColor: 'var(--blue-border)' }} disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 30))}>← Newer</button>
            <span style={{ alignSelf: 'center' }}>{offset + 1}–{Math.min(offset + 30, list.data.total)} of {list.data.total}</span>
            <button type="button" className={s.cancel} style={{ color: 'var(--blue-deep)', borderColor: 'var(--blue-border)' }} disabled={offset + 30 >= list.data.total} onClick={() => setOffset((o) => o + 30)}>Older →</button>
          </div>
        )}
      </section>
    </main>
  );
}
