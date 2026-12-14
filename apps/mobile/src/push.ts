/**
 * Firebase Cloud Messaging for merchant payment alerts and payer receipts.
 * Needs android/app/google-services.json and ios/GoogleService-Info.plist from your Firebase project
 * (not committed). SMS alerts still work without push.
 */
import { getApp } from '@react-native-firebase/app';
import { getMessaging, getToken, requestPermission } from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { api } from './api/client';

export async function registerPush(): Promise<void> {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  const messaging = getMessaging(getApp());
  await requestPermission(messaging);
  const token = await getToken(messaging);
  if (token) await api('POST', '/v1/me/push-tokens', { token });
}
