/**
 * SMQR profile E, version 1.
 * An EMVCo merchant-presented payload with SMQR metadata in template 80
 * and an Ed25519 signature (Z85) in template 81, immediately before the CRC (63).
 * Normative text: thesis appendix A. Test vectors: test/test-vectors.json.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { crc16, parseTlv, tlv, tlvMap, utf8, z85Decode, z85Encode, type DataObject } from "./encoding.js";

export const DEFAULT_GUI = "ug.qpay";
/** "SMQR-E1" followed by a zero byte: domain separation for profile E signatures. */
export const DST_E = new Uint8Array([0x53, 0x4d, 0x51, 0x52, 0x2d, 0x45, 0x31, 0x00]);
export const MAX_LENGTH = 512;

export type VerifyResult =
  | "ACCEPT"
  | "REJECT_LENGTH"
  | "REJECT_FORMAT"
  | "REJECT_CRC"
  | "REJECT_UNSIGNED"
  | "REJECT_UNKNOWN_KID"
  | "REJECT_SIGNATURE"
  | "REJECT_EXPIRED"
  | "REJECT_AMOUNT";

export interface CodeFields {
  merchantId: string;
  name: string;
  city: string;
  mcc: string;
  kid: string;
  /** Expiry, Unix seconds. */
  exp: number;
  /** 16 random bytes, unpadded base64url (22 chars). */
  nonce: string;
  /** 7-character geohash of the till. */
  geohash: string;
  /** Whole UGX, positive integer as a decimal string. Present for dynamic codes only. */
  amount?: string;
  /** Order reference (EMVCo 62/05). Required for dynamic codes. */
  reference?: string;
  /** Till label (EMVCo 62/07). */
  terminal?: string;
  /** Override point-of-initiation ("11" static, "12" dynamic). Only for building negative test vectors. */
  poi?: "11" | "12";
  gui?: string;
  countryCode?: string;
  currency?: string;
}

/** Signs the message bytes. Backed by a KMS/HSM in production. */
export type Signer = (message: Uint8Array) => Promise<Uint8Array> | Uint8Array;

export function buildUnsignedBody(f: CodeFields): string {
  const gui = f.gui ?? DEFAULT_GUI;
  const poi = f.poi ?? (f.amount !== undefined ? "12" : "11");
  let body = tlv("00", "01") + tlv("01", poi);
  body += tlv("26", tlv("00", gui) + tlv("01", f.merchantId));
  body += tlv("52", f.mcc) + tlv("53", f.currency ?? "800");
  if (f.amount !== undefined) body += tlv("54", f.amount);
  body += tlv("58", f.countryCode ?? "UG") + tlv("59", f.name) + tlv("60", f.city);
  if (f.reference !== undefined || f.terminal !== undefined) {
    let add = "";
    if (f.reference !== undefined) add += tlv("05", f.reference);
    if (f.terminal !== undefined) add += tlv("07", f.terminal);
    body += tlv("62", add);
  }
  body += tlv("80", tlv("00", gui) + tlv("01", "1") + tlv("02", f.kid) + tlv("03", String(f.exp)) + tlv("04", f.nonce) + tlv("05", f.geohash));
  return body;
}

export function signedMessage(body: string): Uint8Array {
  const b = utf8(body);
  const m = new Uint8Array(DST_E.length + b.length);
  m.set(DST_E, 0);
  m.set(b, DST_E.length);
  return m;
}

export async function buildE(f: CodeFields, sign: Signer): Promise<string> {
  const gui = f.gui ?? DEFAULT_GUI;
  const body = buildUnsignedBody(f);
  const sig = await sign(signedMessage(body));
  if (sig.length !== 64) throw new Error("signer must return a 64-byte Ed25519 signature");
  let s = body + tlv("81", tlv("00", gui) + tlv("01", z85Encode(sig))) + "6304";
  s += crc16(utf8(s));
  if (s.length > MAX_LENGTH) throw new Error("payload exceeds 512 characters");
  return s;
}

export interface DecodedCode {
  gui: string;
  merchantId: string;
  name: string;
  city: string;
  mcc: string;
  currency: string;
  country: string;
  kind: "static" | "dynamic";
  amount?: number;
  reference?: string;
  terminal?: string;
  kid: string;
  exp: number;
  nonce: string;
  geohash: string;
}

export interface VerifyOutcome { result: VerifyResult; code?: DecodedCode }

/** Public keys by kid, as 32-byte raw Ed25519 keys. */
export type KeyRing = Record<string, Uint8Array>;

export interface VerifyOptions { gui?: string }

/**
 * Verifies a profile-E payload. Checks run in the order of the spec and stop at the first failure.
 * The signature is checked before any field is trusted, apart from length, structure and CRC.
 */
export function verifyE(s: string, keys: KeyRing, nowSeconds: number, opts: VerifyOptions = {}): VerifyOutcome {
  const gui = opts.gui ?? DEFAULT_GUI;
  const reject = (result: VerifyResult): VerifyOutcome => ({ result });
  if (typeof s !== "string" || s.length > MAX_LENGTH) return reject("REJECT_LENGTH");

  let objs: DataObject[];
  let top: Record<string, string>;
  try {
    objs = parseTlv(s);
    top = tlvMap(objs);
  } catch {
    return reject("REJECT_FORMAT");
  }
  const first = objs[0], last = objs[objs.length - 1];
  if (!first || !last || first.tag !== "00" || first.value !== "01" || last.tag !== "63" || last.value.length !== 4) return reject("REJECT_FORMAT");
  if (crc16(utf8(s.slice(0, -4))) !== last.value.toUpperCase()) return reject("REJECT_CRC");
  const sigObj = objs[objs.length - 2];
  if (!sigObj || sigObj.tag !== "81") return reject("REJECT_UNSIGNED");

  let meta: Record<string, string>, sigT: Record<string, string>, acct: Record<string, string>;
  try {
    meta = tlvMap(parseTlv(top["80"] ?? ""));
    sigT = tlvMap(parseTlv(sigObj.value));
    acct = tlvMap(parseTlv(top["26"] ?? ""));
  } catch {
    return reject("REJECT_FORMAT");
  }
  if (sigT["00"] !== gui || meta["00"] !== gui || acct["00"] !== gui || meta["01"] !== "1") return reject("REJECT_FORMAT");

  const kid = meta["02"] ?? "";
  const pk = Object.prototype.hasOwnProperty.call(keys, kid) ? keys[kid] : undefined;
  if (!pk) return reject("REJECT_UNKNOWN_KID");

  let ok = false;
  try {
    const sig = z85Decode(sigT["01"] ?? "");
    ok = sig.length === 64 && ed25519.verify(sig, signedMessage(s.slice(0, sigObj.pos)), pk);
  } catch {
    ok = false;
  }
  if (!ok) return reject("REJECT_SIGNATURE");

  // Signature is good: fields below are authentic. Check semantics.
  if (!/^[0-9]{1,10}$/.test(meta["03"] ?? "")) return reject("REJECT_FORMAT");
  const poi = top["01"];
  const amt = top["54"];
  let add: Record<string, string> = {};
  try {
    if (top["62"] !== undefined) add = tlvMap(parseTlv(top["62"]));
  } catch {
    return reject("REJECT_FORMAT");
  }
  if (poi === "12") {
    if (amt === undefined || !add["05"]) return reject("REJECT_FORMAT");
  } else if (poi === "11") {
    if (amt !== undefined) return reject("REJECT_FORMAT");
  } else return reject("REJECT_FORMAT");
  if (amt !== undefined && !/^[1-9][0-9]{0,12}$/.test(amt)) return reject("REJECT_AMOUNT");
  const exp = Number(meta["03"]);
  if (nowSeconds > exp) return reject("REJECT_EXPIRED");
  if (!acct["01"] || !meta["04"] || !meta["05"]) return reject("REJECT_FORMAT");

  const code: DecodedCode = {
    gui,
    merchantId: acct["01"],
    name: top["59"] ?? "",
    city: top["60"] ?? "",
    mcc: top["52"] ?? "",
    currency: top["53"] ?? "",
    country: top["58"] ?? "",
    kind: poi === "12" ? "dynamic" : "static",
    kid,
    exp,
    nonce: meta["04"],
    geohash: meta["05"],
  };
  if (amt !== undefined) code.amount = Number(amt);
  if (add["05"] !== undefined) code.reference = add["05"];
  if (add["07"] !== undefined) code.terminal = add["07"];
  return { result: "ACCEPT", code };
}

/** Convenience for callers that hold a private key (tests, dev). Production signs inside a KMS. */
export function localSigner(privateKey32: Uint8Array): Signer {
  return (m) => ed25519.sign(m, privateKey32);
}

export function publicKeyFromSeed(seed32: Uint8Array): Uint8Array {
  return ed25519.getPublicKey(seed32);
}

export function randomNonce(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
