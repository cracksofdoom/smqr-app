/** Outbound SMS and push. Sign-in OTPs, merchant alerts (check 4) and USSD one-time codes go through here. */
import type { Logger } from "pino";

export interface SmsSender { send(to: string, text: string): Promise<void> }

export class ConsoleSms implements SmsSender {
  readonly outbox: { to: string; text: string }[] = [];
  constructor(private readonly log?: Logger) {}
  async send(to: string, text: string) {
    this.outbox.push({ to, text });
    this.log?.info({ to: maskPhone(to) }, `[dev sms] ${text}`);
  }
}

/** Africa's Talking bulk SMS API (common in Uganda). */
export class AfricasTalkingSms implements SmsSender {
  constructor(private readonly username: string, private readonly apiKey: string, private readonly senderId?: string, private readonly f: typeof fetch = fetch) {}
  async send(to: string, text: string) {
    const host = this.username === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
    const body = new URLSearchParams({ username: this.username, to, message: text });
    if (this.senderId) body.set("from", this.senderId);
    const res = await this.f(`https://${host}/version1/messaging`, {
      method: "POST",
      headers: { apiKey: this.apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body, signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`SMS send failed: ${res.status}`);
  }
}

/**
 * EgoSMS JSON API (https://www.egosms.co). One POST per message with the account credentials in the body.
 * A 200 response is not enough: the gateway reports rejections (bad credentials, no balance, bad number)
 * as {"Status":"Failed","Message":"..."}, so success means Status is "OK". Throwing lets the job queue retry.
 */
export class EgoSms implements SmsSender {
  constructor(
    private readonly opts: { url: string; username: string; password: string; senderId: string },
    private readonly f: typeof fetch = fetch,
  ) {}

  async send(to: string, text: string) {
    const number = egoSmsNumber(to);
    if (!number) throw new Error("SMS recipient is not a valid Uganda mobile number");
    const payload = {
      method: "SendSms",
      userdata: { username: this.opts.username, password: this.opts.password },
      msgdata: [{ number, message: text, senderid: this.opts.senderId, priority: "1" }],
    };
    const res = await this.f(this.opts.url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`EgoSMS returned HTTP ${res.status}`);
    const result = (await res.json().catch(() => null)) as { Status?: string; Message?: string } | null;
    if (result?.Status !== "OK") throw new Error(`EgoSMS rejected message: ${result?.Message ?? "unreadable response"}`);
  }
}

/** EgoSMS wants 2567XXXXXXXX: country code, no plus. Input is normally E.164 from the phone validator. */
export function egoSmsNumber(input: string): string | null {
  const d = input.replace(/[\s()-]/g, "");
  const m = /^(?:\+?256|0)(7\d{8})$/.exec(d);
  return m ? `256${m[1]}` : null;
}

export interface PushSender { send(tokens: string[], title: string, body: string, data?: Record<string, string>): Promise<void> }

/**
 * Firebase Cloud Messaging HTTP v1. Auth: a Google service account (JSON in FCM_SERVICE_ACCOUNT_JSON),
 * exchanged for a 1-hour OAuth token with a signed JWT (RFC 7523). Works for Android and iOS (APNs via FCM).
 */
export class FcmPush implements PushSender {
  private token?: { value: string; exp: number };
  private readonly sa: { project_id: string; client_email: string; private_key: string };
  constructor(serviceAccountJson: string, private readonly f: typeof fetch = fetch) {
    this.sa = JSON.parse(serviceAccountJson);
  }
  private async accessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (this.token && this.token.exp - 60 > now) return this.token.value;
    const { SignJWT, importPKCS8 } = await import("jose");
    const key = await importPKCS8(this.sa.private_key, "RS256");
    const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(this.sa.client_email).setSubject(this.sa.client_email)
      .setAudience("https://oauth2.googleapis.com/token").setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
    const res = await this.f("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: j.access_token, exp: now + j.expires_in };
    return j.access_token;
  }
  async send(tokens: string[], title: string, body: string, data?: Record<string, string>) {
    if (!tokens.length) return;
    const bearer = await this.accessToken();
    await Promise.all(tokens.map(async (token) => {
      const res = await this.f(`https://fcm.googleapis.com/v1/projects/${this.sa.project_id}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token, notification: { title, body }, data, android: { priority: "high" } } }), signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok && res.status !== 404) throw new Error(`FCM send failed: ${res.status}`); // 404 = stale token
    }));
  }
}

export class NullPush implements PushSender { async send() {} }

export function maskPhone(p: string): string {
  return p.length > 7 ? `${p.slice(0, 4)}${"x".repeat(p.length - 7)}${p.slice(-3)}` : "xxx";
}

export function formatUgx(n: number): string {
  return "UGX " + n.toLocaleString("en-US");
}
