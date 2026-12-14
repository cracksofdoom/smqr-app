/**
 * Scanner. Each QR goes through the offline verifier first. Rejected codes stop here with a clear reason:
 * no "continue anyway" (spec V15), and nothing in a code is ever opened as a link.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, useCameraDevice, useCameraPermission, useCodeScanner } from 'react-native-vision-camera';
import { Button } from '@xaui/native/button';
import { EmptyState } from '@xaui/native/empty-state';
import { Spinner } from '@xaui/native/spinner';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row, Stack } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Resolved } from '../api/types';
import { CameraIcon, HashIcon } from '../components/icons';
import { Notice } from '../components/ui';
import { checkLocation } from '../lib/location';
import type { Props } from '../navigation';
import { verifyScanned } from '../security/verifier';

const FRAME = 260;

export function ScanScreen({ navigation }: Props<'Scan'>) {
  const t = useXAUITheme();
  const insets = useSafeAreaInsets();
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handling = useRef(false);

  useEffect(() => { if (!hasPermission) requestPermission(); }, [hasPermission, requestPermission]);

  const onPayload = useCallback(async (payload: string) => {
    if (handling.current) return;
    handling.current = true; setBusy(true); setError(null);
    try {
      const offline = await verifyScanned(payload);
      if (offline.result !== 'ACCEPT' || !offline.code) { setError(offline.message); return; }
      const resolved = await api<Resolved>('POST', '/v1/codes/resolve', { payload });
      const location = await checkLocation(resolved.till.geohash, resolved.merchant.kind === 'mobile');
      navigation.replace('Confirm', { source: { payload }, resolved, location });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not check this code. Check your connection.');
    } finally {
      setBusy(false);
      setTimeout(() => { handling.current = false; }, 1500);
    }
  }, [navigation]);

  const scanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codes) => { const v = codes[0]?.value; if (v) onPayload(v); },
  });

  if (!hasPermission || !device) {
    return (
      <Column flex={1} justifyContent="center" padding={24} paddingTop={insets.top + 56} backgroundColor={t.colors.background}>
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon"><Icon as={CameraIcon} /></EmptyState.Media>
            <EmptyState.Title>{device ? 'Camera access needed' : 'No camera found'}</EmptyState.Title>
            <EmptyState.Description>
              {device ? 'Allow camera access to scan a shop\'s payment code. The camera is only used while this screen is open.' : 'You can still pay a shop with its merchant code.'}
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content gap={8}>
            {device ? <Button onPress={requestPermission}>Allow camera</Button> : null}
            <Button variant="tertiary" onPress={() => navigation.replace('PayWithCode')}>Pay with code instead</Button>
          </EmptyState.Content>
        </EmptyState>
      </Column>
    );
  }

  const ring = error ? t.colors.danger : busy ? t.colors.warning : '#FFFFFF';
  return (
    <Stack flex={1} backgroundColor="#000000">
      <Camera style={StyleSheet.absoluteFill} device={device} isActive={!busy} codeScanner={scanner} />
      <Stack.Item top={0} bottom={0} start={0} end={0} alignItems="center" justifyContent="center">
        <Column width={FRAME} height={FRAME} borderRadius={28} borderWidth={3} borderColor={ring} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <Typography marginTop={20} color="#FFFFFF" fontWeight="600" textAlign="center" style={styles.shadow}>
          {busy ? 'Checking code…' : 'Point at the shop\'s payment code'}
        </Typography>
      </Stack.Item>
      <Stack.Item bottom={0} start={0} end={0} padding={20} paddingBottom={insets.bottom + 20} gap={12} backgroundColor={t.colors.background} borderTopStartRadius={28} borderTopEndRadius={28}>
        {busy ? (
          <Row gap={10} alignItems="center" paddingVertical={8}>
            <Spinner size="sm" />
            <Typography variant="body-sm">Verifying the signature and the shop…</Typography>
          </Row>
        ) : error ? (
          <Notice tone="danger" title="Do not pay with this code">{error}</Notice>
        ) : (
          <Typography variant="body-sm" color={t.colors.muted}>Only SMQR codes work here. Anything else is refused, never opened.</Typography>
        )}
        <Button variant="tertiary" onPress={() => navigation.replace('PayWithCode')}>
          <Button.Icon as={HashIcon} />
          <Button.Label>Enter merchant code instead</Button.Label>
        </Button>
      </Stack.Item>
    </Stack>
  );
}

const styles = StyleSheet.create({ shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } });
