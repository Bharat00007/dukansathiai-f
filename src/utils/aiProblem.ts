import { ApiError } from '@/types/api';

export interface Problem { title: string; text: string }

/**
 * What went wrong with an AI Sathi request, in plain words, by kind: no connection, signed out, a server that
 * hasn't been updated to this website's version, busy, the AI service, a bad request, or a server error.
 * Never shows technical details (stack traces, internal messages) — the server doesn't send them either.
 */
export function aiProblem(e: unknown, when: 'load' | 'send' | 'action'): Problem {
  const kept = when === 'send' ? ' Your message is still in the box.' : '';
  if (!(e instanceof ApiError)) return { title: 'Something went wrong', text: `Please try again.${kept}` };
  const { status, code } = e;
  if (status === 0) return { title: 'No connection', text: `Can't reach the server. Check your internet and try again.${kept}` };
  if (status === 401) return { title: 'Signed out', text: 'Your login has ended. Please log in again.' };
  if (status === 403) return { title: 'Not allowed', text: e.message };
  // the website asked for something this API doesn't have: the server is older (or newer) than the website
  if (status === 404 && (code === 'route_not_found' || (when === 'load' && code === 'not_found'))) {
    return { title: 'AI Sathi is being updated', text: `The AI Sathi server hasn't been updated to this version yet, so your conversation can't open. Nothing is lost — try again after the update.${kept}` };
  }
  if (status === 404) return { title: 'Not found', text: e.message };
  if (code === 'duplicate_request') return { title: 'Already sending', text: e.message };
  if (status === 429) return { title: 'AI Sathi is busy', text: `Too many requests in a short time. Please wait a minute and try again.${kept}` };
  if (status === 400 || status === 409 || status === 413 || status === 422) {
    const first = Object.values(e.details ?? {})[0];
    return { title: 'Please check this', text: first ?? e.message };
  }
  if (status === 502 || status === 503 || status === 504) return { title: "The AI service isn't answering", text: `${e.message}${kept}` };
  return { title: 'Server problem', text: `Something went wrong on the server. Please try again in a moment.${kept}` };
}
