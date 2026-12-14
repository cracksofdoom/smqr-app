/** API client: bearer auth, automatic refresh with rotation, typed errors. */
import { API_BASE_URL } from '../config';
import { deleteSecret, loadSecret, saveSecret } from '../security/storage';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

let accessToken: string | null = null;
let onSignedOut: (() => void) | null = null;
export function setSignedOutHandler(fn: () => void) { onSignedOut = fn; }
export function setAccessToken(t: string | null) { accessToken = t; }

async function raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(API_BASE_URL + path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      const rt = await loadSecret('refresh');
      if (!rt) return false;
      const r = await raw('POST', '/v1/auth/refresh', { refreshToken: rt });
      if (!r.ok) { await deleteSecret('refresh'); return false; }
      const j = await r.json();
      accessToken = j.accessToken;
      await saveSecret('refresh', j.refreshToken);
      return true;
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let r = await raw(method, path, body, headers);
  if (r.status === 401 && !path.startsWith('/v1/auth/')) {
    if (await refresh()) r = await raw(method, path, body, headers);
    else { accessToken = null; onSignedOut?.(); }
  }
  const text = await r.text();
  const json = text ? JSON.parse(text) : {};
  if (!r.ok) throw new ApiError(r.status, json?.error?.code ?? 'ERROR', json?.error?.message ?? 'Request failed');
  return json as T;
}

export async function signIn(accessTok: string, refreshTok: string) {
  accessToken = accessTok;
  await saveSecret('refresh', refreshTok);
}
export async function restoreSession(): Promise<boolean> { return refresh(); }
export async function signOut() {
  const rt = await loadSecret('refresh');
  if (rt) await raw('POST', '/v1/auth/logout', { refreshToken: rt }).catch(() => {});
  await deleteSecret('refresh');
  accessToken = null;
}
