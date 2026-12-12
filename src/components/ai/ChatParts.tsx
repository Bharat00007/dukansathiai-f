import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/utils/format';
import c from './Chat.module.css';

export const chat = c;

export function UserMessage({ children }: { children: ReactNode }) {
  return <div className={c.userMsg}>{children}</div>;
}

export function AIReply({ children }: { children: ReactNode }) {
  return (
    <div className={c.aiRow}>
      <span className={c.aiAvatar} aria-hidden="true"><Icon name="sparkle" /></span>
      <div className={c.aiBody}>{children}</div>
    </div>
  );
}

export type PillTone = 'ok' | 'wait' | 'bad' | 'info';

export function Pill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={cx(c.pill, c[tone])}>{children}</span>;
}

export function Spinner({ size = 20 }: { size?: number }) {
  return <span className={c.spinner} style={{ width: size, height: size }} />;
}

export function ThinkingDots() {
  return (
    <>
      <span className={c.dot} />
      <span className={c.dot} style={{ animationDelay: '.2s' }} />
      <span className={c.dot} style={{ animationDelay: '.4s' }} />
    </>
  );
}
