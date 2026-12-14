import { z } from "zod";
import { badRequest } from "./errors.js";

/**
 * Uganda mobile numbers. Accepts 07XXXXXXXX, 2567XXXXXXXX or +2567XXXXXXXX and returns E.164.
 * Other countries can be added when the platform expands.
 */
export function normalizeUgPhone(input: string): string | null {
  const d = input.replace(/[\s()-]/g, "");
  let m = /^(?:\+?256|0)(7[0-9]{8})$/.exec(d);
  if (m) return `+256${m[1]}`;
  m = /^\+([0-9]{10,15})$/.exec(d);
  return m && d.startsWith("+256") ? d : null;
}

/** Network from the Uganda prefix. Mapping is a GUESS to check against UCC numbering plan. */
export function ugNetwork(e164: string): "mtn" | "airtel" | "other" {
  const p = e164.slice(4, 6);
  if (["76", "77", "78", "79"].includes(p)) return "mtn";
  if (["70", "74", "75"].includes(p)) return "airtel";
  return "other";
}

export const phone = z.string().max(20).transform((v, ctx) => {
  const n = normalizeUgPhone(v);
  if (!n) { ctx.addIssue({ code: "custom", message: "Enter a Uganda mobile number, for example 0772123456" }); return z.NEVER; }
  return n;
});

/** Whole UGX. Integers only, no strings, no floats, no negatives. */
export const ugx = z.number().int().positive().max(1_000_000_000);

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest("VALIDATION_ERROR", "Invalid request", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  return r.data;
}

export const uuid = z.uuid();
