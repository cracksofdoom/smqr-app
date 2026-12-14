import { initializeSslPinning, isSslPinningAvailable } from 'react-native-ssl-public-key-pinning';
import { API_HOST, PINNED_KEYS } from '../config';

/** Certificate pinning (thesis test T8). In release builds the app refuses to start without pins. */
export async function setupPinning(): Promise<void> {
  if (__DEV__) return;
  if (!isSslPinningAvailable() || PINNED_KEYS.length < 2) {
    throw new Error('Certificate pinning is not configured. Add a current and a backup key to src/config.ts.');
  }
  await initializeSslPinning({ [API_HOST]: { includeSubdomains: false, publicKeyHashes: PINNED_KEYS } });
}
