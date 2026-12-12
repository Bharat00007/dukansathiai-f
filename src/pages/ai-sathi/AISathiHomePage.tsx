import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ErrorBanner, Loading } from '@/components/ui/States';
import { aiApi } from '@/services/erpService';
import { AIComposer } from '@/components/ai/AIComposer';
import { chat, Pill } from '@/components/ai/ChatParts';
import { Icon } from '@/components/ui/Icon';
import { ROUTES } from '@/constants/routes';
import { useAuthStore } from '@/stores/authStore';
import { cx } from '@/utils/format';
import s from './AISathiHomePage.module.css';

type Tone = 'blue' | 'orange' | 'red' | 'green';
const CAPABILITIES: { name: string; tag: string; tone: Tone; examples: [string, string][] }[] = [
  { name: 'Products & stock', tag: 'P', tone: 'blue', examples: [['Add Wireless Mouse, buy ₹250, sell ₹399, 50 in stock', ROUTES.aiProducts], ['Import my products.xlsx', ROUTES.aiImport]] },
  { name: 'Customers', tag: 'C', tone: 'orange', examples: [['Add customer Rahul Traders, 9876543210, Nagpur', ROUTES.aiCustomers], ['What does Rahul Traders owe me?', ROUTES.aiCustomers]] },
  { name: 'Suppliers & purchases', tag: '₹', tone: 'orange', examples: [['Add supplier ABC Distributors', ROUTES.aiPurchases], ['Record a purchase of 100 Wireless Mouse', ROUTES.aiPurchases]] },
  { name: 'Bills & documents', tag: 'PDF', tone: 'red', examples: [['Read this supplier bill and add it', ROUTES.aiScan], ['Upload stock_list.csv', ROUTES.aiImport]] },
  { name: 'Sales & accounts', tag: '↗', tone: 'green', examples: [['What was my profit last month?', ROUTES.aiAsk], ['Show pending supplier payments', ROUTES.aiPurchases]] },
  { name: 'Advice', tag: 'AI', tone: 'blue', examples: [['What should I reorder this week?', ROUTES.aiAdvice], ['Which products sell slowly?', ROUTES.aiAdvice]] },
  { name: 'Your PDFs', tag: 'PDF', tone: 'red', examples: [['Upload a price list or agreement', ROUTES.aiDocuments], ['What is the return policy in my documents?', ROUTES.aiDocsChat]] },
];
const PROMPTS: [string, string][] = [
  ['How much did I sell today?', ROUTES.aiAsk],
  ['Which products are running low?', ROUTES.aiAdvice],
  ['Who owes me money?', ROUTES.aiCustomers],
  ['Show my GST summary', ROUTES.aiAsk],
];
const SPREADSHEET = /\.(xlsx|xls|csv)$/i;

export function AISathiHomePage() {
  const navigate = useNavigate();
  const firstName = useAuthStore((st) => st.user?.name.split(' ')[0] ?? '');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const location = useLocation();
  const state = (location.state ?? {}) as { prompt?: string; listen?: boolean; pickFile?: boolean };
  // a question typed in the top bar or on the dashboard opens a conversation straight away
  useEffect(() => {
    if (state.prompt) navigate(ROUTES.aiAsk, { replace: true, state: { prompt: state.prompt } });
  }, [state.prompt, navigate]);

  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: aiApi.status, staleTime: 300_000 });
  const upload = useMutation({
    mutationFn: (f: File) => aiApi.startImport(f),
    onSuccess: (v) => navigate(`/ai-sathi/import/${v.operationId}`),
  });
  const handleFiles = (files: File[]) => {
    const sheet = files.find((f) => SPREADSHEET.test(f.name));
    if (sheet) upload.mutate(sheet);
    else if (files[0]) navigate(ROUTES.aiScan, { state: { file: files[0] } });
  };

  return (
    <>
      <header className={s.header}>
        <div className={s.headTitle}><h1>AI Sathi</h1><span>Your intelligent business assistant</span></div>
        <Pill tone="ok"><span className={s.readyDot} />Ready · English, हिंदी, मराठी</Pill>
      </header>

      <div className={s.body}>
        <div className={s.welcome}>
          <span className={s.welcomeIcon}><Icon name="sparkles" size={40} strokeWidth={1.8} /></span>
          <div className={s.welcomeText}>
            <h2>Namaste, {firstName} ji!</h2>
            <p>I'm AI Sathi, your intelligent business assistant. I can help you manage your products, inventory, purchases, customers, suppliers, sales, and business reports. Simply upload a file or tell me what you want to do.</p>
          </div>
        </div>

        <button
          type="button"
          className={cx(s.drop, dragging && s.dropActive)}
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(Array.from(e.dataTransfer.files)); }}
        >
          <span className={s.dropIcon}><Icon name="upload" size={32} /></span>
          <span className={s.dropText}>
            <span className={s.dropTitle}>Drop a file to get started</span>
            <span className={s.dropSub}>Product list in Excel or CSV, a supplier bill as PDF, or a photo of a handwritten list. I'll read it and show you a preview first.</span>
          </span>
          <span className={s.types}><Pill tone="ok">.xlsx</Pill><Pill tone="ok">.csv</Pill><Pill tone="bad">.pdf</Pill><Pill tone="info">.jpg / .png</Pill></span>
        </button>
        <input ref={fileInput} type="file" hidden multiple accept=".xlsx,.xls,.csv,.pdf,image/*" onChange={(e) => e.target.files && handleFiles(Array.from(e.target.files))} />

        {upload.isPending && <Loading compact label="Reading your file…" />}
        <ErrorBanner error={upload.error} />

        <section aria-labelledby="cando" className={s.can}>
          <h2 id="cando">What should we do today?</h2>
          <div className={s.grid}>
            {CAPABILITIES.map((c) => (
              <div key={c.name} className={cx(chat.card, s.capCard)}>
                <div className={s.capHead}><span className={cx(s.capTag, s[c.tone])}>{c.tag}</span><span className={s.capName}>{c.name}</span></div>
                {c.examples.map(([q, to]) => (
                  <Link key={q} to={to} state={to === ROUTES.aiImport || to === ROUTES.aiScan || to === ROUTES.aiAdvice || to === ROUTES.aiDocuments ? undefined : { prompt: q }} className={s.example}>“{q}”<span>→</span></Link>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Suggested prompts" className={s.prompts}>
          {PROMPTS.map(([label, to]) => <Link key={label} to={to} state={to === ROUTES.aiAdvice ? undefined : { prompt: label }} className={cx(chat.btn, chat.secondary)}>{label}</Link>)}
        </section>
      </div>

      <AIComposer onFiles={handleFiles} onSend={(text) => navigate(ROUTES.aiAsk, { state: { prompt: text } })} autoListen={state.listen} autoPick={state.pickFile} busy={upload.isPending} serverVoice={Boolean(status.data?.speech?.connected)} />
    </>
  );
}
