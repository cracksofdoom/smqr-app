export type Role = 'customer' | 'merchant' | 'admin';
export interface Resolved {
  codeId: string;
  kind: 'static' | 'dynamic' | 'ussd_otp';
  amount: number | null;
  reference: string | null;
  expiresAt: number;
  maxAmount: number;
  merchant: { code: string; name: string; legalName: string | null; photoUrl: string | null; area: string | null; city: string; kind: 'fixed' | 'mobile'; tier: string; monthsActive: number; isNew: boolean; verified: boolean };
  till: { label: string; geohash: string };
  warnings: string[];
}
export interface Payment {
  id: string; status: 'initiated' | 'pending' | 'succeeded' | 'failed' | 'held' | 'reversed'; amount: number; currency: string;
  merchantName: string; merchantCode: string; reference: string | null; createdAt: string; completedAt: string | null;
  failureReason: string | null; canReportWrongShopUntil: string | null;
}
export interface Merchant {
  id: string; code: string; trading_name: string; legal_name: string | null; status: 'pending' | 'active' | 'suspended';
  tier: string; kind: string; tills: { id: string; label: string; city: string; area: string | null; geohash: string; active: boolean }[];
}
export interface Balance { owed: number; held: number; inHoldWindow: number; available: number }

/** How a printed sticker looks. Cosmetic only: never part of the signed payload. Mirrors apps/api/src/lib/sticker.ts. */
export type StickerTemplate = 'card' | 'poster' | 'minimal';
export type StickerColor = 'green' | 'ink' | 'blue' | 'red' | 'amber' | 'purple';
export type StickerSize = 'small' | 'medium' | 'large';
export interface StickerDesign { template: StickerTemplate; color: StickerColor; headline: string; showTill: boolean; size: StickerSize }

export interface CodeItem {
  id: string; kind: 'static' | 'dynamic'; state: 'issued' | 'consumed' | 'revoked' | 'expired';
  name: string | null; design: StickerDesign | null; amount: number | null; reference: string | null;
  payload: string | null; createdAt: string; expiresAt: string; revokedAt: string | null;
  till: { id: string; label: string }; merchant: { id: string; code: string; name: string };
  payments: { count: number; total: number };
}
export interface ReceivedPayment {
  id: string; amount: number; fee: number; status: Payment['status']; created_at: string; completed_at: string | null;
  reference: string | null; code_kind: 'static' | 'dynamic' | 'ussd_otp'; code_name: string | null; till: string; payer_phone: string;
}
export interface Tally { count: number; total: number }
export interface ReceivedSummary { today: Tally; week: Tally; month: Tally }
