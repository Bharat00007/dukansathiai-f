import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AIComposer } from '@/components/ai/AIComposer';
import { ChatCard } from '@/components/ai/Cards';
import { chat, Pill } from '@/components/ai/ChatParts';
import { Markdown } from '@/components/ai/Markdown';
import { Icon } from '@/components/ui/Icon';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { aiApi } from '@/services/erpService';
import type { AIMessage, ChatMode, Citation, OpSummary } from '@/types/erp';
import { cx } from '@/utils/format';
import { when } from '@/utils/money';
import s from './ConversationPage.module.css';

export type Topic = 'ask' | 'product' | 'customer' | 'purchase' | 'advice' | 'docs';

const TOPICS: Record<Topic, { title: string; sub: string; examples: string[] }> = {
  ask: { title: 'Ask about your business', sub: 'Sales, profit, GST and udhaar — answered from your own records', examples: ['How much did I sell today?', 'What was my profit last month?', 'Show my GST summary for this month', 'Which products sell the most?'] },
  product: { title: 'Products & stock', sub: 'Add products, change prices, update stock', examples: ['Add Wireless Mouse, buy ₹250, sell ₹399, 50 in stock', 'Increase the stock of Parle-G by 20 packets', 'Change the price of Tata Salt to ₹30', 'Which products are running low?'] },
  customer: { title: 'Customers & udhaar', sub: 'Add customers, see who owes you, record payments', examples: ['Who owes me money?', 'Add customer Rahul Traders, 9876543210, Nagpur', 'Sunita Patil paid ₹500 by UPI', 'What does Rahul Traders owe me?'] },
  purchase: { title: 'Suppliers & purchases', sub: 'Add suppliers, record stock you bought, pay suppliers', examples: ['Add supplier ABC Distributors, 9822012345', 'Record a purchase of 100 Wireless Mouse at ₹250 from ABC Distributors', 'Show pending supplier payments', 'Paid ABC Distributors ₹5,000 by bank transfer'] },
  advice: { title: 'Stock advice', sub: 'What to reorder and what sells slowly', examples: ['What should I reorder this week?', 'Which products sell slowly?'] },
  docs: { title: 'Ask your documents', sub: 'Answers from your uploaded PDFs, with page links', examples: ['Summarise my supplier agreement', 'What is the return policy?', 'What are the payment terms?', 'मराठीत सांगा: परतावा धोरण काय आहे?'] },
};

const MODES: { k: ChatMode; label: string; hint: string }[] = [
  { k: 'general', label: 'Shop & general', hint: 'Your shop records and general help' },
  { k: 'pdf', label: 'My PDFs', hint: 'Only from your uploaded documents' },
  { k: 'hybrid', label: 'Both', hint: 'Documents first, general knowledge marked separately' },
];

const SHEET = /\.(xlsx|xls|csv)$/i;

export function ConversationPage({ topic = 'ask' }: { topic?: Topic }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const state = (location.state ?? {}) as { prompt?: string; listen?: boolean; pickFile?: boolean; mode?: ChatMode };
  const [pending, setPending] = useState<string | null>(null);
  const [busyOp, setBusyOp] = useState<string | null>(null);
  const [fileError, setFileError] = useState<unknown>(null);
  const [newMode, setNewMode] = useState<ChatMode>(state.mode ?? (topic === 'docs' ? 'pdf' : 'general'));
  const [copied, setCopied] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<{ text: string; n: number } | null>(null);
  const sentInitial = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);

  const conv = useQuery({ queryKey: ['ai', 'conversation', id], queryFn: () => aiApi.conversation(id!), enabled: !!id });
  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: aiApi.status, staleTime: 300_000 });
  // the mode for the next question: the chat's saved mode (loaded below) unless the user switches it
  const mode: ChatMode = newMode;

  const send = useMutation({
    mutationFn: (text: string) => aiApi.send(text, id, id ? undefined : topic, mode),
    onMutate: (text) => setPending(text),
    onSettled: () => setPending(null),
    // busy or rate-limited: the message goes back into the box so nothing typed is lost
    onError: (_e, text) => setUnsent((u) => ({ text, n: (u?.n ?? 0) + 1 })),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ai'] });
      if (!id) navigate(`/ai-sathi/c/${res.conversationId}`, { replace: false });
    },
  });

  const regen = useMutation({
    mutationFn: () => aiApi.regenerate(id!),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'conversation', id] }),
  });

  const rename = useMutation({
    mutationFn: (title: string) => aiApi.rename(id!, title),
    onSuccess: () => { setEditing(null); qc.invalidateQueries({ queryKey: ['ai'] }); },
  });

  const remove = useMutation({
    mutationFn: () => aiApi.removeConversation(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai', 'conversations'] }); navigate(ROUTES.aiSathi, { replace: true }); },
  });

  const act = useMutation({
    mutationFn: ({ op, ok }: { op: string; ok: boolean }) => (ok ? aiApi.confirm(op) : aiApi.cancel(op)),
    onMutate: ({ op }) => setBusyOp(op),
    onSettled: () => setBusyOp(null),
    onSuccess: () => qc.invalidateQueries(), // stock, money and lists may all have changed
  });

  const upload = useMutation({
    mutationFn: (f: File) => aiApi.startImport(f),
    onSuccess: (v) => navigate(`/ai-sathi/import/${v.operationId}`),
    onError: setFileError,
  });

  const openCite = useMutation({ mutationFn: (c: Citation) => aiApi.openDocument(c.documentId, c.page) });

  const files = (fs: File[]) => {
    setFileError(null);
    const sheet = fs.find((f) => SHEET.test(f.name));
    if (sheet) upload.mutate(sheet);
    else if (fs[0]) navigate(ROUTES.aiScan, { state: { file: fs[0] } });
  };

  useEffect(() => {
    if (!sentInitial.current && state.prompt) {
      sentInitial.current = true;
      send.mutate(state.prompt);
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // an existing chat's mode comes from the server; switching it applies to the next question
  useEffect(() => { if (conv.data?.conversation.mode) setNewMode(conv.data.conversation.mode); }, [conv.data?.conversation.id, conv.data?.conversation.mode]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [conv.data, pending]);

  const t = TOPICS[(conv.data?.conversation.topic as Topic) ?? topic] ?? TOPICS.ask;
  const messages: AIMessage[] = conv.data?.conversation.messages ?? [];
  const ops: Record<string, OpSummary> = conv.data?.operations ?? {};
  const groups = groupMessages(messages);
  const lastAi = [...groups].reverse().find((g) => g.role === 'assistant');
  const canRegen = Boolean(id && lastAi && groups[groups.length - 1] === lastAi && !lastAi.items.some((m) => m.operationId));
  const docsOk = status.data?.knowledge != null;

  const copy = async (g: { items: AIMessage[] }) => {
    const text = g.items.map((m) => m.text).filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(text); setCopied(g.items[0]!.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <>
      <header className={s.header}>
        <div className={s.headTitle}>
          {editing != null ? (
            <form className={s.renameForm} onSubmit={(e) => { e.preventDefault(); if (editing.trim()) rename.mutate(editing.trim()); }}>
              <label htmlFor="convtitle" className="sr-only">Conversation name</label>
              <input id="convtitle" value={editing} maxLength={80} autoFocus onChange={(e) => setEditing(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} />
              <button type="submit" className={cx(chat.btn, chat.primary)} disabled={rename.isPending}>Save</button>
              <button type="button" className={cx(chat.btn, chat.secondary)} onClick={() => setEditing(null)}>Cancel</button>
            </form>
          ) : <h1>{conv.data?.conversation.title ?? t.title}</h1>}
          <span>{conv.data ? `${t.title} · ${when(conv.data.conversation.updatedAt)}` : t.sub}</span>
        </div>
        <div className={s.headRight}>
          {status.data && !status.data.connected
            ? <Pill tone="wait">AI chat not connected</Pill>
            : <Pill tone="ok"><span className={s.readyDot} />Ready · English, हिंदी, मराठी</Pill>}
          {id && conv.data && editing == null && (
            <>
              <button type="button" className={s.iconBtn} aria-label="Rename conversation" title="Rename" onClick={() => setEditing(conv.data!.conversation.title)}><Icon name="edit" size={18} /></button>
              <button type="button" className={s.iconBtn} aria-label="Delete conversation" title="Delete"
                onClick={() => { if (window.confirm('Delete this conversation? Changes you already confirmed stay saved.')) remove.mutate(); }}><Icon name="trash" size={18} /></button>
            </>
          )}
        </div>
        {docsOk && (
          <div className={s.modes} role="radiogroup" aria-label="Answer from">
            {MODES.map((m) => (
              <button key={m.k} type="button" role="radio" aria-checked={mode === m.k} aria-label={m.label} aria-description={m.hint} title={m.hint} className={cx(s.mode, mode === m.k && s.modeOn)} onClick={() => setNewMode(m.k)}>
                {m.k === 'pdf' && <Icon name="file" size={16} />}{m.label}
              </button>
            ))}
            {mode !== 'general' && <Link to={ROUTES.aiDocuments} className={s.docsLink}>Manage documents →</Link>}
          </div>
        )}
      </header>

      <div className={s.thread}>
        {id && conv.isLoading && <Loading label="Opening conversation…" />}
        {id && conv.isError && <ErrorState error={conv.error} onRetry={() => conv.refetch()} />}

        {!id && (
          <div className={s.intro}>
            <div className={chat.aiRow}>
              <span className={chat.aiAvatar} aria-hidden="true"><Icon name="sparkle" size={22} /></span>
              <div className={chat.aiBody}>
                <span>{mode === 'pdf'
                  ? 'Ask about your uploaded PDFs. I answer only from them and link each answer to its page.'
                  : 'Tell me what you need. I’ll use your shop’s records and always ask before changing anything.'}</span>
                <div className={s.examples}>
                  {(mode === 'general' ? t : TOPICS.docs).examples.map((e) => <button key={e} type="button" className={cx(chat.btn, chat.secondary)} onClick={() => send.mutate(e)} disabled={send.isPending}>{e}</button>)}
                </div>
                {topic === 'purchase' && <Link className={s.link} to={ROUTES.aiScan}>Have a supplier bill? Scan it instead →</Link>}
              </div>
            </div>
          </div>
        )}

        {groups.map((g) =>
          g.role === 'user' ? (
            g.items.map((m) => m.cardType === 'file'
              ? <ChatCard key={m.id} m={m} />
              : <div key={m.id} className={chat.userMsg}>{m.text}</div>)
          ) : (
            <div key={g.items[0]!.id} className={chat.aiRow}>
              <span className={chat.aiAvatar} aria-hidden="true"><Icon name="sparkle" size={22} /></span>
              <div className={chat.aiBody}>
                {g.items.map((m) => (
                  <div key={m.id} className={s.part}>
                    {m.text && <Markdown text={m.text} citations={m.citations} onCite={(c) => openCite.mutate(c)} />}
                    {m.citations && m.citations.length > 0 && (
                      <ul className={s.sources} aria-label="Sources">
                        {m.citations.map((c) => (
                          <li key={c.n}>
                            <button type="button" className={s.source} onClick={() => openCite.mutate(c)} title={c.snippet} aria-label={`Source ${c.n}: ${c.name}, page ${c.page}`}>
                              <span className={s.sourceN}>{c.n}</span>
                              <span className={s.sourceName}>{c.name}</span>
                              <span className={s.sourcePage}>page {c.page}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {m.cardType && (
                      <ChatCard m={m} op={m.operationId ? ops[m.operationId] : undefined} busy={busyOp === m.operationId}
                        onConfirm={(op) => act.mutate({ op, ok: true })} onCancel={(op) => act.mutate({ op, ok: false })} />
                    )}
                  </div>
                ))}
                {g.items.some((m) => m.text) && (
                  <div className={s.msgActions}>
                    <button type="button" className={s.actBtn} onClick={() => void copy(g)}><Icon name={copied === g.items[0]!.id ? 'check' : 'copy'} size={16} />{copied === g.items[0]!.id ? 'Copied' : 'Copy'}</button>
                    {g === lastAi && canRegen && (
                      <button type="button" className={s.actBtn} onClick={() => regen.mutate()} disabled={regen.isPending || send.isPending}>
                        <Icon name="refresh" size={16} />{regen.isPending ? 'Answering again…' : 'Regenerate'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ),
        )}

        {pending && (
          <>
            <div className={chat.userMsg}>{pending}</div>
            <div className={chat.aiRow}>
              <span className={chat.aiAvatar} aria-hidden="true"><Icon name="sparkle" size={22} /></span>
              <div role="status" className={s.thinking}><span className={chat.dot} /><span className={chat.dot} /><span className={chat.dot} />{mode === 'general' ? 'Checking your records…' : 'Reading your documents…'}</div>
            </div>
          </>
        )}
        <ErrorBanner error={send.error ?? act.error ?? regen.error ?? rename.error ?? remove.error ?? openCite.error ?? fileError} />
        {upload.isPending && <Loading compact label="Reading your file…" />}
        <div ref={bottom} />
      </div>

      <AIComposer
        placeholder={mode === 'pdf' ? 'Ask about your documents…' : undefined}
        onSend={(text) => send.mutate(text)} onFiles={mode === 'pdf' ? undefined : files} busy={send.isPending || regen.isPending}
        autoListen={state.listen} autoPick={state.pickFile} serverVoice={Boolean(status.data?.speech?.connected)} showChips={mode !== 'pdf'} restore={unsent}
      />
    </>
  );
}

/** Consecutive messages from the same side are shown together. */
function groupMessages(ms: AIMessage[]) {
  const out: { role: AIMessage['role']; items: AIMessage[] }[] = [];
  for (const m of ms) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.items.push(m);
    else out.push({ role: m.role, items: [m] });
  }
  return out;
}
