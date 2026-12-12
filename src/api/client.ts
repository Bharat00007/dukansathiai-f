import { ApiError, type ApiErrorBody } from '@/types/api';
import { useAuthStore } from '@/stores/authStore';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function headers(extra?: Record<string, string>, json = true): Record<string, string> {
  const token = useAuthStore.getState().token;
  return { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

async function failFrom(res: Response): Promise<never> {
  // an expired or invalid session sends the user back to the login screen
  if (res.status === 401 && useAuthStore.getState().token) useAuthStore.getState().logout();
  let body: ApiErrorBody | undefined;
  try {
    body = (await res.json()) as ApiErrorBody;
  } catch {
    body = undefined;
  }
  throw new ApiError(res.status, body?.error ?? { code: 'network_error', message: 'Could not reach the server.' });
}

/** Typed fetch wrapper: adds the token, parses JSON, turns API errors into ApiError. */
export async function api<T>(method: Method, path: string, body?: unknown, extra?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, {
      method,
      headers: headers(extra, !isForm && body !== undefined),
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e; // a superseded request (React Query drops it), not a network problem
    throw new ApiError(0, { code: 'network_error', message: 'Could not reach the server. Check your internet and try again.' });
  }
  if (!res.ok) return failFrom(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Downloads a file from the API (with the session token) and saves it in the browser. */
export async function download(path: string, fallbackName: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, { headers: headers(undefined, false) });
  } catch {
    throw new ApiError(0, { code: 'network_error', message: 'Could not reach the server.' });
  }
  if (!res.ok) return failFrom(res);
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd) ?? /filename="([^"]+)"/.exec(cd);
  const name = m?.[1] ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** POSTs one file with upload progress (fetch can't report it, so this uses XMLHttpRequest). */
export function uploadWithProgress<T>(path: string, field: string, file: File, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api/v1${path}`);
    for (const [k, v] of Object.entries(headers(undefined, false))) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError(0, { code: 'network_error', message: 'Could not reach the server. Check your internet and try again.' }));
    xhr.onload = () => {
      let body: unknown;
      try { body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined; } catch { body = undefined; }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as T);
      if (xhr.status === 401 && useAuthStore.getState().token) useAuthStore.getState().logout();
      reject(new ApiError(xhr.status, (body as ApiErrorBody | undefined)?.error ?? { code: 'upload_failed', message: 'The upload failed. Please try again.' }));
    };
    const f = new FormData();
    f.append(field, file);
    xhr.send(f);
  });
}

/** Fetches a private PDF with the session token and opens it in a new tab (optionally at a page). */
export async function openPdf(path: string, page?: number): Promise<void> {
  // open the tab first (inside the click) so pop-up blockers allow it, then point it at the file
  const tab = window.open('', '_blank');
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, { headers: headers(undefined, false) });
  } catch {
    tab?.close();
    throw new ApiError(0, { code: 'network_error', message: 'Could not reach the server.' });
  }
  if (!res.ok) { tab?.close(); return failFrom(res); }
  const url = URL.createObjectURL(await res.blob());
  if (tab) tab.location.href = page ? `${url}#page=${page}` : url;
  else {
    // pop-ups blocked: save the file instead of leaving the app
    const a = document.createElement('a');
    a.href = url;
    a.download = 'document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

/** A key that makes a create request safe to retry (the server returns the first result). */
export const newIdempotencyKey = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
