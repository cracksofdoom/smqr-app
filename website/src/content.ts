/** Facts the pages share. Every figure here comes from the thesis or the repository's tests. */

export const CONTROLS = [
  {
    name: "The shop, shown",
    body: "After the signature checks out, the app shows the registered name and the shopfront photo a field agent took, and asks: Is this the shop in front of you? The name comes from the provider's records, not from the code.",
  },
  {
    name: "A location check",
    body: "The signed code carries the till's location. If your phone is more than about 150 m from it, you get a warning. A sticker carried over from somewhere else stands out.",
  },
  {
    name: "Codes that expire",
    body: "A merchant with a smartphone shows a new code for each sale. It works once and expires after 120 seconds. A printed copy or a photo of it is refused.",
  },
  {
    name: "Instant alerts",
    body: "Every payment sends the merchant a push alert or an SMS. A shopkeeper who makes a sale and hears nothing knows at once that the code was swapped.",
  },
  {
    name: "Damage limits",
    body: "New merchants have payouts held for review and lower daily limits. A customer who paid the wrong shop can press Wrong shop for 30 minutes, which freezes the payee's pending balance while it is checked.",
  },
];

export const TESTS: { id: string; who: string; attempt: string; expect: string; pass: boolean }[] = [
  { id: "T1", who: "A1 sticker forger", attempt: "Plain EMVCo code for the attacker's number, placed over a till code", expect: "Refused: not signed", pass: true },
  { id: "T2", who: "A1 sticker forger", attempt: "Code with a fake signature tag", expect: "Refused: bad signature", pass: true },
  { id: "T3", who: "A2 look-alike merchant", attempt: "A second merchant's valid code, scanned at the first merchant's till", expect: "Other shop's name and photo, distance warning, no alert to the real shop", pass: true },
  { id: "T4", who: "A3 tamperer", attempt: "Amount and merchant ID changed, checksum recomputed", expect: "Refused: bad signature", pass: true },
  { id: "T5", who: "A4 replayer", attempt: "Pay a dynamic code, then scan a photo of it", expect: "Second payment refused", pass: true },
  { id: "T6", who: "A4 replayer", attempt: "Same dynamic code sent from two phones at once", expect: "Exactly one payment", pass: true },
  { id: "T7", who: "A5 link phisher", attempt: "Code containing a web link", expect: "Wallet does not open it", pass: true },
  { id: "T8", who: "A6 network attacker", attempt: "Intercept app traffic with a proxy and a self-signed certificate", expect: "Connection refused (pinning)", pass: false },
  { id: "T9", who: "A6 network attacker", attempt: "Connect with SSLv3, TLS 1.0 or TLS 1.1", expect: "Handshake fails", pass: false },
  { id: "T10", who: "A8 dishonest merchant", attempt: "Retry a payment with the same idempotency key", expect: "One payment only", pass: true },
  { id: "T11", who: "Forged provider callback", attempt: "Fake \"collection completed\" webhook, no or wrong signature", expect: "Rejected, no credit", pass: true },
  { id: "T12", who: "Forged provider callback", attempt: "The same valid webhook delivered twice", expect: "One ledger posting", pass: true },
];

export const ADVERSARIES: [string, string, string][] = [
  ["A1", "Sticker forger", "Prints any QR code and places it over a merchant's code."],
  ["A2", "Look-alike merchant", "Registers a genuine account, gets a validly signed code, and places it over another merchant's code."],
  ["A3", "Tamperer", "Changes payee, amount or currency in a genuine signed code and recomputes the checksum."],
  ["A4", "Replayer", "Photographs a genuine dynamic code and presents it again."],
  ["A5", "Link phisher", "Places a code that opens a phishing page to steal wallet credentials."],
  ["A6", "Network attacker", "Controls the network between wallet, merchant device and provider."],
  ["A7", "Key thief", "Steals key material or database contents from a careless deployment."],
  ["A8", "Dishonest merchant", "Claims a payment was not received, or makes codes for amounts the customer did not agree to."],
];

export const MEASURES: [string, string][] = [
  ["0.11 ms", "to verify one code offline in Node.js 22, on one 2.3 GHz Xeon core. Python 3.13 takes 0.28 ms."],
  ["9,000", "codes a second per core, so signature checks will never be the slow part."],
  ["306", "characters for a per-sale code (282 for a printed one). Both fit QR version 12 at level M, legible at about 3 cm."],
  ["11", "published test vectors. Two independent verifiers, in Python and Node.js, agree on every one."],
  ["10", "findings from a security audit of the team's own 2022 prototype, each with its fix."],
];

export const TEMPLATE_80: [string, string, string][] = [
  ["00", "ug.qpay", "Scheme identifier"],
  ["01", "1", "Profile version"],
  ["02", "qp2701", "Which provider key signed it"],
  ["03", "1797163500", "Expiry, in Unix seconds"],
  ["04", "Hn2c9QxV0aLr7tYb1KmZpw", "Nonce, used once"],
  ["05", "s8p1vht", "Geohash of the till (a cell about 150 m across)"],
];

/** The order verifyE runs its checks in (packages/smqr/src/profile-e.ts). It stops at the first failure. */
export const VERIFY_ORDER: [string, string][] = [
  ["Length and structure", "At most 512 characters, valid data objects, format version first and checksum last."],
  ["Checksum", "The CRC must match. This catches damage, not fraud: anyone can recompute it."],
  ["Signed at all", "Tag 81 must sit just before the checksum. A plain EMVCo code stops here."],
  ["Known key", "Tag 80 names the signing key. Unknown keys are refused."],
  ["Signature", "Ed25519 over everything before tag 81. Any changed byte fails here."],
  ["Fields", "Only now are the fields trusted: a dynamic code needs an amount and a sale reference, and amounts are positive whole shillings."],
  ["Expiry", "A code past its expiry time is refused."],
];

export const TEAM = ["Jjuuko Timothy Kibuuka", "Kabanda Sharif Ismail", "Balijawa Ian", "Mumbere Collins"];
