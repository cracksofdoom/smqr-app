/**
 * Payment provider abstraction. MarzPay is the first adapter (aggregator over MTN MoMo and Airtel Money).
 * Direct MTN MoMo Open API and Airtel Money adapters implement the same interface once live credentials exist.
 */
export type ProviderName = "marzpay" | "fake" | "mtn_momo" | "airtel_money";
export type ProviderStatus = "pending" | "completed" | "failed";

export interface CollectRequest {
  /** Our payment id, a UUID v4. Doubles as the provider idempotency key. */
  reference: string;
  amount: number;
  currency: "UGX";
  phone: string;
  description: string;
  callbackUrl: string;
}
export interface DisburseRequest {
  reference: string;
  amount: number;
  currency: "UGX";
  phone: string;
  description: string;
  callbackUrl: string;
}
export interface ProviderTxn {
  providerTxnId: string;
  reference: string;
  status: ProviderStatus;
  amount?: number;
  currency?: string;
  raw?: unknown;
}

export type WebhookKind = "collection" | "disbursement";
export interface WebhookEvent {
  kind: WebhookKind;
  /** e.g. collection.completed */
  type: string;
  status: ProviderStatus;
  /** Our reference (payment or payout id). */
  reference: string;
  providerTxnId: string;
  amount?: number;
  /** Unique key for de-duplication of at-least-once deliveries. */
  dedupeKey: string;
}

export interface WebhookInput { headers: Record<string, string | string[] | undefined>; rawBody: string; nowSeconds: number }

export interface PaymentProvider {
  readonly name: ProviderName;
  collect(req: CollectRequest): Promise<ProviderTxn>;
  getCollection(providerTxnId: string): Promise<ProviderTxn>;
  disburse(req: DisburseRequest): Promise<ProviderTxn>;
  getDisbursement(providerTxnId: string): Promise<ProviderTxn>;
  /** Authenticates a callback. Must use a constant-time compare and reject stale timestamps. */
  verifyWebhook(input: WebhookInput): boolean;
  parseWebhook(body: unknown): WebhookEvent | null;
}

export class ProviderError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly httpStatus?: number, readonly providerCode?: string) { super(message); }
}
