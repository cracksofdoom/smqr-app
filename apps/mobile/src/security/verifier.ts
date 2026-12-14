/**
 * Offline-first verification (spec V13-V15). The app checks the signature against the provider key set
 * before it shows anything from the code, and never opens a URL found in a code.
 */
import { keyRingFromJwks, verifyE, type KeyRing, type VerifyResult } from '@smqr/core';
import { API_BASE_URL, JWKS_MAX_AGE_MS, SMQR_GUI } from '../config';
import { loadSecret, saveSecret } from './storage';

let ring: KeyRing = {};
let fetchedAt = 0;

export async function loadKeys(force = false): Promise<KeyRing> {
  if (!force && Date.now() - fetchedAt < JWKS_MAX_AGE_MS && Object.keys(ring).length) return ring;
  try {
    const r = await fetch(`${API_BASE_URL}/.well-known/smqr-keys.json`);
    if (r.ok) {
      const text = await r.text();
      const next = keyRingFromJwks(JSON.parse(text));
      if (Object.keys(next).length) {
        ring = next; fetchedAt = Date.now();
        await saveSecret('jwks', JSON.stringify({ at: fetchedAt, text }));
        return ring;
      }
    }
  } catch { /* offline: fall back to cache */ }
  const cached = await loadSecret('jwks');
  if (cached) {
    const c = JSON.parse(cached) as { at: number; text: string };
    ring = keyRingFromJwks(JSON.parse(c.text)); fetchedAt = c.at;
  }
  return ring;
}

export const MESSAGES: Record<VerifyResult, string> = {
  ACCEPT: 'Signed payment code',
  REJECT_LENGTH: 'This is not a payment code.',
  REJECT_FORMAT: 'This is not a payment code. Do not pay with it.',
  REJECT_CRC: 'The code is damaged. Scan again.',
  REJECT_UNSIGNED: 'This QR code is not signed. It may be a fake sticker. Do not pay.',
  REJECT_UNKNOWN_KID: 'This code was not issued by a trusted provider. Do not pay.',
  REJECT_SIGNATURE: 'This code has been changed or forged. Do not pay.',
  REJECT_EXPIRED: 'This code has expired. Ask the cashier for a new one.',
  REJECT_AMOUNT: 'This code has an invalid amount. Do not pay.',
};

export async function verifyScanned(payload: string) {
  let keys = await loadKeys();
  let out = verifyE(payload, keys, Math.floor(Date.now() / 1000), { gui: SMQR_GUI });
  if (out.result === 'REJECT_UNKNOWN_KID') {
    keys = await loadKeys(true); // the provider may have rotated keys
    out = verifyE(payload, keys, Math.floor(Date.now() / 1000), { gui: SMQR_GUI });
  }
  return { ...out, message: MESSAGES[out.result] };
}
