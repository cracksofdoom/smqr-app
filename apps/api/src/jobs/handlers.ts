import type { Deps } from "../deps.js";
import { maskPhone } from "../lib/notify.js";
import { settleCollection, submitCollection } from "../modules/payments.js";
import { submitPayout } from "../modules/payouts.js";
import { processEvent } from "../modules/webhooks.js";
import type { Handlers } from "./queue.js";

export function makeHandlers(d: Deps): Handlers {
  return {
    "webhook.process": ({ eventId }) => processEvent(d, eventId),
    "notify.sms": async ({ to, text, expiresAt }) => {
      if (expiresAt !== undefined && d.now() >= expiresAt) {
        d.log.warn({ to: maskPhone(to) }, "dropping expired one-time code SMS");
        return;
      }
      await d.sms.send(to, text);
      await d.db.query("INSERT INTO notifications (channel, recipient, body, status) VALUES ('sms',$1,$2,'sent')", [to, text]);
    },
    "notify.push": async ({ userId, title, body, data }) => {
      const t = await d.db.query<{ token: string }>("SELECT token FROM push_tokens WHERE user_id=$1", [userId]);
      await d.push.send(t.rows.map((r) => r.token), title, body, data);
    },
    "payout.submit": ({ payoutId }) => submitPayout(d, payoutId),
    /** Safety net for lost webhooks: poll the provider for anything still open. */
    "payment.reconcile": async ({ paymentId }) => {
      const p = (await d.db.query("SELECT status, provider_txn_id, created_at FROM payments WHERE id=$1", [paymentId])).rows[0];
      if (!p) return;
      if (p.status === "initiated") return submitCollection(d, paymentId);
      if (p.status !== "pending" || !p.provider_txn_id) return;
      const r = await settleCollection(d, paymentId, p.provider_txn_id);
      if (r === "pending" && Date.now() - new Date(p.created_at).getTime() < 24 * 3600_000) {
        await d.jobs.enqueue("payment.reconcile", { paymentId }, { delayMs: Date.now() - new Date(p.created_at).getTime() < 600_000 ? 30_000 : 300_000, jobId: `reconcile-${paymentId}-${Date.now()}` });
      }
    },
  };
}
