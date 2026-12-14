/**
 * Check 2: compare the phone's position with the till's signed geohash, on the device.
 * Only "match", "mismatch" or "unchecked" leaves the phone, plus a ~5 km cell used for fraud reports.
 */
import Geolocation from '@react-native-community/geolocation';
import { PermissionsAndroid, Platform } from 'react-native';
import { distanceMetres, geohashDecode, geohashEncode } from '@smqr/core';
import { LOCATION_RADIUS_M } from '../config';

export interface LocationResult { check: 'match' | 'mismatch' | 'unchecked'; distanceM?: number; area5?: string }

async function permitted(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export async function checkLocation(tillGeohash: string, mobileMerchant: boolean): Promise<LocationResult> {
  if (mobileMerchant || !(await permitted())) return { check: 'unchecked' };
  const pos = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
    Geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
  if (!pos) return { check: 'unchecked' };
  const d = distanceMetres(pos, geohashDecode(tillGeohash));
  return { check: d <= LOCATION_RADIUS_M ? 'match' : 'mismatch', distanceM: Math.round(d), area5: geohashEncode(pos.lat, pos.lon, 5) };
}
