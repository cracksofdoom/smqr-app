/**
 * Direct operator adapters, to be completed when live credentials arrive.
 * MTN MoMo Open API: Collections "request to pay" (POST /collection/v1_0/requesttopay, X-Reference-Id UUID,
 * OAuth2 client credentials per product, callback via X-Callback-Url).
 * Airtel Money: POST /merchant/v1/payments/ with OAuth2 bearer token.
 */
import { ProviderError, type PaymentProvider } from "./types.js";

function notReady(name: "mtn_momo" | "airtel_money"): PaymentProvider {
  const fail = async (): Promise<never> => { throw new ProviderError(`${name} adapter not implemented yet`, false); };
  return { name, collect: fail, getCollection: fail, disburse: fail, getDisbursement: fail, verifyWebhook: () => false, parseWebhook: () => null };
}
export const mtnMomoProvider = () => notReady("mtn_momo");
export const airtelMoneyProvider = () => notReady("airtel_money");
