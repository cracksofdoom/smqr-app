import type { StickerDesign } from "./sticker";

export type PaymentStatus = "initiated" | "pending" | "succeeded" | "failed" | "held" | "reversed";
export interface Tally { count: number; total: number }
export interface DayPoint { day: string; count: number; total: number }

export interface Payment {
  id: string; amount: number; fee: number; status: PaymentStatus; createdAt: string; completedAt: string | null;
  reference: string | null; provider: string; locationCheck: string; failureReason: string | null;
  payer: { userId: string | null; phone: string; name: string | null };
  merchant: { id: string; code: string; name: string };
  till: { label: string };
  code: { id: string; kind: string; name: string | null };
}
export interface PaymentDetail extends Payment {
  reports: { id: string; kind: string; status: string; details: string | null; createdAt: string }[];
}
export interface PaymentPage { rows: Payment[]; totals: { count: number; settled: number } | null }

export interface Overview {
  today: Tally; week: Tally; pendingMerchants: number; activeMerchants: number; openReports: number;
  liveStickers: number; activeCustomers: number; inFlight: number; series: DayPoint[]; recent: Payment[];
}

export type MerchantStatus = "pending" | "active" | "suspended";
export interface MerchantRow {
  id: string; code: string; name: string; legalName: string | null; status: MerchantStatus; tier: string; kind: string;
  registrationNo: string | null; createdAt: string; verifiedAt: string | null; tills: number; received: Tally; hasSticker: boolean;
}
export interface Till { id: string; label: string; city: string; area: string | null; mcc: string; geohash: string; active: boolean }
export interface MerchantDetail {
  id: string; code: string; name: string; legalName: string | null; status: MerchantStatus; tier: string; kind: string;
  registrationNo: string | null; photoUrl: string | null; payoutPhone: string; alertPhone: string | null;
  owner: { phone: string; name: string | null }; createdAt: string; verifiedAt: string | null;
  tills: Till[]; totals: { count: number; settled: number }; series: DayPoint[];
  balance: { owed: number; held: number; inHoldWindow: number; available: number };
}

export interface CustomerRow { id: string; phone: string; name: string | null; role: string; status: string; createdAt: string; payments: number; paid: number; lastPaymentAt: string | null }
export interface CustomerDetail { id: string; phone: string; name: string | null; role: string; status: string; createdAt: string; totals: { count: number; settled: number }; reportsFiled: number }

export interface CodeItem {
  id: string; kind: "static" | "dynamic"; state: "issued" | "consumed" | "revoked" | "expired";
  name: string | null; design: StickerDesign | null; amount: number | null; reference: string | null;
  payload: string | null; createdAt: string; expiresAt: string; revokedAt: string | null;
  till: { id: string; label: string }; merchant: { id: string; code: string; name: string };
  payments: Tally;
}
