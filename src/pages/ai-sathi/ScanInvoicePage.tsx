import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROUTES } from '@/constants/routes';
import { Empty, ErrorBanner, Loading, errorMessage } from '@/components/ui/States';
import { aiApi, erp } from '@/services/erpService';
import type { LineItem, Purchase, PurchaseLineInput, ScanResult } from '@/types/erp';
import { cx } from '@/utils/format';
import { shrinkPhoto } from '@/utils/photo';
import { fmtDate, money } from '@/utils/money';
import s from '../common/Screen.module.css';
import b from './ScanInvoicePage.module.css';

const ZERO_ID = /^0*$/;
type Row = { item: LineItem; qty: string; rate: string };

/** Scan supplier bill: upload → check what AI Sathi read → confirm → saved. */
export function ScanInvoicePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const status = useQuery({ queryKey: ['ai-status'], queryFn: aiApi.status });
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [billNo, setBillNo] = useState('');
  const [paid, setPaid] = useState<'now' | 'later'>('later');
  const [saved, setSaved] = useState<Purchase | null>(null);

  const read = useMutation({
    mutationFn: async (f: File) => aiApi.scanBill(await shrinkPhoto(f)),
    onSuccess: (r) => {
      setScan(r);
      setBillNo(r.purchase.supplierBillNo ?? '');
      setRows(r.purchase.items.map((item) => ({ item, qty: String(item.quantity), rate: (item.rate / 100).toFixed(2) })));
    },
  });

  // A file handed over from the AI Sathi home screen starts reading straight away.
  const handed = (location.state as { file?: File } | null)?.file;
  const started = useRef(false);
  useEffect(() => {
    if (handed && status.data?.connected && !started.current) { started.current = true; read.mutate(handed); }
  }, [handed, status.data?.connected, read]);

  const save = useMutation({
    mutationFn: async () => {
      if (!scan) throw new Error('Nothing to save');
      const items: PurchaseLineInput[] = rows.map(({ item, qty, rate }) => ({
        ...(item.productId && !ZERO_ID.test(item.productId)
          ? { productId: item.productId }
          : { newProduct: { name: item.name, unit: item.unit, sellingPrice: item.newSellingPrice } }),
        quantity: Number(qty), rate: Math.round(Number(rate) * 100), gstRate: item.gstRate, hsn: item.hsn,
      }));
      const draft = await erp.updateDraft(scan.purchase.id, {
        supplierBillNo: billNo || undefined, items,
        amountPaid: paid === 'now' ? undefined : 0, paymentMethod: paid === 'now' ? 'cash' : undefined,
      });
      const full = paid === 'now' ? await erp.updateDraft(scan.purchase.id, { supplierBillNo: billNo || undefined, items, amountPaid: draft.total, paymentMethod: 'cash' }) : draft;
      await aiApi.confirm(scan.operationId);
      return full;
    },
    onSuccess: (p) => { setSaved(p); qc.invalidateQueries(); },
  });

  const reset = () => { setScan(null); setSaved(null); setRows([]); read.reset(); save.reset(); };
  const pick = (f?: File | null) => { if (f) read.mutate(f); };
  const step = saved ? 3 : scan ? 2 : 1;
  const rowValid = rows.every((r) => Number(r.qty) > 0 && Number(r.rate) >= 0 && r.rate !== '');
  const estimate = rows.reduce((t, r) => t + Math.round(Number(r.qty) * Number(r.rate) * 100), 0);
  const gst = rows.reduce((t, r) => t + Math.round((Number(r.qty) * Number(r.rate) * 100 * r.item.gstRate) / 100), 0);
  const hasNew = rows.some((r) => ZERO_ID.test(r.item.productId || ''));
  const unclear = new Map((scan?.unclear ?? []).map((u) => [u.index, u.note]));
  const units = saved?.items.reduce((t, i) => t + i.quantity, 0) ?? 0;

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>Add a purchase by scanning the bill</h1><p>AI Sathi reads the supplier's bill and fills everything in for you.</p></div>
      </div>
      <div className={b.steps}>
        {['Upload bill', 'Check details', 'Saved'].map((n, i) => (
          <div key={n} className={cx(s.panel, b.step)} style={{ borderColor: i + 1 === step ? 'var(--blue)' : undefined, color: i + 1 > step ? 'var(--muted)' : undefined }}>
            <span className={cx(s.pill, i + 1 < step ? s.pGreen : i + 1 === step ? s.pBlue : undefined)} style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1 < step ? '✓' : i + 1}</span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>

      {status.isLoading && <Loading />}
      {status.data && !status.data.connected && (
        <Empty title="AI Sathi can't read bills yet">
          The AI service isn't connected on the server, so bills can't be scanned right now. You can still add the purchase yourself from the Purchases screen.
        </Empty>
      )}

      {status.data?.connected && step === 1 && (
        <section className={s.panel}>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
          <input ref={picker} type="file" accept="image/jpeg,image/png,application/pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
          {read.isPending ? <Loading label="AI Sathi is reading the bill… this can take up to a minute." /> : (
            <div className={s.row}>
              <button type="button" className={cx(s.b, s.bBlue, s.grow1)} onClick={() => camera.current?.click()}>Take a photo<br /><small>Use your phone or laptop camera</small></button>
              <button type="button" className={cx(s.b, s.bLine, s.grow1)} onClick={() => picker.current?.click()}>Upload a photo or PDF<br /><small>JPG, PNG or PDF up to 10 MB</small></button>
            </div>
          )}
          {read.isError && <ErrorBanner error={read.error} />}
        </section>
      )}

      {step === 2 && scan && (
        <section className={s.panel}>
          <h2>Check the details</h2>
          <p className={s.note}>Read {rows.length} item{rows.length === 1 ? '' : 's'}.{unclear.size > 0 ? ` Please check the ${unclear.size === 1 ? 'one' : unclear.size} marked in orange.` : ' Please check them before saving.'}{hasNew ? ' “New” products will be added to your product list.' : ''}</p>
          {scan.warnings?.map((w) => <p key={w} role="note" className={cx(s.note, s.warn)}>{w}</p>)}
          <div className={s.lines}>
            <div className={s.line}><span>Supplier</span><strong>{scan.purchase.supplier.name}</strong></div>
            <label className={s.line}><span>Bill number</span><input className={b.billNo} value={billNo} onChange={(e) => setBillNo(e.target.value)} /></label>
            <div className={s.line}><span>Date</span><strong>{fmtDate(scan.purchase.purchasedAt)}</strong></div>
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Product</th><th className={s.r}>Qty</th><th className={s.r}>Rate</th><th className={s.r}>Amount</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} style={unclear.has(i) ? { background: 'var(--orange-light)' } : undefined}>
                    <td className={b.product}>
                      <div className={b.name}>{r.item.name}{ZERO_ID.test(r.item.productId || '') && <span className={cx(s.pill, s.pBlue)}>New</span>}</div>
                      {unclear.has(i) && <div className={b.check}>{unclear.get(i)}</div>}
                    </td>
                    <td className={s.r}><input className={b.num} inputMode="decimal" value={r.qty} aria-label={`Quantity of ${r.item.name}`}
                      onChange={(e) => setRows((o) => o.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /></td>
                    <td className={s.r}><span className={b.rate}>₹<input className={b.num} inputMode="decimal" value={r.rate} aria-label={`Rate of ${r.item.name}`}
                      onChange={(e) => setRows((o) => o.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} /></span></td>
                    <td className={s.r}>{money(Math.round(Number(r.qty) * Number(r.rate) * 100))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.line}><span>Bill total {scan.printedTotal > 0 && <small>(printed {money(scan.printedTotal)})</small>}</span><strong>{gst > 0 ? <><small className={b.sum}>{money(estimate)} + {money(gst)} GST = </small>{money(Math.round((estimate + gst) / 100) * 100)}</> : money(estimate)}</strong></div>
          <div className={s.btns}>
            {(['now', 'later'] as const).map((p) => (
              <button key={p} type="button" className={cx(s.b, paid === p ? s.bBlue : s.bLine)} onClick={() => setPaid(p)}>{p === 'now' ? 'Paid now' : 'Pay later'}</button>
            ))}
          </div>
          <ErrorBanner error={save.error} />
          <div className={s.btns}>
            <button type="button" className={cx(s.b, s.bLine)} onClick={reset} disabled={save.isPending}>Scan again</button>
            <button type="button" className={cx(s.b, s.bGreen)} disabled={!rowValid || rows.length === 0 || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Confirm & Save Purchase'}</button>
          </div>
        </section>
      )}

      {step === 3 && saved && (
        <section className={s.panel} style={{ alignItems: 'center', textAlign: 'center' }}>
          <h2>Purchase saved!</h2>
          <p className={s.note}>{units} item{units === 1 ? '' : 's'} added to stock. {saved.total - saved.amountPaid > 0 ? `${money(saved.total - saved.amountPaid)} is now pending to ${saved.supplier.name}.` : `Paid ${money(saved.amountPaid)} to ${saved.supplier.name}.`}</p>
          <div className={s.btns}>
            <button type="button" className={cx(s.b, s.bLine)} onClick={reset}>Scan another bill</button>
            <button type="button" className={cx(s.b, s.bBlue)} onClick={() => navigate(ROUTES.inventory)}>See stock</button>
          </div>
        </section>
      )}
      {read.isError && step === 1 && !status.data?.connected && <p className={s.note}>{errorMessage(read.error)}</p>}
    </main>
  );
}
