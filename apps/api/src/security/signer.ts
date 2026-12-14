/**
 * SMQR signing service. Production keys MUST live in a KMS or HSM (spec S12).
 * EnvSigner holds a seed in process memory and exists for development and tests only.
 */
import { localSigner, publicKeyFromSeed, toJwk, b64urlDecode, type Ed25519Jwk, type KeyRing } from "@smqr/core";
import type { Config } from "../config.js";

export interface SmqrSigner {
  readonly kid: string;
  readonly publicKey: Uint8Array;
  sign(message: Uint8Array): Promise<Uint8Array>;
}

export class EnvSigner implements SmqrSigner {
  readonly publicKey: Uint8Array;
  private readonly signFn: (m: Uint8Array) => Uint8Array | Promise<Uint8Array>;
  constructor(readonly kid: string, seedHex: string) {
    const seed = Uint8Array.from(Buffer.from(seedHex, "hex"));
    this.publicKey = publicKeyFromSeed(seed);
    this.signFn = localSigner(seed);
  }
  async sign(m: Uint8Array): Promise<Uint8Array> { return this.signFn(m); }
}

/**
 * Placeholder for a cloud KMS signer (AWS KMS ECC_NIST_EDWARDS25519, Google Cloud KMS EC_SIGN_ED25519,
 * or an HSM via PKCS#11). GUESS: confirm which KMS the deployment uses, then implement sign() with its SDK,
 * using pure Ed25519 over the full message (no pre-hash).
 */
export class KmsSigner implements SmqrSigner {
  constructor(readonly kid: string, readonly publicKey: Uint8Array) {}
  async sign(): Promise<Uint8Array> { throw new Error("KmsSigner not configured: implement for your KMS"); }
}

export function createSigner(cfg: Config): SmqrSigner {
  if (cfg.SMQR_SIGNER === "env") return new EnvSigner(cfg.SMQR_SIGNING_KID, cfg.SMQR_SIGNING_SEED_HEX!);
  throw new Error("SMQR_SIGNER=kms selected but no KMS adapter is wired in yet (see security/signer.ts)");
}

/** Current key plus retired keys still inside their validity period. */
export function publicKeySet(cfg: Config, signer: SmqrSigner): { jwks: { keys: Ed25519Jwk[] }; ring: KeyRing } {
  const keys: Ed25519Jwk[] = [toJwk(signer.kid, signer.publicKey)];
  const ring: KeyRing = { [signer.kid]: signer.publicKey };
  const extra = JSON.parse(cfg.SMQR_EXTRA_PUBLIC_KEYS) as { kid: string; x: string }[];
  for (const k of extra) {
    const x = b64urlDecode(k.x);
    if (x.length !== 32 || k.kid === signer.kid) continue;
    keys.push(toJwk(k.kid, x));
    ring[k.kid] = x;
  }
  return { jwks: { keys }, ring };
}
