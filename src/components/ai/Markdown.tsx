import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Citation } from '@/types/erp';
import s from './Markdown.module.css';

/** [n] markers become links to their cited page; markers with no matching source stay plain text. */
const linkCitations = (text: string, cites: Citation[]) =>
  cites.length ? text.replace(/\[(\d{1,2})\](?!\()/g, (m, d: string) => (cites.some((c) => c.n === Number(d)) ? `[${d}](#cite-${d})` : m)) : text;

interface Props { text: string; citations?: Citation[]; onCite?: (c: Citation) => void }

/** AI Sathi's answers as safe Markdown: no raw HTML, external links open in a new tab. */
export const Markdown = memo(function Markdown({ text, citations = [], onCite }: Props) {
  return (
    <div className={s.md}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const m = /^#cite-(\d+)$/.exec(href ?? '');
            if (m) {
              const c = citations.find((x) => x.n === Number(m[1]));
              return (
                <button type="button" className={s.cite} data-inline-target title={c ? `${c.name}, page ${c.page}` : undefined} onClick={() => c && onCite?.(c)}>
                  {children}
                </button>
              );
            }
            return <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>;
          },
          table: ({ children }) => <div className={s.tableWrap}><table>{children}</table></div>,
        }}
      >
        {linkCitations(text, citations)}
      </ReactMarkdown>
    </div>
  );
});
