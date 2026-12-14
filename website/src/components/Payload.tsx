import { segments } from "../lib/code";

export const TAG_NAMES: Record<string, string> = {
  "00": "Format version",
  "01": "Static or dynamic",
  "26": "Merchant account",
  "52": "Merchant category",
  "53": "Currency (800, UGX)",
  "54": "Amount",
  "58": "Country",
  "59": "Merchant name",
  "60": "City",
  "62": "Sale reference",
  "80": "SMQR security template: key id, expiry, nonce, till location",
  "81": "SMQR signature: Ed25519, by the provider",
  "63": "Checksum (CRC)",
};

/** The payload as typeset data: every top-level data object is one run, SMQR's two tags lit. */
export function Payload({ payload, labelled = false, className }: { payload: string; labelled?: boolean; className?: string }) {
  return (
    <p className={`payload ${className ?? ""}`} translate="no">
      {segments(payload).map((s, i) => (
        <span key={i} className={`seg seg-${s.role}`} title={TAG_NAMES[s.tag] ? `${s.tag}: ${TAG_NAMES[s.tag]}` : undefined}>
          {labelled && (s.role === "meta" || s.role === "sig") && (
            <span className="seg-tag">{s.role === "meta" ? "80 security" : "81 signature"}</span>
          )}
          {s.text}
        </span>
      ))}
    </p>
  );
}
