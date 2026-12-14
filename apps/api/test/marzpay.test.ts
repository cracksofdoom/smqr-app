/** MarzPay adapter against a fetch stub. No database or network needed. */
import { describe, expect, it } from "vitest";
import { MarzPayProvider, publicCallback } from "../src/providers/marzpay.js";
import { ProviderError } from "../src/providers/types.js";

function stub(status: number, body: unknown) {
  const calls: { url: string; body: any }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const ok = { status: "success", data: { transaction: { uuid: "t-1", reference: "r", status: "processing" } } };
const req = (callbackUrl: string) => ({ reference: "0b8f3c1e-8f7a-4d2b-9c1e-2a3b4c5d6e7f", amount: 1000, currency: "UGX", phone: "+256772123456", description: "Pay Kato", callbackUrl });
const make = (f: typeof fetch) => new MarzPayProvider({ baseUrl: "https://marz.test/api/v1", apiKey: "k", apiSecret: "s", toleranceSeconds: 300, fetch: f });

describe("MarzPay callback_url", () => {
  it("keeps a public https callback", () => {
    expect(publicCallback("https://api.smqr.example/v1/webhooks/marzpay")).toBe("https://api.smqr.example/v1/webhooks/marzpay");
  });
  it.each([
    "http://localhost:8080/v1/webhooks/marzpay",
    "https://localhost/v1/webhooks/marzpay",
    "http://api.smqr.example/v1/webhooks/marzpay",
    "https://127.0.0.1/x", "https://10.0.0.5/x", "https://172.16.14.104:8080/x", "https://192.168.1.2/x",
    "https://[::1]/x", "https://devbox/x", "https://my-mac.local/x", "not a url",
  ])("drops %s", (u) => expect(publicCallback(u)).toBeUndefined());

  it("leaves callback_url out of the collection request when it is local", async () => {
    const { f, calls } = stub(201, ok);
    await make(f).collect(req("http://localhost:8080/v1/webhooks/marzpay"));
    expect(calls[0]!.body).not.toHaveProperty("callback_url");
    expect(calls[0]!.body).toMatchObject({ amount: 1000, phone_number: "+256772123456", country: "UG" });
  });

  it("sends callback_url when it is public", async () => {
    const { f, calls } = stub(201, ok);
    await make(f).collect(req("https://api.smqr.example/v1/webhooks/marzpay"));
    expect(calls[0]!.body.callback_url).toBe("https://api.smqr.example/v1/webhooks/marzpay");
  });

  it("puts MarzPay's per-field validation errors in the error message", async () => {
    const { f } = stub(422, { status: "error", message: "Please check your input and try again.", error_code: "VALIDATION_ERROR", errors: { callback_url: ["The callback url must be a valid URL."] } });
    const e = await make(f).collect(req("https://api.smqr.example/x")).catch((x) => x);
    expect(e).toBeInstanceOf(ProviderError);
    expect(e.retryable).toBe(false);
    expect(e.providerCode).toBe("VALIDATION_ERROR");
    expect(e.message).toContain("callback_url: The callback url must be a valid URL.");
  });
});
