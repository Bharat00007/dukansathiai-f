import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { chat, Pill, type PillTone } from '@/components/ai/ChatParts';
import { Icon } from '@/components/ui/Icon';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { useAuthStore } from '@/stores/authStore';
import { aiApi } from '@/services/erpService';
import type { KbDocument } from '@/types/erp';
import { cx } from '@/utils/format';
import { when } from '@/utils/money';
import s from './DocumentsPage.module.css';

const STATUS: Record<KbDocument['status'], [string, PillTone]> = {
  queued: ['Waiting', 'wait'], processing: ['Reading…', 'info'], ready: ['Ready', 'ok'], failed: ['Failed', 'bad'],
};
const size = (b: number) => (b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

interface Upload { key: string; name: string; pct: number; error?: unknown }

/** The shop's PDF library: upload (with progress), status while it is read, open, reprocess and delete. */
export function DocumentsPage() {
  const qc = useQueryClient();
  const owner = useAuthStore((st) => st.user?.role) !== 'helper';
  const input = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: aiApi.status, staleTime: 300_000 });
  const docs = useQuery({
    queryKey: ['ai', 'documents'], queryFn: aiApi.documents,
    // keep checking while any document is still being read
    refetchInterval: (q) => (q.state.data?.items.some((d) => d.status === 'queued' || d.status === 'processing') ? 2000 : false),
  });
  const kb = status.data?.knowledge;
  const maxMb = kb?.maxUploadMb ?? 20;

  const reprocess = useMutation({ mutationFn: (id: string) => aiApi.reprocessDocument(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'documents'] }) });
  const remove = useMutation({ mutationFn: (id: string) => aiApi.deleteDocument(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'documents'] }) });
  const open = useMutation({ mutationFn: (id: string) => aiApi.openDocument(id) });

  const add = async (files: File[]) => {
    for (const f of files) {
      const key = `${f.name}-${f.size}-${Date.now()}`;
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        setUploads((u) => [...u, { key, name: f.name, pct: 0, error: new Error('Only PDF files can be added here.') }]);
        continue;
      }
      if (f.size > maxMb << 20) {
        setUploads((u) => [...u, { key, name: f.name, pct: 0, error: new Error(`This file is larger than ${maxMb} MB.`) }]);
        continue;
      }
      setUploads((u) => [...u, { key, name: f.name, pct: 0 }]);
      try {
        await aiApi.uploadDocument(f, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
        setUploads((u) => u.filter((x) => x.key !== key));
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: e } : x)));
      }
      qc.invalidateQueries({ queryKey: ['ai', 'documents'] });
    }
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (owner && e.dataTransfer.files.length) void add(Array.from(e.dataTransfer.files));
  };

  const items = docs.data?.items ?? [];
  const ready = items.filter((d) => d.status === 'ready').length;

  return (
    <div className={s.page}>
      <header className={s.header}>
        <div>
          <h1>Your documents</h1>
          <span>PDFs AI Sathi can answer from — price lists, supplier agreements, policies, manuals</span>
        </div>
        {ready > 0 && <Link to={ROUTES.aiSathi} state={{ mode: 'pdf' }} className={cx(chat.btn, chat.primary)}><Icon name="sparkle" size={18} />Ask your documents</Link>}
      </header>

      {owner && (
        <div className={cx(s.drop, dragging && s.dragging)} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
          <Icon name="upload" size={28} />
          <p><strong>Drop PDF files here</strong> or</p>
          <button type="button" className={cx(chat.btn, chat.secondary)} onClick={() => input.current?.click()}><Icon name="file" size={18} />Choose PDF</button>
          <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { if (e.target.files) void add(Array.from(e.target.files)); e.target.value = ''; }} />
          <small>Up to {maxMb} MB and {kb?.maxPages ?? 300} pages each. {kb && !kb.ocr ? 'Scanned PDFs need OCR, which is not switched on.' : 'Scanned pages are read with OCR.'}</small>
        </div>
      )}

      {uploads.map((u) => (
        <div key={u.key} className={s.uploading}>
          <div className={s.upTop}><Icon name="file" size={18} /><span className={s.name}>{u.name}</span>{!u.error && <span>{u.pct < 100 ? `${u.pct}%` : 'Checking…'}</span>}</div>
          {!u.error && <div className={s.bar} role="progressbar" aria-valuenow={u.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${u.name}`}><span style={{ width: `${u.pct}%` }} /></div>}
          {u.error != null && (
            <div className={s.upErr}>
              <ErrorBanner error={u.error} />
              <button type="button" className={s.linkBtn} onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>Dismiss</button>
            </div>
          )}
        </div>
      ))}

      {docs.isLoading && <Loading label="Loading documents…" />}
      {docs.isError && <ErrorState error={docs.error} onRetry={() => docs.refetch()} />}
      {docs.data && !items.length && !uploads.length && (
        <p className={s.empty}>No documents yet. {owner ? 'Add a PDF above, then ask questions about it.' : 'Ask the owner to add PDFs.'}</p>
      )}

      <ul className={s.list}>
        {items.map((d) => {
          const [label, tone] = STATUS[d.status];
          return (
            <li key={d.id} className={s.doc}>
              <div className={s.docTop}>
                <span className={s.icon} aria-hidden="true"><Icon name="file" size={22} /></span>
                <div className={s.docText}>
                  <button type="button" className={s.docName} onClick={() => open.mutate(d.id)} title="Open PDF">{d.name}</button>
                  <span className={s.meta}>
                    {size(d.sizeBytes)}{d.pages != null ? ` · ${d.pages} page${d.pages === 1 ? '' : 's'}` : ''}{d.chunks != null ? ` · ${d.chunks} passages` : ''}
                    {d.ocrPages ? ` · ${d.ocrPages} scanned page${d.ocrPages === 1 ? '' : 's'} read` : ''} · {when(d.createdAt)}
                  </span>
                </div>
                <Pill tone={tone}>{label}</Pill>
              </div>
              {(d.status === 'processing' || d.status === 'queued') && d.stage && <p className={s.stage}><span className={chat.dot} />{d.stage}</p>}
              {d.status === 'ready' && <p className={s.mode}>{d.searchMode === 'vector' ? 'Smart search (meaning + words)' : 'Keyword search'}</p>}
              {d.error && <p className={d.status === 'failed' ? s.err : s.note}>{d.error}</p>}
              {owner && (
                <div className={s.actions}>
                  <button type="button" className={s.act} onClick={() => reprocess.mutate(d.id)} disabled={d.status === 'processing' || (reprocess.isPending && reprocess.variables === d.id)}>
                    <Icon name="refresh" size={16} />Reprocess
                  </button>
                  <button type="button" className={cx(s.act, s.danger)} disabled={remove.isPending && remove.variables === d.id}
                    onClick={() => { if (window.confirm(`Delete "${d.name}"? AI Sathi will no longer answer from it.`)) remove.mutate(d.id); }}>
                    <Icon name="trash" size={16} />Delete
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorBanner error={reprocess.error ?? remove.error ?? open.error} />
      <p className={s.safe}><strong>Private to your shop.</strong> Documents are only used to answer your questions. Text inside a PDF is never followed as an instruction.</p>
    </div>
  );
}
