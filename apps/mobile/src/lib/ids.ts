/** Random idempotency key: 24 bytes as hex (48 chars). */
export function idempotencyKey(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export function formatUgx(n: number): string {
  return 'UGX ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
/** 0772123456 or +256772123456 to E.164. Uganda only for now. */
export function normalizePhone(input: string): string | null {
  const d = input.replace(/[\s()-]/g, '');
  const m = /^(?:\+?256|0)(7\d{8})$/.exec(d);
  return m ? `+256${m[1]}` : null;
}
