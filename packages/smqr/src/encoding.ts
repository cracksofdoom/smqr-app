/** Low-level encodings used by SMQR profile E. No platform APIs beyond TextEncoder. */

const enc = new TextEncoder();
export const utf8 = (s: string): Uint8Array => enc.encode(s);

/** Z85 (ZeroMQ RFC 32). Input length must be a multiple of 4. */
const Z85 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";

export function z85Encode(b: Uint8Array): string {
  if (b.length % 4 !== 0) throw new Error("z85: length must be a multiple of 4");
  let out = "";
  for (let i = 0; i < b.length; i += 4) {
    let v = ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
    let chunk = "";
    for (let j = 0; j < 5; j++) {
      chunk = Z85[v % 85] + chunk;
      v = Math.floor(v / 85);
    }
    out += chunk;
  }
  return out;
}

export function z85Decode(s: string): Uint8Array {
  if (s.length % 5 !== 0) throw new Error("z85: bad length");
  const out = new Uint8Array((s.length / 5) * 4);
  for (let i = 0, o = 0; i < s.length; i += 5, o += 4) {
    let v = 0;
    for (let j = 0; j < 5; j++) {
      const d = Z85.indexOf(s[i + j]!);
      if (d < 0) throw new Error("z85: bad character");
      v = v * 85 + d;
    }
    if (v > 0xffffffff) throw new Error("z85: overflow");
    out[o] = (v >>> 24) & 255;
    out[o + 1] = (v >>> 16) & 255;
    out[o + 2] = (v >>> 8) & 255;
    out[o + 3] = v & 255;
  }
  return out;
}

/** CRC-16/CCITT-FALSE as 4 upper-case hex digits. Check value of "123456789" is 29B1. */
export function crc16(data: Uint8Array): string {
  let crc = 0xffff;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface DataObject { tag: string; value: string; pos: number }

/** EMVCo TLV: 2-digit ID, 2-digit decimal length (01..99), value. */
export function tlv(tag: string, value: string): string {
  if (!/^\d\d$/.test(tag)) throw new Error(`bad tag ${tag}`);
  const n = value.length;
  if (n < 1 || n > 99) throw new Error(`length of ${tag} out of range: ${n}`);
  return `${tag}${String(n).padStart(2, "0")}${value}`;
}

export function parseTlv(s: string): DataObject[] {
  const objs: DataObject[] = [];
  let i = 0;
  while (i < s.length) {
    const tag = s.slice(i, i + 2);
    const len = s.slice(i + 2, i + 4);
    if (!/^\d\d$/.test(tag) || !/^\d\d$/.test(len)) throw new Error("tlv: bad header");
    const n = Number(len);
    const value = s.slice(i + 4, i + 4 + n);
    if (n < 1 || value.length !== n) throw new Error("tlv: truncated");
    objs.push({ tag, value, pos: i });
    i += 4 + n;
  }
  return objs;
}

export function tlvMap(objs: DataObject[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const o of objs) {
    if (o.tag in m) throw new Error(`tlv: duplicate tag ${o.tag}`);
    m[o.tag] = o.value;
  }
  return m;
}

export function b64url(b: Uint8Array): string {
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
