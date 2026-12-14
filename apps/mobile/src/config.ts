/**
 * App settings. Change API_BASE_URL and the pinned key hashes for each environment.
 * Pins are SHA-256 hashes of the server certificate's public key (SPKI), base64. Ship at least two:
 * the current key and a backup key, so a certificate rotation does not lock users out.
 * Get one with:
 *   openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null 2>/dev/null \
 *     | openssl x509 -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64
 */
import { Platform } from 'react-native';

// Debug: the Android emulator reaches your Mac at 10.0.2.2, the iOS simulator at localhost.
// On a real phone, put your Mac's Wi-Fi IP here, e.g. http://192.168.1.20:8080
const DEV_API = Platform.OS === 'android' ? 'http://172.16.14.104:8080' : 'http://localhost:8080';
export const API_BASE_URL = __DEV__ ? DEV_API : 'https://api.smqr.example'; // GUESS: production host not chosen yet
export const API_HOST = 'api.smqr.example';
export const PINNED_KEYS: string[] = [
  // 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', // current  - fill before release
  // 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=', // backup   - fill before release
];
export const SMQR_GUI = 'ug.qpay';
/** Distance beyond which the confirm screen warns that the code belongs to a shop elsewhere. GUESS: tune with field data. */
export const LOCATION_RADIUS_M = 150;
/** Re-fetch the provider key set at least daily (spec K19). */
export const JWKS_MAX_AGE_MS = 24 * 3600 * 1000;
