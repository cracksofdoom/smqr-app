const ugxFmt = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 });
export const ugx = (n: number) => `UGX ${ugxFmt.format(Math.round(n))}`;
export const num = (n: number) => ugxFmt.format(n);

/** Kampala is UTC+3 all year; the portal shows Kampala time whatever the admin's machine says. */
const TZ = "Africa/Kampala";
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export const kampalaDay = (d: Date) => keyFmt.format(d);
export function when(iso: string) {
  const d = new Date(iso);
  if (kampalaDay(d) === kampalaDay(new Date())) return `Today ${timeFmt.format(d)}`;
  return `${dayFmt.format(d)}, ${timeFmt.format(d)}`;
}
export const full = (iso: string) => fullFmt.format(new Date(iso));
export const date = (iso: string) => dateFmt.format(new Date(iso));
export const shortDay = (key: string) => dayFmt.format(new Date(`${key}T12:00:00+03:00`));
export const weekday = (key: string) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" }).format(new Date(`${key}T12:00:00+03:00`));

/** +256772123456 → +256 772 123 456 */
export const phone = (p: string) => p.replace(/^\+256(\d{3})(\d{3})(\d{3})$/, "+256 $1 $2 $3");

/** Start of today / N days ago in Kampala, as ISO, for the date filters. */
export function since(days: number) {
  const today = kampalaDay(new Date());
  const start = new Date(`${today}T00:00:00+03:00`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start.toISOString();
}

export const statusLabel: Record<string, string> = {
  succeeded: "Paid", pending: "Waiting for PIN", initiated: "Starting", failed: "Failed", held: "On hold", reversed: "Reversed",
  active: "Active", suspended: "Suspended", issued: "Live", revoked: "Withdrawn", consumed: "Used", expired: "Expired",
  open: "Open",
};
export const statusTone: Record<string, "ok" | "warn" | "bad" | "quiet"> = {
  succeeded: "ok", pending: "warn", initiated: "warn", failed: "bad", held: "warn", reversed: "quiet",
  active: "ok", suspended: "bad", issued: "ok", revoked: "quiet", consumed: "quiet", expired: "quiet", open: "warn",
};
