import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/utils/format';
import s from './AIComposer.module.css';

const ACCEPT = '.xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,image/*';

interface AIComposerProps {
  placeholder?: string;
  onSend?: (text: string) => void;
  onFiles?: (files: File[]) => void;
  busy?: boolean;
  autoPick?: boolean;
  /** Hide the file chips (e.g. in document chats). */
  showChips?: boolean;
  /** A message that could not be sent: put back in the box so it isn't lost (n changes on each failure). */
  restore?: { text: string; n: number } | null;
}

export function AIComposer({ placeholder = 'Tell AI Sathi what to do, or drop a file here…', onSend, onFiles, busy = false, autoPick = false, showChips = true, restore = null }: AIComposerProps) {
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoPick) fileInput.current?.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (restore?.text) setText((t) => t || restore.text); }, [restore]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    onSend?.(text.trim());
    setText('');
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) onFiles?.(Array.from(e.dataTransfer.files));
  };

  return (
    <div
      className={cx(s.wrap, dragging && s.dragging)}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <form className={s.inner} onSubmit={submit}>
        <div className={s.box}>
          <label htmlFor="aiask" className="sr-only">Message AI Sathi</label>
          <textarea id="aiask" rows={2} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 900px)').matches) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <div className={s.row}>
            {onFiles && (
              <>
                <button type="button" className={s.upload} onClick={() => fileInput.current?.click()}>
                  <Icon name="paperclip" size={18} />Upload file
                </button>
                <input
                  ref={fileInput} type="file" accept={ACCEPT} multiple hidden
                  onChange={(e) => { if (e.target.files) onFiles?.(Array.from(e.target.files)); e.target.value = ''; }}
                />
              </>
            )}
            {showChips && onFiles && (
              <>
                <span className={cx(s.chip, s.chipGreen)}>Excel</span>
                <span className={cx(s.chip, s.chipGreen)}>CSV</span>
                <span className={cx(s.chip, s.chipRed)}>PDF / Invoice</span>
                <span className={cx(s.chip, s.chipBlue)}>Photo</span>
              </>
            )}
            <span className={s.spacer} />
            <button type="submit" aria-label="Send" className={s.send} disabled={busy}><Icon name="send" strokeWidth={2.2} /></button>
          </div>
        </div>
        {onFiles && <p className={s.hint}>Drag &amp; drop Excel, CSV, PDF or photos anywhere here · AI Sathi asks before changing anything</p>}
      </form>
    </div>
  );
}
