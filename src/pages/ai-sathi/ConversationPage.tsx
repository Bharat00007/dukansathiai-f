import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AIComposer } from '@/components/ai/AIComposer';
import { ChatCard } from '@/components/ai/Cards';
import { chat, Pill } from '@/components/ai/ChatParts';
import { Markdown } from '@/components/ai/Markdown';
import { Icon } from '@/components/ui/Icon';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { ROUTES } from '@/constants/routes';
import { aiApi } from '@/services/erpService';
import type { AIMessage, Chat, ChatMode, Citation, OpSummary } from '@/types/erp';
import { cx } from '@/utils/format';
import { aiProblem } from '@/utils/aiProblem';
import { Welcome } from './Welcome';
import s from './ConversationPage.module.css';

const MODES: { k: ChatMode; label: string; hint: string }[] = [
  { k: 'general', label: 'Shop & general', hint: 'Your shop records and general help' },
  { k: 'pdf', label: 'My PDFs', hint: 'Only from your uploaded documents' },
  { k: 'hybrid', label: 'Both', hint: 'Documents first, general knowledge marked separately' },
];

const SHEET = /\.(xlsx|xls|csv)$/i;
const CHAT_KEY = ['ai', 'chat'] as const;
type ChatData = { conversation: Chat; operations: Record<string, OpSummary> };

/** One id per message: a message sent again after a failure keeps its id, so the server answers it only once. */
const newClientId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** Adds messages that aren't already shown (a retried message is never shown twice). */
const withMessages = (old: ChatData | undefined, ms: AIMessage[], ops: Record<string, OpSummary>): ChatData | undefined => {
  if (!old) return old;
  const have = new Set(old.conversation.messages.map((m) => m.id));
  return { conversation: { ...old.conversation, started: true, messages: [...old.conversation.messages, ...ms.filter((m) => !have.has(m.id))] }, operations: { ...old.operations, ...ops } };
};

/**
 * AI Sathi: ONE continuous conversation per person, loaded from the server (MongoDB is the record, not the
 * browser). The welcome screen shows only while the server says the conversation has not started.
 */
export function ConversationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const state = (location.state ?? {}) as { prompt?: string; pickFile?: boolean; mode?: ChatMode };
  const [chosenMode, setChosenMode] = useState<ChatMode | null>(state.mode ?? null);
  const [pending, setPending] = useState<string | null>(null);
  const [busyOp, setBusyOp] = useState<string | null>(null);
  const [fileError, setFileError] = useState<unknown>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<{ text: string; n: number } | null>(null);
  // replies that arrived while the conversation itself couldn't be loaded: shown, never dropped
  const [unloaded, setUnloaded] = useState<{ messages: AIMessage[]; operations: Record<string, OpSummary> }>({ messages: [], operations: {} });
  const [older, setOlder] = useState<{ messages: AIMessage[]; operations: Record<string, OpSummary>; nextBefore: number | null } | null>(null);
  const failed = useRef<{ text: string; clientId: string } | null>(null);
  const sentInitial = useRef(false);
  const scrolled = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);

  // the conversation is fetched every time AI Sathi opens (cached copy shown meanwhile, never an empty welcome)
  const conv = useQuery({ queryKey: CHAT_KEY, queryFn: aiApi.chat, staleTime: 0 });
  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: aiApi.status, staleTime: 300_000 });
  const mode: ChatMode = chosenMode ?? conv.data?.conversation.mode ?? 'general';

  const send = useMutation({
    mutationFn: (v: { text: string; clientId: string }) => aiApi.send(v.text, mode, v.clientId),
    onMutate: (v) => setPending(v.text),
    onSettled: () => setPending(null),
    // busy, rate-limited or offline: the message goes back into the box (with the same id) so nothing typed is lost
    onError: (_e, v) => { failed.current = v; setUnsent((u) => ({ text: v.text, n: (u?.n ?? 0) + 1 })); },
    onSuccess: (res) => {
      failed.current = null;
      if (qc.getQueryData<ChatData>(CHAT_KEY)) qc.setQueryData<ChatData>(CHAT_KEY, (old) => withMessages(old, res.messages, res.operations));
      else {
        setUnloaded((u) => ({ messages: [...u.messages, ...res.messages.filter((m) => !u.messages.some((x) => x.id === m.id))], operations: { ...u.operations, ...res.operations } }));
        void conv.refetch(); // the conversation may load now
      }
      void qc.invalidateQueries({ queryKey: ['ai', 'operations'] });
    },
  });
  const ask = (text: string) => {
    const t = text.trim();
    if (!t || send.isPending) return;
    send.mutate({ text: t, clientId: failed.current?.text === t ? failed.current.clientId : newClientId() });
  };

  const regen = useMutation({
    mutationFn: () => aiApi.regenerate(),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAT_KEY }),
  });

  const act = useMutation({
    mutationFn: ({ op, ok }: { op: string; ok: boolean }) => (ok ? aiApi.confirm(op) : aiApi.cancel(op)),
    onMutate: ({ op }) => setBusyOp(op),
    onSettled: () => setBusyOp(null),
    onSuccess: () => qc.invalidateQueries(), // stock, money and lists may all have changed
  });

  const upload = useMutation({
    mutationFn: (f: File) => aiApi.startImport(f),
    onSuccess: (v) => { void qc.invalidateQueries({ queryKey: CHAT_KEY }); navigate(`/ai-sathi/import/${v.operationId}`); },
    onError: setFileError,
  });

  const earlier = useMutation({
    mutationFn: () => aiApi.chatEarlier(older?.nextBefore ?? undefined),
    onSuccess: (r) => setOlder((o) => ({ messages: [...r.messages, ...(o?.messages ?? [])], operations: { ...(o?.operations ?? {}), ...r.operations }, nextBefore: r.nextBefore })),
  });

  const openCite = useMutation({ mutationFn: (c: Citation) => aiApi.openDocument(c.documentId, c.page) });

  const files = (fs: File[]) => {
    setFileError(null);
    const sheet = fs.find((f) => SHEET.test(f.name));
    if (sheet) upload.mutate(sheet);
    else if (fs[0]) navigate(ROUTES.aiScan, { state: { file: fs[0] } });
  };

  // a question typed on the dashboard, the top bar or another screen is asked here, once
  useEffect(() => {
    if (!sentInitial.current && state.prompt) {
      sentInitial.current = true;
      ask(state.prompt);
    }
    if (state.prompt || state.mode) navigate(location.pathname, { replace: true, state: { pickFile: state.pickFile } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // open at the latest message; then follow new ones
  useEffect(() => {
    if (!conv.data) return;
    bottom.current?.scrollIntoView({ behavior: scrolled.current ? 'smooth' : 'auto', block: 'end' });
    scrolled.current = true;
  }, [conv.data, pending]);

  const c = conv.data?.conversation;
  const loadedIds = new Set(c?.messages.map((m) => m.id) ?? []);
  const messages: AIMessage[] = [...(older?.messages ?? []), ...(c?.messages ?? []), ...unloaded.messages.filter((m) => !loadedIds.has(m.id))];
  const ops: Record<string, OpSummary> = { ...(older?.operations ?? {}), ...unloaded.operations, ...(conv.data?.operations ?? {}) };
  const groups = groupMessages(messages);
  const lastAi = [...groups].reverse().find((g) => g.role === 'assistant');
  const canRegen = Boolean(lastAi && groups[groups.length - 1] === lastAi && !lastAi.items.some((m) => m.operationId));
  const docsOk = status.data?.knowledge != null;
  // the server decides: welcome only before the first message ever (not after a refresh, a new login or another device)
  const showWelcome = Boolean(c && !c.started && !pending && !send.isSuccess);
  // the conversation couldn't be loaded at all, or a refresh failed while an older copy is shown
  const loadProblem = conv.isError ? aiProblem(conv.error, 'load') : null;
  const sendProblem = send.error ? aiProblem(send.error, 'send') : null;
  const actionError = act.error ?? regen.error ?? openCite.error ?? earlier.error ?? fileError;
  const actionProblem = actionError ? aiProblem(actionError, 'action') : null;
  const showThread = !showWelcome && !conv.isPending;
  const moreEarlier = Boolean(c?.earlier) && (older === null || older.nextBefore !== null);

  const copy = async (g: { items: AIMessage[] }) => {
    const text = g.items.map((m) => m.text).filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(text); setCopied(g.items[0]!.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <>
      <header className={s.header}>
        <div className={s.headTitle}>
          <h1>AI Sathi</h1>
          <span>Your intelligent business assistant</span>
        </div>
        <div className={s.headRight}>
          {status.data && !status.data.connected
            ? <Pill tone="wait">AI chat not connected</Pill>
            : <Pill tone="ok"><span className={s.readyDot} />Ready</Pill>}
        </div>
        {docsOk && !showWelcome && (
          <div className={s.modes} role="radiogroup" aria-label="Answer from">
            {MODES.map((m) => (
              <button key={m.k} type="button" role="radio" aria-checked={mode === m.k} aria-label={m.label} aria-description={m.hint} title={m.hint} className={cx(s.mode, mode === m.k && s.modeOn)} onClick={() => setChosenMode(m.k)}>
                {m.k === 'pdf' && <Icon name="file" size={16} />}{m.label}
              </button>
            ))}
            {mode !== 'general' && <Link to={ROUTES.aiDocuments} className={s.docsLink}>Manage documents →</Link>}
          </div>
        )}
      </header>

      {conv.isPending && <div className={s.thread}><Loading compact label="Opening your conversation…" /></div>}

      {showWelcome && (
        <>
          <Welcome onAsk={ask} onFiles={files} busy={send.isPending || upload.isPending} />
          {upload.isPending && <Loading compact label="Reading your file…" />}
          {sendProblem && <div role="alert" className={s.problem}><strong>{sendProblem.title}.</strong> {sendProblem.text}</div>}
          <ErrorBanner error={upload.error} />
        </>
      )}

      {showThread && (
      <div className={s.thread} aria-label="Your conversation with AI Sathi">
        {loadProblem && (c
          // a refresh failed: keep showing the conversation that was loaded
          ? <div role="alert" className={s.problem}><span><strong>Couldn’t refresh your conversation.</strong> {loadProblem.text}</span>
              <button type="button" className={cx(chat.btn, chat.secondary)} onClick={() => void conv.refetch()} disabled={conv.isFetching}>{conv.isFetching ? 'Trying…' : 'Try again'}</button></div>
          : <ErrorState compact error={conv.error} title={loadProblem.title} text={loadProblem.text} onRetry={() => void conv.refetch()} />)}
        {moreEarlier && (
          <button type="button" className={cx(chat.btn, chat.secondary, s.earlier)} onClick={() => earlier.mutate()} disabled={earlier.isPending}>
            {earlier.isPending ? 'Loading earlier messages…' : 'Show earlier messages'}
          </button>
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
              <div role="status" className={s.thinking}><span className={chat.dot} /><span className={chat.dot} /><span className={chat.dot} /><Waiting text={mode === 'general' ? 'Checking your records…' : 'Reading your documents…'} /></div>
            </div>
          </>
        )}
        {sendProblem && <div role="alert" className={s.problem}><strong>{sendProblem.title}.</strong> {sendProblem.text}</div>}
        {actionProblem && <div role="alert" className={s.problem}><strong>{actionProblem.title}.</strong> {actionProblem.text}</div>}
        {upload.isPending && <Loading compact label="Reading your file…" />}
      </div>
      )}

      <AIComposer
        placeholder={mode === 'pdf' ? 'Ask about your documents…' : undefined}
        onSend={ask} onFiles={mode === 'pdf' ? undefined : files} busy={send.isPending || regen.isPending}
        autoPick={state.pickFile} showChips={mode !== 'pdf'} restore={unsent}
      />
      {/* after the message box: on phones the box floats over the end of the conversation and would cover the newest message */}
      {showThread && <div ref={bottom} />}
    </>
  );
}

/** What AI Sathi is doing; after 10 seconds it says the answer is still on its way (the AI service may be busy). */
function Waiting({ text }: { text: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 10_000); return () => clearTimeout(t); }, []);
  return <>{slow ? 'Still working on it…' : text}</>;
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
