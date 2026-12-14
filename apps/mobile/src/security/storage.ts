/** Secrets live in the iOS Keychain / Android Keystore, never in plain storage. */
import * as Keychain from 'react-native-keychain';

const opts = (service: string): Keychain.SetOptions => ({
  service,
  accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});

export async function saveSecret(service: string, value: string): Promise<void> {
  await Keychain.setGenericPassword('smqr', value, opts(service));
}
export async function loadSecret(service: string): Promise<string | null> {
  const r = await Keychain.getGenericPassword({ service });
  return r ? r.password : null;
}
export async function deleteSecret(service: string): Promise<void> {
  await Keychain.resetGenericPassword({ service });
}
