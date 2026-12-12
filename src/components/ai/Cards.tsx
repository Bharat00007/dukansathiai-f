import { Link } from 'react-router-dom';
import type { AIMessage, OpSummary } from '@/types/erp';
import { cx } from '@/utils/format';
import { money, qty, fmtDate } from '@/utils/money';
import c from './Chat.module.css';
import k from './Cards.module.css';

type D = Record<string, unknown>;
const n = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0));
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

const PILL: Record<OpSummary['status'], [string, string | undefined]> = {
  awaiting_confirmation: ['Waiting for your OK', c.wait],
  processing: ['Working…', c.info],
  completed: ['Done', c.ok],
  failed: ['Failed', c.bad],
  cancelled: ['Cancelled', c.info],
};

const CONFIRM_LABEL: Record<string, string> = {
  product_confirm: 'Confirm and Add Product', product_update: 'Confirm changes', stock_update: 'Confirm Stock Update',
  product_remove: 'Confirm', party_confirm: 'Confirm and Add', purchase_confirm: 'Confirm Purchase', money_confirm: 'Confirm',
  sale_confirm: 'Confirm and Save Bill',
};

interface Props { m: AIMessage; op?: OpSummary; busy?: boolean; onConfirm?: (id: string) => void; onCancel?: (id: string) => void }

/** One structured card in an AI Sathi conversation. */
export function ChatCard({ m, op, busy, onConfirm, onCancel }: Props) {
  const d = (m.cardData ?? {}) as D;
  const t = m.cardType ?? '';
  const pill = op ? PILL[op.status] : undefined;
  const actions = op && op.status === 'awaiting_confirmation' && onConfirm && onCancel && (
    <div className={k.actions}>
      <button type="button" className={cx(c.btn, c.orange)} disabled={busy} onClick={() => onConfirm(op.id)}>{CONFIRM_LABEL[t] ?? 'Confirm'}</button>
      <button type="button" className={cx(c.btn, c.secondary)} disabled={busy} onClick={() => onCancel(op.id)}>Cancel</button>
    </div>
  );
  const status = op && (
    <>
      {busy && <div role="status" className={k.busy}><span className={c.spinner} />Working on it…</div>}
      {op.status === 'completed' && <div role="status" className={k.done}>✓ Done. {doneText(t, d, op)}</div>}
      {op.status === 'failed' && <div role="alert" className={k.fail}>✕ {op.failureReason ?? 'This could not be done.'} Nothing was changed.</div>}
      {op.status === 'cancelled' && <div className={k.note}>Cancelled. Nothing was changed.</div>}
    </>
  );
  const head = (title: string) => (
    <div className={k.head}><h2>{title}</h2>{pill && <span className={cx(c.pill, pill[1])}>{pill[0]}</span>}</div>
  );

  switch (t) {
    case 'product_confirm': {
      const fields: [string, string][] = [
        ['Product name', str(d.name)], ['Selling price', money(n(d.sellingPrice))], ['Purchase price', d.purchasePrice ? money(n(d.purchasePrice)) : '—'],
        ['Opening stock', `${qty(n(d.openingStock))} ${str(d.unit)}`], ['Category', str(d.category) || '—'], ['GST', `${n(d.gstRate)}%`],
        ['Warn when below', qty(n(d.minStock))], ['Code (SKU)', str(d.sku) || '—'],
      ];
      return (
        <div className={c.card}>
          {head('New product')}
          <div className={k.grid}>{fields.map(([a, b]) => <div key={a} className={k.cell}><div className={k.label}>{a}</div><div className={k.value}>{b}</div></div>)}</div>
          {d.margin !== undefined && <div className={k.good}>You earn {money(n(d.margin))} on each one ({n(d.marginPct)}% margin)</div>}
          {actions}{status}
        </div>
      );
    }
    case 'product_update':
      return (
        <div className={c.card}>
          {head(`Change · ${str(d.product)}`)}
          <table className={c.table}><thead><tr><th>Detail</th><th>Now</th><th>New</th></tr></thead><tbody>
            {((d.changes as D[]) ?? []).map((x) => (
              <tr key={str(x.field)}><td>{str(x.field)}</td><td>{x.money ? money(n(x.from)) : str(x.from)}</td><td><strong>{x.money ? money(n(x.to)) : str(x.to)}</strong></td></tr>
            ))}
          </tbody></table>
          {actions}{status}
        </div>
      );
    case 'stock_update':
    case 'failed': {
      const unit = str(d.unit);
      const verb = d.type === 'out' ? 'Remove' : d.type === 'adjust' ? 'Counted' : 'Add';
      return (
        <div className={cx(c.card, t === 'failed' && k.failCard)}>
          {head(t === 'failed' ? `✕ Could not update ${str(d.product)}` : `Stock update · ${str(d.product)}`)}
          <div className={k.flow}>
            <div className={k.cell}><div className={k.label}>In stock now</div><div className={k.value}>{qty(n(d.current))} {unit}</div></div>
            <span className={k.arrow}>→</span>
            <div className={k.cell}><div className={k.label}>{verb}</div><div className={k.value}>{qty(n(d.change))} {unit}</div></div>
            <span className={k.arrow}>→</span>
            <div className={cx(k.cell, t !== 'failed' && k.cellGood)}><div className={k.label}>After</div><div className={k.value}>{t === 'failed' ? '—' : `${qty(n(d.after))} ${unit}`}</div></div>
          </div>
          {t === 'failed' && <div className={k.fail}>{str(d.reason)} Nothing was changed.</div>}
          {d.reason && t !== 'failed' ? <div className={k.note}>Reason: {str(d.reason)}</div> : null}
          {actions}{t !== 'failed' && status}
        </div>
      );
    }
    case 'product_remove':
      return (
        <div className={c.card}>
          {head(d.mode === 'delete' ? `Delete ${str(d.product)}?` : `Hide ${str(d.product)} from billing?`)}
          <div className={k.grid}>
            <div className={k.cell}><div className={k.label}>In stock</div><div className={k.value}>{qty(n(d.stock))} {str(d.unit)}</div></div>
            <div className={k.cell}><div className={k.label}>Stock value</div><div className={k.value}>{money(n(d.stockValue))}</div></div>
            <div className={k.cell}><div className={k.label}>Appears in</div><div className={k.value}>{n(d.bills)} old bills</div></div>
          </div>
          <div className={k.note}>{d.mode === 'delete' ? 'It will be removed from your product list. Old bills keep their details.' : 'It stays in your records and old bills, but won’t show on the billing screen.'}</div>
          {actions}{status}
        </div>
      );
    case 'party_confirm': {
      const isSup = d.kind === 'supplier';
      return (
        <div className={c.card}>
          {head(isSup ? 'New supplier' : 'New customer')}
          <div className={k.grid}>
            {([['Name', str(d.name)], ['Mobile', str(d.mobile) || '—'], ['Address', [str(d.address), str(d.city)].filter(Boolean).join(', ') || '—'], ['GSTIN', str(d.gstin) || '—'],
              [isSup ? 'You already owe them' : 'Udhaar they owe', money(n(d.opening))], ...(isSup ? [['Supplies', str(d.supplies) || '—']] : [])] as [string, string][]).map(([a, b]) => (
              <div key={a} className={k.cell}><div className={k.label}>{a}</div><div className={k.value}>{b}</div></div>
            ))}
          </div>
          {actions}{status}
        </div>
      );
    }
    case 'purchase_confirm':
      return (
        <div className={c.card}>
          {head(`Purchase from ${str(d.supplier)}`)}
          <div className={k.sub}>{d.billNo ? `Supplier bill ${str(d.billNo)} · ` : ''}Our ref {str(d.number)}</div>
          <table className={c.table}><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>
            {((d.items as D[]) ?? []).map((x, i) => (
              <tr key={i}><td>{str(x.name)}{x.new ? <span className={cx(c.pill, c.info)} style={{ marginLeft: 8 }}>New</span> : null}</td><td>{qty(n(x.qty))}</td><td>{money(n(x.rate))}</td><td>{money(n(x.amount))}</td></tr>
            ))}
          </tbody></table>
          <div className={k.totals}><span>Before GST {money(n(d.taxable))}</span><span>GST {money(n(d.tax))}</span><strong>Total {money(n(d.total))}</strong></div>
          {actions}{status}
        </div>
      );
    case 'sale_confirm': {
      const r = (op?.result ?? {}) as D;
      return (
        <div className={c.card}>
          {head(`Bill for ${str(d.customer)}`)}
          <div className={k.sub}>Paid by {str(d.paymentMethod) === 'credit' ? 'udhaar (pay later)' : str(d.paymentMethod).replace('_', ' ')}</div>
          <table className={c.table}><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>
            {((d.items as D[]) ?? []).map((x, i) => (
              <tr key={i}><td>{str(x.name)}</td><td>{qty(n(x.qty))} {str(x.unit)}</td><td>{money(n(x.rate))}</td><td>{money(n(x.amount))}</td></tr>
            ))}
          </tbody></table>
          <div className={k.totals}>{n(d.discount) > 0 ? <span>Discount {money(n(d.discount))}</span> : null}<span>GST {money(n(d.tax))}</span><strong>Total {money(n(d.total))}</strong></div>
          {((d.warnings as string[]) ?? []).map((w) => <div key={w} className={k.note}>{w}</div>)}
          {actions}{status}
          {op?.status === 'completed' && r.saleId ? <Link className={k.link} to={`/sales/invoice?id=${str(r.saleId)}`}>Open bill {str(r.number)} →</Link> : null}
        </div>
      );
    }
    case 'money_confirm': {
      const label: Record<string, string> = { receipt: 'Money received', supplier_payment: 'Pay supplier', expense: 'Running cost', income: 'Other money in' };
      return (
        <div className={c.card}>
          {head(label[str(d.kind)] ?? 'Money')}
          <div className={k.grid}>
            {d.party ? <div className={k.cell}><div className={k.label}>{d.kind === 'receipt' ? 'From' : 'To'}</div><div className={k.value}>{str(d.party)}</div></div> : null}
            {d.head ? <div className={k.cell}><div className={k.label}>For</div><div className={k.value}>{str(d.head)}</div></div> : null}
            <div className={k.cell}><div className={k.label}>Amount</div><div className={k.value}>{money(n(d.amount))}</div></div>
            <div className={k.cell}><div className={k.label}>Paid by</div><div className={k.value}>{str(d.method).replace('_', ' ')}</div></div>
          </div>
          {d.balance !== undefined ? <div className={k.note}>Balance now {money(n(d.balance))}</div> : null}
          {actions}{status}
        </div>
      );
    }
    case 'kpis':
      return (
        <div className={k.kpis}>
          {((d.items as D[]) ?? []).map((x) => (
            <div key={str(x.label)} className={k.kpi}><div className={k.label}>{str(x.label)}</div><div className={k.big}>{x.count !== undefined ? str(x.count) : money(n(x.value))}</div></div>
          ))}
        </div>
      );
    case 'stock_summary':
      return (
        <div className={k.kpis}>
          <div className={k.kpi}><div className={k.label}>Products</div><div className={k.big}>{n(d.products)}</div></div>
          <div className={k.kpi}><div className={k.label}>Stock value</div><div className={k.big}>{money(n(d.stockValue))}</div></div>
          <div className={k.kpi}><div className={k.label}>Low</div><div className={k.big}>{n(d.low)}</div></div>
          <div className={k.kpi}><div className={k.label}>Finished</div><div className={k.big}>{n(d.out)}</div></div>
        </div>
      );
    case 'chart': {
      const pts = (d.points as D[]) ?? [];
      const max = Math.max(1, ...pts.map((p) => n(p.value)));
      return (
        <div className={c.card}>
          <h2 className={k.title}>{str(d.title)}</h2>
          <div className={k.bars}>
            {pts.map((p) => (
              <div key={str(p.label)} className={k.barCol}>
                <span className={k.barVal}>{money(n(p.value))}</span>
                <div className={k.bar} style={{ height: Math.max(3, (n(p.value) / max) * 140) }} />
                <span className={k.barLbl}>{str(p.short ?? p.label)}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'profit_loss':
      return (
        <div className={c.card}>
          <h2 className={k.title}>Profit &amp; loss · {fmtDate(str(d.from))} – {fmtDate(new Date(new Date(str(d.to)).getTime() - 1).toISOString())}</h2>
          <div className={k.lines}>
            <div><span>Sales (before GST)</span><strong>{money(n(d.sales))}</strong></div>
            <div><span>− Stock bought</span><strong>{money(n(d.purchases))}</strong></div>
            <div><span>− Running costs</span><strong>{money(n(d.expenses))}</strong></div>
            {n(d.otherIncome) !== 0 && <div><span>+ Other income</span><strong>{money(n(d.otherIncome))}</strong></div>}
            <div className={n(d.net) >= 0 ? k.netGood : k.netBad}><span>Net profit</span><strong>{money(n(d.net))}</strong></div>
          </div>
          <Link to="/accounting/profit-loss" className={k.link}>Open Profit &amp; Loss →</Link>
        </div>
      );
    case 'gst':
      return (
        <div className={c.card}>
          <h2 className={k.title}>GST · {str(d.month)}</h2>
          <div className={k.lines}>
            <div><span>GST collected on sales</span><strong>{money(n(d.collected))}</strong></div>
            <div><span>− GST paid on purchases</span><strong>{money(n(d.paid))}</strong></div>
            <div className={k.netBad}><span>GST to pay by {fmtDate(str(d.dueDate))}</span><strong>{money(n(d.net))}</strong></div>
          </div>
          <Link to="/gst" className={k.link}>Open GST Summary →</Link>
        </div>
      );
    case 'table': {
      const moneyCols = new Set((d.money as number[]) ?? []);
      return (
        <div className={c.card}>
          <h2 className={k.title}>{str(d.title)}</h2>
          <table className={c.table}><thead><tr>{((d.columns as string[]) ?? []).map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
            {((d.rows as unknown[][]) ?? []).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{moneyCols.has(j) ? money(n(v)) : str(v)}</td>)}</tr>)}
          </tbody></table>
          {((d.rows as unknown[]) ?? []).length === 0 && <div className={k.note}>Nothing to show.</div>}
        </div>
      );
    }
    case 'reorder': {
      const items = (d.items as D[]) ?? [];
      return (
        <div className={c.card}>
          <h2 className={k.title}>What to order</h2>
          {items.length === 0 ? <div className={k.note}>Nothing needs ordering right now.</div> : (
            <table className={c.table}><thead><tr><th>Product</th><th>In stock</th><th>Order</th><th>Why</th></tr></thead><tbody>
              {items.map((x) => <tr key={str(x.productId)}><td>{str(x.name)}</td><td>{qty(n(x.stock))}</td><td><strong>{qty(n(x.suggest))}</strong></td><td>{str(x.why)}</td></tr>)}
            </tbody></table>
          )}
          <Link to="/ai-sathi/stock-advice" className={k.link}>Open stock advice →</Link>
        </div>
      );
    }
    case 'file':
      return <div className={k.file}>📄 {str(d.name)} · {(n(d.sizeBytes) / 1024).toFixed(0)} KB</div>;
    case 'import':
      return <Link className={cx(c.btn, c.secondary)} to={`/ai-sathi/import/${str(d.operationId)}`}>Open import preview →</Link>;
    case 'ai_unavailable':
      return (
        <div className={k.note}>
          AI chat needs an AI service key on the server. Meanwhile: <Link to="/ai-sathi/import">import from Excel</Link>, <Link to="/sales">make a bill</Link> or <Link to="/inventory">update stock</Link>.
        </div>
      );
    case 'error':
      return <div className={k.fail}>The AI service didn’t answer. Please try again.</div>;
  }
  return null;
}

function doneText(t: string, d: D, op: OpSummary): string {
  const r = op.result ?? {};
  switch (t) {
    case 'product_confirm': return `${str(d.name)} was added to your products.`;
    case 'stock_update': return `${str(r.name ?? d.product)} now has ${qty(n(r.stock))} ${str(r.unit ?? d.unit)} in stock.`;
    case 'purchase_confirm': return `Stock updated. ${money(n(r.due))} added to what you owe ${str(r.supplier)}.`;
    case 'party_confirm': return `${str(d.name)} was added.`;
    case 'sale_confirm': return `Bill ${str(r.number)} saved for ${money(n(r.total))}. Stock was reduced.`;
    case 'product_remove': return d.mode === 'delete' ? 'The product was removed.' : 'Hidden from billing.';
    default: return 'Saved.';
  }
}
