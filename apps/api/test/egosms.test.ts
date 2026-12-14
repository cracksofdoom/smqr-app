/** EgoSMS sender against a fetch stub. No database or network needed. */
import { describe, expect, it } from "vitest";
import { EgoSms, egoSmsNumber } from "../src/lib/notify.js";

const opts = { url: "https://egosms.test/api/v1/json/", username: "user", password: "pass", senderId: "SMQR" };

function stub(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("EgoSMS", () => {
  it("normalizes Uganda numbers to 2567XXXXXXXX", () => {
    expect(egoSmsNumber("+256772123456")).toBe("256772123456");
    expect(egoSmsNumber("0772 123 456")).toBe("256772123456");
    expect(egoSmsNumber("256772123456")).toBe("256772123456");
    expect(egoSmsNumber("+254712345678")).toBeNull();
  });

  it("posts a SendSms request with credentials, number and sender ID", async () => {
    const { f, calls } = stub(200, { Status: "OK", Cost: 25 });
    await new EgoSms(opts, f).send("+256772123456", "Your SMQR sign-in code is 123456.");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(opts.url);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      method: "SendSms",
      userdata: { username: "user", password: "pass" },
      msgdata: [{ number: "256772123456", message: "Your SMQR sign-in code is 123456.", senderid: "SMQR", priority: "1" }],
    });
  });

  it("throws when the gateway rejects the message so the job is retried", async () => {
    const { f } = stub(200, { Status: "Failed", Message: "Insufficient balance" });
    await expect(new EgoSms(opts, f).send("+256772123456", "hi")).rejects.toThrow("Insufficient balance");
  });

  it("throws on HTTP errors and unreadable bodies", async () => {
    await expect(new EgoSms(opts, stub(502, "bad gateway").f).send("+256772123456", "hi")).rejects.toThrow("HTTP 502");
    await expect(new EgoSms(opts, stub(200, "<html>").f).send("+256772123456", "hi")).rejects.toThrow("unreadable");
  });

  it("refuses numbers it cannot deliver to without calling the gateway", async () => {
    const { f, calls } = stub(200, { Status: "OK" });
    await expect(new EgoSms(opts, f).send("+254712345678", "hi")).rejects.toThrow("not a valid Uganda");
    expect(calls).toHaveLength(0);
  });
});
