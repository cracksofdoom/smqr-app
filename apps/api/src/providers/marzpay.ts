/**
 * MarzPay adapter. Docs: https://wallet.wearemarz.com/documentation/ (read Dec 2026).
 * - Auth: HTTP Basic base64(api_key:api_secret).
 * - POST /collect-money {amount, phone_number (E.164), country "UG", reference (UUID v4), description, callback_url}
 * - POST /send-money    {amount, phone_number, country, reference (<= 50 chars), description, callback_url}
 *   Needs the server IP on MarzPay's whitelist and an active subscription.
 * - GET  /collect-money/{uuid}, GET /send-money/{uuid}
 * - Webhooks: X-MarzPay-Signature "v1=<hex>" = HMAC-SHA256(secret, "{X-MarzPay-Timestamp}.{rawBody}").
 *   Signing must be switched on in the dashboard. Delivery is at-least-once.
 * Response shapes for GET calls are not documented in the OpenAPI file. The parser below reads the fields
 * shown in the collect-money example and is marked GUESS until checked against the sandbox.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { ProviderError, type CollectRequest, type DisburseRequest, type PaymentProvider, type ProviderStatus, type ProviderTxn, type WebhookEvent, type WebhookInput } from "./types.js";

export interface MarzPayOptions {
  baseUrl: string;
  apiKey: string;
  apiSecret: string;
  /** Optional. When absent, callbacks are unauthenticated hints only (see verifyWebhook). */
  webhookSecret?: string;
  toleranceSeconds: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type Json = Record<string, any>;

export function mapStatus(s: unknown): ProviderStatus {
  const v = String(s ?? "").toLowerCase();
  if (v === "completed" || v === "successful" || v === "success" || v.endsWith(".completed")) return "completed";
  if (v === "failed" || v === "cancelled" || v === "canceled" || v === "rejected" || v.endsWith(".failed") || v.endsWith(".cancelled")) return "failed";
  return "pending"; // processing, pending, anything unknown: keep waiting, never assume success
}

function rawAmount(a: unknown): number | undefined {
  if (typeof a === "number") return a;
  if (a && typeof a === "object" && "raw" in a) {
    const n = Number((a as Json).raw);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * MarzPay posts results to callback_url, so it must be a public https address. A localhost or private
 * address (a laptop in development) gets the request rejected with 422 VALIDATION_ERROR, so it is left
 * out: the field is optional, and the reconcile job polls open payments every 30 seconds instead.
 */
export function publicCallback(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  if (u.protocol !== "https:") return undefined;
  const h = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") && !h.includes(":")) return undefined;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return undefined;
  if (h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith("fe80:")) return undefined;
  return url;
}

/** "field: message; field: message" from a MarzPay validation error body, for the log. */
function fieldErrors(errors: unknown): string {
  if (!errors || typeof errors !== "object") return "";
  return Object.entries(errors as Json)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join("; ")
    .slice(0, 500);
}

export class MarzPayProvider implements PaymentProvider {
  readonly name = "marzpay" as const;
  private readonly auth: string;
  private readonly f: typeof fetch;
  constructor(private readonly o: MarzPayOptions) {
    this.auth = "Basic " + Buffer.from(`${o.apiKey}:${o.apiSecret}`).toString("base64");
    this.f = o.fetch ?? fetch;
  }

  private async call(method: "GET" | "POST", path: string, body?: Json): Promise<Json> {
    let res: Response;
    try {
      res = await this.f(this.o.baseUrl.replace(/\/$/, "") + path, {
        method,
        headers: { Authorization: this.auth, "Content-Type": "application/json", Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.o.timeoutMs ?? 20_000),
        redirect: "error",
      });
    } catch (e) {
      throw new ProviderError(`MarzPay unreachable: ${(e as Error).name}`, true);
    }
    const text = await res.text();
    let json: Json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { /* non-JSON error page */ }
    if (!res.ok) {
      const retryable = res.status >= 500 || res.status === 429;
      const detail = fieldErrors(json.errors);
      throw new ProviderError(`MarzPay ${method} ${path} -> ${res.status} ${json.error_code ?? ""} ${json.message ?? ""}${detail ? ` (${detail})` : ""}`.trim(), retryable, res.status, json.error_code);
    }
    return json;
  }

  private toTxn(json: Json, fallbackRef: string, section: "collection" | "disbursement"): ProviderTxn {
    const d = (json.data ?? json) as Json;
    const t = (d.transaction ?? {}) as Json;
    const s = (d[section] ?? {}) as Json;
    const id = String(t.uuid ?? d.uuid ?? "");
    if (!id) throw new ProviderError("MarzPay response has no transaction uuid", false);
    return {
      providerTxnId: id,
      reference: String(t.reference ?? fallbackRef),
      status: mapStatus(t.status ?? d.status),
      amount: rawAmount(s.amount ?? t.amount),
      currency: (s.amount?.currency ?? t.amount?.currency) as string | undefined,
      raw: json,
    };
  }

  private callback(url: string | undefined): { callback_url?: string } {
    const u = publicCallback(url);
    return u ? { callback_url: u } : {};
  }

  async collect(r: CollectRequest): Promise<ProviderTxn> {
    const json = await this.call("POST", "/collect-money", {
      amount: r.amount, phone_number: r.phone, country: "UG", currency: r.currency,
      reference: r.reference, description: r.description.slice(0, 255), ...this.callback(r.callbackUrl),
    });
    return this.toTxn(json, r.reference, "collection");
  }

  async getCollection(id: string): Promise<ProviderTxn> {
    return this.toTxn(await this.call("GET", `/collect-money/${encodeURIComponent(id)}`), "", "collection");
  }

  async disburse(r: DisburseRequest): Promise<ProviderTxn> {
    const json = await this.call("POST", "/send-money", {
      amount: r.amount, phone_number: r.phone, country: "UG",
      reference: r.reference, description: r.description.slice(0, 255), ...this.callback(r.callbackUrl),
    });
    return this.toTxn(json, r.reference, "disbursement");
  }

  async getDisbursement(id: string): Promise<ProviderTxn> {
    return this.toTxn(await this.call("GET", `/send-money/${encodeURIComponent(id)}`), "", "disbursement");
  }

  /** True when webhook signatures are checked. */
  get signsWebhooks(): boolean { return !!this.o.webhookSecret; }

  verifyWebhook({ headers, rawBody, nowSeconds }: WebhookInput): boolean {
    // No signing secret configured: accept the callback as a hint. It cannot move money by itself, because
    // settlement re-reads the transaction from the MarzPay API with our credentials and checks reference and amount.
    if (!this.o.webhookSecret) return true;
    const h = (n: string) => { const v = headers[n]; return Array.isArray(v) ? v[0] : v; };
    const ts = h("x-marzpay-timestamp"), sig = h("x-marzpay-signature");
    if (!ts || !sig || !/^\d{1,13}$/.test(ts)) return false;
    // Accept seconds or milliseconds. GUESS: docs do not state the unit.
    const tsSec = ts.length > 11 ? Math.floor(Number(ts) / 1000) : Number(ts);
    if (Math.abs(nowSeconds - tsSec) > this.o.toleranceSeconds) return false;
    const m = /(?:^|,)\s*v1=([a-f0-9]{64})\s*(?:,|$)/i.exec(sig);
    if (!m) return false;
    const expected = createHmac("sha256", this.o.webhookSecret).update(`${ts}.${rawBody}`).digest();
    const got = Buffer.from(m[1]!, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  }

  parseWebhook(body: unknown): WebhookEvent | null {
    if (!body || typeof body !== "object") return null;
    const b = body as Json;
    const type = String(b.event_type ?? "");
    const m = /^(collection|disbursement)\.(completed|failed|cancelled)$/.exec(type);
    if (!m) return null;
    const kind = m[1] as "collection" | "disbursement";
    const t = (b.transaction ?? {}) as Json;
    const section = (b[kind] ?? {}) as Json;
    // Collections echo our reference in transaction.reference. For disbursements the docs say the
    // submitted reference is in transaction.provider_reference. Check both, prefer the documented one.
    const reference = String(kind === "disbursement" ? (t.provider_reference ?? t.reference ?? "") : (t.reference ?? ""));
    const providerTxnId = String(t.uuid ?? "");
    if (!reference || !providerTxnId) return null;
    return {
      kind, type, status: mapStatus(m[2]), reference, providerTxnId,
      amount: rawAmount(t.amount ?? section.amount),
      dedupeKey: `${type}:${providerTxnId}`,
    };
  }
}
