/**
 * Portal API client. The access token lives only in memory; the refresh token in sessionStorage, so closing
 * the tab signs the admin out. A 401 triggers one refresh and one retry; a failed refresh ends the session.
 */
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "http://localhost:8080";
const REFRESH_KEY = "smqr.portal.refresh";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

let access: string | null = null;
let onSignedOut: (() => void) | null = null;
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };

async function raw<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "OFFLINE", `Cannot reach the API at ${API_URL}. Check that it is running and allows this origin (CORS_ORIGINS).`);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? "ERROR", e.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  const rt = sessionStorage.getItem(REFRESH_KEY);
  if (!rt) return false;
  refreshing ??= raw<{ accessToken: string; refreshToken: string }>("POST", "/v1/auth/refresh", { refreshToken: rt })
    .then((r) => { access = r.accessToken; sessionStorage.setItem(REFRESH_KEY, r.refreshToken); return true; })
    .catch(() => { access = null; sessionStorage.removeItem(REFRESH_KEY); return false; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!access && !(await refresh())) { onSignedOut?.(); throw new ApiError(401, "UNAUTHORIZED", "Signed out"); }
  try {
    return await raw<T>(method, path, body, access);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && (await refresh())) return raw<T>(method, path, body, access);
    if (e instanceof ApiError && e.status === 401) onSignedOut?.();
    throw e;
  }
}

export interface Me { id: string; phone: string; display_name: string | null; role: "customer" | "merchant" | "admin" }

/** Restores a session from sessionStorage, if there is one. */
export async function resume(): Promise<Me | null> {
  if (!(await refresh())) return null;
  return raw<Me>("GET", "/v1/me", undefined, access).catch(() => null);
}

export const requestCode = (phone: string) => raw<{ sent: boolean }>("POST", "/v1/auth/otp/request", { phone });

export async function verifyCode(phone: string, code: string): Promise<Me> {
  const r = await raw<{ accessToken: string; refreshToken: string; user: { id: string; role: Me["role"] } }>(
    "POST", "/v1/auth/otp/verify", { phone, code, deviceName: "Admin portal" });
  if (r.user.role !== "admin") {
    await raw("POST", "/v1/auth/logout", { refreshToken: r.refreshToken }).catch(() => {});
    throw new ApiError(403, "NOT_ADMIN", "This number does not have admin access. Ask an existing admin to grant it.");
  }
  access = r.accessToken;
  sessionStorage.setItem(REFRESH_KEY, r.refreshToken);
  return raw<Me>("GET", "/v1/me", undefined, access);
}

export async function signOut() {
  const rt = sessionStorage.getItem(REFRESH_KEY);
  access = null;
  sessionStorage.removeItem(REFRESH_KEY);
  if (rt) await raw("POST", "/v1/auth/logout", { refreshToken: rt }).catch(() => {});
}

/** E.164 for Uganda: 0772123456, 772123456, +256 772 123 456. */
export function normalizePhone(input: string): string | null {
  const d = input.replace(/[\s()-]/g, "");
  const m = /^(?:\+?256|0)?(7\d{8})$/.exec(d);
  return m ? `+256${m[1]}` : null;
}
