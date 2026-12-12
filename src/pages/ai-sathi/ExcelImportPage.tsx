import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AIComposer } from '@/components/ai/AIComposer';
import { AIReply, chat, Pill, Spinner, UserMessage, type PillTone } from '@/components/ai/ChatParts';
import { Icon } from '@/components/ui/Icon';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { aiApi } from '@/services/erpService';
import type { ImportRecord, ImportView, RowKind } from '@/types/erp';
import { cx } from '@/utils/format';
import { money, qty, when } from '@/utils/money';
import s from './ExcelImportPage.module.css';

/**
 * The Excel/CSV import conversation. The server reads the file, matches columns and checks every
 * row; nothing is saved until the user presses "Confirm and Import" (an AI Sathi operation).
 */

type Step = 1 | 2 | 3 | 4 | 5;
type Tab = 'all' | 'new' | 'upd' | 'att';

const STEP_NAMES = ['Upload', 'Analyze', 'Review', 'Confirm', 'Done'] as const;
const RESULT: Record<RowKind, [string, PillTone]> = {
  new: ['New', 'ok'], upd: ['Will update', 'info'], fix: ['Needs fix', 'bad'], dup: ['Duplicate', 'wait'],
};
const SHEET = /\.(xlsx|xls|csv)$/i;
const LABEL = { products: 'products', customers: 'customers', suppliers: 'suppliers' } as const;

export function ExcelImportPage() {
  const { id } = useParams();
  if (!id) return <ImportStart />;
  return <ImportJob id={id} />;
}

/** No file yet: pick one (products, customers or suppliers). */
function ImportStart() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<'products' | 'customers' | 'suppliers'>('products');
  const upload = useMutation({ mutationFn: (f: File) => aiApi.startImport(f, kind), onSuccess: (v) => navigate(`/ai-sathi/import/${v.operationId}`, { replace: true }) });
  const pick = (fs: File[]) => { const f = fs.find((x) => SHEET.test(x.name)); if (f) upload.mutate(f); };
  return (
    <>
      <header className={s.header}>
        <div className={s.headRow}>
          <div className={s.headTitle}><h1>Import from Excel or CSV</h1><span>Bulk product, customer or supplier import</span></div>
          <Pill tone="info">Choose a file</Pill>
        </div>
      </header>
      <div className={s.thread}>
        <AIReply>
          <span>Send me your list as an Excel (.xlsx) or CSV file, up to 10 MB. I’ll match the columns and show you every row before anything is saved.</span>
          <div className={s.actions}>
            {(['products', 'customers', 'suppliers'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} className={cx(chat.btn, kind === k ? chat.primary : chat.secondary)} onClick={() => setKind(k)}>
                {k === 'products' ? 'Products & stock' : k === 'customers' ? 'Customers & udhaar' : 'Suppliers'}
              </button>
            ))}
          </div>
          <div className={s.actions}>
            <button type="button" className={cx(chat.btn, chat.orange)} onClick={() => input.current?.click()} disabled={upload.isPending}>Choose file</button>
          </div>
          <input ref={input} type="file" hidden accept=".xlsx,.csv,.xls" onChange={(e) => { if (e.target.files) pick(Array.from(e.target.files)); e.target.value = ''; }} />
          {upload.isPending && <Loading compact label="Reading your file…" />}
          <ErrorBanner error={upload.error} />
        </AIReply>
      </div>
      <AIComposer placeholder="Drop your Excel or CSV file here…" onFiles={pick} onSend={(t) => navigate(ROUTES.aiAsk, { state: { prompt: t } })} />
    </>
  );
}

function ImportJob({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('all');
  const [confirmStep, setConfirmStep] = useState(false);
  const [prices, setPrices] = useState<Record<number, string>>({});
  const job = useQuery({ queryKey: ['ai', 'import', id, tab], queryFn: () => aiApi.import(id, tab), placeholderData: (p) => p });
  const save = (v: ImportView) => { qc.setQueryData(['ai', 'import', id, tab], v); qc.invalidateQueries({ queryKey: ['ai', 'import', id] }); };
  const remap = useMutation({ mutationFn: (m: { index: number; field: string }) => aiApi.updateImport(id, { mapping: [m] }), onSuccess: save });
  const fix = useMutation({ mutationFn: (f: { row: number; sellingPrice: number }) => aiApi.updateImport(id, { fixes: [f] }), onSuccess: save });
  const confirm = useMutation({ mutationFn: () => aiApi.confirm(id), onSuccess: () => qc.invalidateQueries() });
  const undo = useMutation({ mutationFn: () => aiApi.undoImport(id), onSuccess: () => qc.invalidateQueries() });
  const skipped = useMutation({ mutationFn: () => aiApi.skippedRows(id) });

  if (job.isLoading) return <div className={s.thread}><Loading label="Opening import…" /></div>;
  if (job.isError || !job.data) return <div className={s.thread}><ErrorState error={job.error} onRetry={() => job.refetch()} /></div>;
  const v = job.data;
  const t = v.totals;
  const label = LABEL[v.kind];
  const done = v.status === 'completed';
  const step: Step = done ? 5 : v.status === 'failed' ? 4 : confirmStep ? 4 : 3;
  const importing = confirm.isPending || v.status === 'processing';
  const status: [string, PillTone] = importing ? ['Processing operation…', 'info']
    : v.undone ? ['Import undone', 'info']
    : done ? ['Successfully completed', 'ok']
    : v.status === 'failed' ? ['Import failed', 'bad']
    : v.status === 'cancelled' ? ['Cancelled', 'info']
    : step === 4 ? ['Awaiting confirmation', 'wait'] : ['Validating records', 'info'];
  const nSkip = t.duplicates + t.fix;
  const nDone = t.new + t.update;
  const tabs: [Tab, string][] = [['all', `All rows · ${t.found}`], ['new', `New · ${t.new}`], ['upd', `Will update · ${t.update}`], ['att', `Needs attention · ${nSkip}`]];
  const unsure = v.mapping.filter((m) => !m.sure && m.field !== 'skip').map((m) => m.column);
  const checks: [string, string][] = [
    ['Reading rows', `${v.dataRows} rows`],
    ['Matching your columns', `${v.mapping.filter((m) => m.field !== 'skip').length} of ${v.mapping.length} columns`],
    [`Comparing with your ${v.existing} saved ${label}`, `${t.update} already exist`],
    ['Checking prices, quantities and duplicates', `${t.fix} need a fix · ${t.duplicates} duplicates`],
  ];
  const r1 = result(v);

  return (
    <>
      <header className={s.header}>
        <div className={s.headRow}>
          <div className={s.headTitle}><h1>Import {v.fileName}</h1><span>Bulk {label} import · started {when(v.createdAt)}</span></div>
          <Pill tone={status[1]}>{status[0]}</Pill>
        </div>
        <ol aria-label="Import steps" className={s.steps}>
          {STEP_NAMES.map((name, i) => {
            const k = (i + 1) as Step;
            const isDone = k < step;
            return (
              <li key={name}>
                <button type="button" disabled={done || k < 3 || (k === 5 && !done)} onClick={() => setConfirmStep(k === 4)} aria-current={k === step ? 'step' : undefined}
                  className={cx(s.step, k === step && s.stepCur, isDone && s.stepDone)}>
                  <span className={s.num}>{isDone ? '✓' : k}</span>{name}
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <div className={s.thread}>
        <UserMessage>Please add the {label} in this file to DukanSathi.</UserMessage>
        <div className={cx(chat.card, s.fileCard)}>
          <div className={s.fileRow}>
            <span className={s.xlsx}>{v.fileName.toLowerCase().endsWith('.csv') ? 'CSV' : 'XLSX'}</span>
            <div className={s.fileName}><strong>{v.fileName}</strong><span>{(v.sizeBytes / 1024).toFixed(0)} KB · {v.dataRows} rows · {v.headers.length} columns</span></div>
            <Pill tone="ok">✓ Uploaded</Pill>
          </div>
          <div className={s.progress}><div /></div>
          <div className={s.rawWrap}>
            <table className={cx(chat.table, s.raw)}>
              <thead><tr>{v.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>{v.preview.map((r, i) => <tr key={i}>{v.headers.map((_, j) => <td key={j}>{r[j] ?? ''}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <span className={s.caption}>File preview · first {v.preview.length} of {v.dataRows} rows</span>
        </div>

        <AIReply>
          <span>I read your file and checked each row.</span>
          <div className={cx(chat.card, s.checks)}>
            {checks.map(([l, r]) => (
              <div key={l} className={s.check}><span className={s.tick}>✓</span><span>{l}</span><span className={s.checkResult}>{r}</span></div>
            ))}
          </div>
        </AIReply>

        <AIReply>
          <span>
            Here's how I matched your columns.
            {unsure.length > 0 && <> I'm not fully sure about <strong>{unsure.join(', ')}</strong>, so please check.</>}
          </span>
          <div className={cx(chat.card, s.tableCard)}>
            <table className={cx(chat.table, s.mapTable)}>
              <thead><tr><th>Your column</th><th>Saved in DukanSathi as</th><th>Example</th><th>Match</th></tr></thead>
              <tbody>
                {v.mapping.map((m) => (
                  <tr key={m.index} className={m.sure || m.field === 'skip' ? undefined : s.unsure}>
                    <td style={{ fontWeight: 600 }}>{m.column}</td>
                    <td>
                      <label htmlFor={`map${m.index}`} className="sr-only">Field for {m.column}</label>
                      <select id={`map${m.index}`} className={s.select} value={m.field} disabled={v.status !== 'awaiting_confirmation' || remap.isPending}
                        onChange={(e) => remap.mutate({ index: m.index, field: e.target.value })}>
                        {v.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                        <option value="skip">Don't import</option>
                      </select>
                    </td>
                    <td style={{ color: 'var(--muted)' }}>{m.example}</td>
                    <td><Pill tone={m.field === 'skip' ? 'info' : m.sure ? 'ok' : 'wait'}>{m.field === 'skip' ? 'Not used' : m.sure ? 'Sure' : 'Please check'}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ErrorBanner error={remap.error} />
          <span>And here are your {label}. I checked each row against your {v.existing} saved {label}:</span>
          <div role="tablist" aria-label="Filter rows" className={s.tabs}>
            {tabs.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={cx(s.tab, tab === k && s.tabOn)} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <div className={cx(chat.card, s.tableCard)}>
            {v.kind === 'products' ? (
              <table className={cx(chat.table, s.rowsTable)}>
                <thead><tr><th>Product name</th><th>SKU</th><th>Category</th><th className={s.right}>Buy ₹</th><th className={s.right}>Sell ₹</th><th className={s.right}>Qty</th><th>Unit</th><th>Result</th></tr></thead>
                <tbody>
                  {v.records.map((r) => (
                    <tr key={r.row} className={r.kind === 'fix' ? s.rowFix : r.kind === 'dup' ? s.rowDup : undefined}>
                      <td><div style={{ fontWeight: 600 }}>{r.name || '—'}</div><RowNote r={r} /></td>
                      <td className={r.sku ? undefined : s.missing}>{r.sku || 'missing'}</td>
                      <td className={r.category ? undefined : s.missing}>{r.category || 'missing'}</td>
                      <td className={s.right}>{r.purchasePrice !== null ? money(r.purchasePrice) : '—'}</td>
                      <td className={s.right}>
                        {r.fixField === 'sellingPrice' && v.status === 'awaiting_confirmation' ? (
                          <form onSubmit={(e) => { e.preventDefault(); const p = Number(prices[r.row]); if (p > 0) fix.mutate({ row: r.row, sellingPrice: p }); }}>
                            <label htmlFor={`fix${r.row}`} className="sr-only">Selling price for {r.name}</label>
                            <input id={`fix${r.row}`} type="number" inputMode="decimal" min="0" step="0.01" placeholder="Add" className={s.priceInput} value={prices[r.row] ?? ''}
                              onChange={(e) => setPrices((p) => ({ ...p, [r.row]: e.target.value }))}
                              onBlur={() => { const p = Number(prices[r.row]); if (p > 0) fix.mutate({ row: r.row, sellingPrice: p }); }} />
                          </form>
                        ) : r.sellingPrice !== null ? money(r.sellingPrice) : '—'}
                      </td>
                      <td className={cx(s.right, r.stock < 0 && s.missing)}>{qty(r.stock)}</td>
                      <td>{r.unit}</td>
                      <td><Pill tone={RESULT[r.kind][1]}>{RESULT[r.kind][0]}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className={cx(chat.table, s.rowsTable)}>
                <thead><tr><th>Name</th><th>Mobile</th><th>City</th><th>GSTIN</th><th className={s.right}>{v.kind === 'customers' ? 'Owes you' : 'You owe'}</th><th>Result</th></tr></thead>
                <tbody>
                  {v.records.map((r) => (
                    <tr key={r.row} className={r.kind === 'fix' ? s.rowFix : r.kind === 'dup' ? s.rowDup : undefined}>
                      <td><div style={{ fontWeight: 600 }}>{r.name || '—'}</div><RowNote r={r} /></td>
                      <td>{r.mobile || '—'}</td><td>{r.city || '—'}</td><td>{r.gstin || '—'}</td>
                      <td className={s.right}>{money(r.opening)}</td>
                      <td><Pill tone={RESULT[r.kind][1]}>{RESULT[r.kind][0]}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {v.records.length === 0 && <p className={s.note} style={{ padding: 12 }}>No rows in this view.</p>}
          </div>
          <ErrorBanner error={fix.error} />
          <span className={s.note}>Showing {v.records.length} of {v.recordsTotal} rows · fix a price here, or fix your file and upload again</span>
          {step === 3 && v.status === 'awaiting_confirmation' && (
            <div className={s.actions}><button type="button" className={cx(chat.btn, chat.primary)} onClick={() => setConfirmStep(true)}>Looks good → Continue</button></div>
          )}
        </AIReply>

        {(step >= 4 || v.status !== 'awaiting_confirmation') && (
          <AIReply>
            <div className={cx(chat.card, s.summary, done && s.summaryDone)}>
              <div className={s.summaryHead}>
                <h2>I found {t.found} {label} in your file.</h2>
                <Pill tone={done ? 'ok' : v.status === 'awaiting_confirmation' ? 'wait' : 'info'}>{done ? '✓ Confirmed by you' : v.status === 'awaiting_confirmation' ? 'Awaiting your confirmation' : status[0]}</Pill>
              </div>
              <div className={s.stats}>
                <div className={cx(s.stat, s.sNew)}><span>New {label}</span><b>{t.new}</b><small>will be created</small></div>
                <div className={cx(s.stat, s.sUpd)}><span>Already saved</span><b>{t.update}</b><small>will be updated</small></div>
                <div className={cx(s.stat, s.sDup)}><span>Duplicate rows</span><b>{t.duplicates}</b><small>will be skipped</small></div>
                <div className={cx(s.stat, s.sFix)}><span>Need correction</span><b>{t.fix}</b><small>skipped unless fixed</small></div>
              </div>
              {v.status === 'awaiting_confirmation' && (
                <p className={s.confirmText}>
                  {nDone} {label} will be saved{v.kind === 'products' ? ' and stock updated' : ''}. The {nSkip} rows needing attention will be skipped unless you fix them. <strong>Nothing has been saved yet.</strong>
                </p>
              )}
              {v.status === 'failed' && <p className={s.confirmText} role="alert">{v.failureReason}</p>}
              {v.status === 'awaiting_confirmation' && !importing && (
                <div className={s.actions}>
                  <button type="button" className={cx(chat.btn, chat.orange, s.big, s.bigText)} disabled={nDone === 0} onClick={() => confirm.mutate()}>Confirm and Import</button>
                  <button type="button" className={cx(chat.btn, chat.secondary, s.big)} onClick={() => { setConfirmStep(false); setTab('att'); }}>Review Data</button>
                </div>
              )}
              {importing && (
                <div role="status" className={s.processing}>
                  <div><Spinner />Processing… saving {label}{v.kind === 'products' ? ' and updating stock' : ''}</div>
                  <div className={s.bar}><div /></div>
                </div>
              )}
              <ErrorBanner error={confirm.error} />
            </div>
          </AIReply>
        )}

        {done && (
          <>
            <UserMessage>Confirm and Import</UserMessage>
            <AIReply>
              <div role="status" className={cx(chat.card, s.done)}>
                <div className={s.doneHead}>
                  <span className={s.doneIcon}><Icon name="check" size={26} strokeWidth={3} /></span>
                  <h2>{v.undone ? 'This import was undone.' : `Successfully imported ${r1.created + r1.updated} ${label}!`}</h2>
                </div>
                <div className={s.stats}>
                  <div className={s.result}><span>Created</span><b>{r1.created}</b></div>
                  <div className={s.result}><span>Updated</span><b>{r1.updated}</b></div>
                  {v.kind === 'products' && <div className={s.result}><span>Stock units added</span><b>{qty(r1.unitsAdded).toLocaleString()}</b></div>}
                  <div className={cx(s.result, s.resultBad)}><span>Skipped records</span><b>{r1.skipped}</b></div>
                </div>
                {!v.undone && <p className={s.confirmText}>Stock value, Dashboard and Reports are already updated. You can undo this import for the next 24 hours.</p>}
                <div className={s.actions}>
                  <Link to={v.kind === 'products' ? ROUTES.inventory : ROUTES.aiCustomers} className={cx(chat.btn, chat.primary)}>{v.kind === 'products' ? 'View updated inventory' : `Ask about your ${label}`}</Link>
                  {r1.skipped > 0 && <button type="button" className={cx(chat.btn, chat.secondary)} onClick={() => skipped.mutate()}>Download skipped rows</button>}
                  {!v.undone && <button type="button" className={cx(chat.btn, chat.secondary)} disabled={undo.isPending} onClick={() => undo.mutate()}>Undo import</button>}
                </div>
                <ErrorBanner error={undo.error ?? skipped.error} />
              </div>
            </AIReply>
          </>
        )}
      </div>

      <AIComposer placeholder="Ask about this import, or drop another file…"
        onSend={(text) => navigate(ROUTES.aiAsk, { state: { prompt: text } })}
        onFiles={(fs) => { const f = fs.find((x) => SHEET.test(x.name)); if (f) aiApi.startImport(f, v.kind).then((n) => navigate(`/ai-sathi/import/${n.operationId}`)); }} />
    </>
  );
}

function RowNote({ r }: { r: ImportRecord }) {
  const text = r.kind === 'upd' ? r.matchNote : (r.issues ?? []).join(' · ');
  return text ? <div className={s.issue}>{text}</div> : null;
}

function result(v: ImportView) {
  const r = v.result ?? {};
  return { created: Number(r.created ?? 0), updated: Number(r.updated ?? 0), skipped: Number(r.skipped ?? 0), unitsAdded: Number(r.unitsAdded ?? 0) };
}
