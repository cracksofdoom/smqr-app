/**
 * Send one SMS through the configured provider, to check gateway credentials and the sender ID.
 * Usage: npx tsx --env-file=.env src/scripts/sms-test.ts 0772123456 ["optional message"]
 * With SMS_PROVIDER=console it only prints. With egosms it sends a real, billed SMS.
 */
import { loadConfig } from "../config.js";
import { createLogger, createSms } from "../container.js";
import { maskPhone } from "../lib/notify.js";
import { normalizeUgPhone } from "../lib/validation.js";

const [to, ...words] = process.argv.slice(2);
const phone = normalizeUgPhone(to ?? "");
if (!phone) {
  console.error("Give a Uganda mobile number, for example: 0772123456");
  process.exit(2);
}
const cfg = loadConfig();
const text = words.join(" ") || "SMQR test message. If you can read this, SMS delivery works.";
try {
  await createSms(cfg, createLogger(cfg)).send(phone, text);
  console.log(`Sent via ${cfg.SMS_PROVIDER} to ${maskPhone(phone)}${cfg.SMS_PROVIDER === "console" ? " (console only, nothing left this machine)" : ""}.`);
} catch (e) {
  console.error(`SMS failed via ${cfg.SMS_PROVIDER}: ${(e as Error).message}`);
  process.exit(1);
}
