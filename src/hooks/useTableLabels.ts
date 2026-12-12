import { useEffect } from 'react';

/**
 * On phones, tables are shown as cards (see the max-width: 640px rules). Each cell needs the name of its
 * column to show beside the value; this copies the header text into data-label for every table on the page.
 */
export function useTableLabels() {
  useEffect(() => {
    let frame = 0;
    const label = () => {
      frame = 0;
      document.querySelectorAll('table').forEach((t) => {
        const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
        if (!heads.length) return;
        t.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => {
          let col = 0;
          for (const td of tr.children as HTMLCollectionOf<HTMLTableCellElement>) {
            const span = td.colSpan || 1;
            const name = span > 1 ? '' : heads[col] ?? '';
            if (td.getAttribute('data-label') !== name) td.setAttribute('data-label', name);
            col += span;
          }
        });
      });
    };
    const obs = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(label); });
    obs.observe(document.body, { childList: true, subtree: true });
    label();
    return () => { obs.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
}
