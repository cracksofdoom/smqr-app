import { b64urlDecode, crc16, parseTlv, tlv, utf8 } from "../smqr/encoding";
import { verifyE, type VerifyOutcome, type VerifyResult } from "../smqr/profile-e";

/** Test vector E2 from packages/smqr/test/test-vectors.json: a real signed dynamic code. */
export const E2 =
  "00020101021226240007ug.qpay0109MRC0001235204541153038005405150005802UG5918Kato General Store6007Kampala62110507T1-004280770007ug.qpay010110206qp2701031017971635000422Hn2c9QxV0aLr7tYb1KmZpw0507s8p1vht81950007ug.qpay0180EL}szoN$D{3QjNftYm:qnUko*6mGtX4%/7X0sg5v9INECVs?F+]]d?rrdOimn9?^W]pezL!i$VS*KIf!6304BCAF";

/** The test provider's public key (kid qp2701), from the same file. */
export const KEYS = { qp2701: b64urlDecode("X1fJtG34OAMJj_G_NJ0xYQonKjZRxOgAocQ10PsGBsI") };

/** The vector's issue time. The test suite checks E2 at this moment, and so does the page. */
export const ISSUED_AT = 1797163300;

export function verify(payload: string, nowSeconds = ISSUED_AT): VerifyOutcome {
  return verifyE(payload, KEYS, nowSeconds);
}

/** What a forger does after editing: rebuild the TLV string and recompute the CRC so it still parses. */
export function rebuild(payload: string, change: (tag: string, value: string) => string | null): string {
  const objs = parseTlv(payload).filter((o) => o.tag !== "63");
  const body = objs
    .map((o) => {
      const v = change(o.tag, o.value);
      return v === null ? "" : tlv(o.tag, v);
    })
    .join("") + "6304";
  return body + crc16(utf8(body));
}

export interface Segment { tag: string; text: string; role: "head" | "plain" | "meta" | "sig" | "crc" }

/** Splits a payload into its top-level data objects for display. Falls back to one plain run. */
export function segments(payload: string): Segment[] {
  try {
    return parseTlv(payload).map((o) => ({
      tag: o.tag,
      text: payload.slice(o.pos, o.pos + 4 + o.value.length),
      role: o.tag === "80" ? "meta" : o.tag === "81" ? "sig" : o.tag === "63" ? "crc" : "plain",
    }));
  } catch {
    return [{ tag: "", text: payload, role: "plain" }];
  }
}

export const VERDICT: Record<VerifyResult, { ok: boolean; title: string; detail: string }> = {
  ACCEPT: { ok: true, title: "Signature valid", detail: "Signed by the provider's key qp2701. The wallet would now show the shop's verified name and photo." },
  REJECT_SIGNATURE: { ok: false, title: "Refused: bad signature", detail: "Something before tag 81 changed after the provider signed it. Fixing the checksum does not help." },
  REJECT_UNSIGNED: { ok: false, title: "Refused: not signed", detail: "There is no tag 81. A plain EMVCo code from a printer is refused before any money moves." },
  REJECT_EXPIRED: { ok: false, title: "Refused: expired", detail: "Dynamic codes live for 120 seconds. A photo of an old code is turned away." },
  REJECT_CRC: { ok: false, title: "Refused: checksum wrong", detail: "The last four characters no longer match the rest. Tick \"fix the checksum\" to forge properly." },
  REJECT_FORMAT: { ok: false, title: "Refused: not a payment code", detail: "The data objects do not parse as an SMQR code." },
  REJECT_LENGTH: { ok: false, title: "Refused: too long", detail: "SMQR codes are at most 512 characters." },
  REJECT_UNKNOWN_KID: { ok: false, title: "Refused: unknown key", detail: "The code names a signing key the wallet does not trust." },
  REJECT_AMOUNT: { ok: false, title: "Refused: bad amount", detail: "Amounts must be whole, positive shillings." },
};
