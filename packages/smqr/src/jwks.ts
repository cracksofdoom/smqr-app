/** JSON Web Key Set handling for SMQR public keys (RFC 7517, OKP/Ed25519). */
import { b64url, b64urlDecode } from "./encoding.js";
import type { KeyRing } from "./profile-e.js";

export interface Ed25519Jwk { kty: "OKP"; crv: "Ed25519"; kid: string; x: string; use?: "sig"; alg?: "EdDSA" }
export interface Jwks { keys: Ed25519Jwk[] }

export function toJwk(kid: string, publicKey: Uint8Array): Ed25519Jwk {
  return { kty: "OKP", crv: "Ed25519", kid, use: "sig", alg: "EdDSA", x: b64url(publicKey) };
}

/** Builds a key ring from a JWKS, skipping any key that is not a well-formed Ed25519 public key. */
export function keyRingFromJwks(jwks: unknown): KeyRing {
  const ring: KeyRing = {};
  const keys = (jwks as { keys?: unknown })?.keys;
  if (!Array.isArray(keys)) return ring;
  for (const k of keys) {
    if (!k || typeof k !== "object") continue;
    const j = k as Record<string, unknown>;
    if (j.kty !== "OKP" || j.crv !== "Ed25519" || typeof j.kid !== "string" || typeof j.x !== "string") continue;
    if ("d" in j) continue; // never accept private material in a key set
    try {
      const x = b64urlDecode(j.x);
      if (x.length === 32) ring[j.kid] = x;
    } catch { /* skip */ }
  }
  return ring;
}
