import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { chat, Pill } from '@/components/ai/ChatParts';
import { Icon } from '@/components/ui/Icon';
import { ROUTES } from '@/constants/routes';
import { useAuthStore } from '@/stores/authStore';
import { cx } from '@/utils/format';
import s from './Welcome.module.css';

type Tone = 'blue' | 'orange' | 'red' | 'green';
/** [example, screen]: an example with no screen is asked in the conversation itself. */
type Example = [string, string?];
const CAPABILITIES: { name: string; tag: string; tone: Tone; examples: Example[] }[] = [
  { name: 'Products & stock', tag: 'P', tone: 'blue', examples: [['Add Wireless Mouse, buy ₹250, sell ₹399, 50 in stock'], ['Import my products.xlsx', ROUTES.aiImport]] },
  { name: 'Customers', tag: 'C', tone: 'orange', examples: [['Add customer Rahul Traders, 9876543210, Nagpur'], ['What does Rahul Traders owe me?']] },
  { name: 'Suppliers & purchases', tag: '₹', tone: 'orange', examples: [['Add supplier ABC Distributors'], ['Record a purchase of 100 Wireless Mouse']] },
  { name: 'Bills & documents', tag: 'PDF', tone: 'red', examples: [['Read this supplier bill and add it', ROUTES.aiScan], ['Upload stock_list.csv', ROUTES.aiImport]] },
  { name: 'Sales & accounts', tag: '↗', tone: 'green', examples: [['What was my profit last month?'], ['Show pending supplier payments']] },
  { name: 'Advice', tag: 'AI', tone: 'blue', examples: [['What should I reorder this week?', ROUTES.aiAdvice], ['Which products sell slowly?', ROUTES.aiAdvice]] },
  { name: 'Your PDFs', tag: 'PDF', tone: 'red', examples: [['Upload a price list or agreement', ROUTES.aiDocuments], ['What is the return policy in my documents?']] },
];
const PROMPTS: Example[] = [['How much did I sell today?'], ['Which products are running low?', ROUTES.aiAdvice], ['Who owes me money?'], ['Show my GST summary']];

interface WelcomeProps {
  /** Asks the question in the person's one conversation (the welcome then goes away for good). */
  onAsk: (text: string) => void;
  onFiles: (files: File[]) => void;
  busy: boolean;
}

/**
 * AI Sathi's one-time welcome: shown only while the server says the conversation has not started
 * (no message sent yet). After the first message it never comes back, on any device.
 */
export function Welcome({ onAsk, onFiles, busy }: WelcomeProps) {
  const firstName = useAuthStore((st) => st.user?.name.split(' ')[0] ?? '');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const ask = (q: string) => { if (!busy) onAsk(q); };

  return (
    <div className={s.body} aria-label="Welcome to AI Sathi">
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
        onDrop={(e) => { e.preventDefault(); setDragging(false); onFiles(Array.from(e.dataTransfer.files)); }}
      >
        <span className={s.dropIcon}><Icon name="upload" size={32} /></span>
        <span className={s.dropText}>
          <span className={s.dropTitle}>Drop a file to get started</span>
          <span className={s.dropSub}>Product list in Excel or CSV, a supplier bill as PDF, or a photo of a handwritten list. I'll read it and show you a preview first.</span>
        </span>
        <span className={s.types}><Pill tone="ok">.xlsx</Pill><Pill tone="ok">.csv</Pill><Pill tone="bad">.pdf</Pill><Pill tone="info">.jpg / .png</Pill></span>
      </button>
      <input ref={fileInput} type="file" hidden multiple accept=".xlsx,.xls,.csv,.pdf,image/*" onChange={(e) => { if (e.target.files) onFiles(Array.from(e.target.files)); e.target.value = ''; }} />

      <section aria-labelledby="cando" className={s.can}>
        <h2 id="cando">What should we do today?</h2>
        <div className={s.grid}>
          {CAPABILITIES.map((c) => (
            <div key={c.name} className={cx(chat.card, s.capCard)}>
              <div className={s.capHead}><span className={cx(s.capTag, s[c.tone])}>{c.tag}</span><span className={s.capName}>{c.name}</span></div>
              {c.examples.map(([q, to]) => (to
                ? <Link key={q} to={to} className={s.example}>“{q}”<span>→</span></Link>
                : <button key={q} type="button" className={s.example} onClick={() => ask(q)} disabled={busy}>“{q}”<span>→</span></button>))}
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Suggested prompts" className={s.prompts}>
        {PROMPTS.map(([label, to]) => (to
          ? <Link key={label} to={to} className={cx(chat.btn, chat.secondary)}>{label}</Link>
          : <button key={label} type="button" className={cx(chat.btn, chat.secondary)} onClick={() => ask(label)} disabled={busy}>{label}</button>))}
      </section>
    </div>
  );
}
