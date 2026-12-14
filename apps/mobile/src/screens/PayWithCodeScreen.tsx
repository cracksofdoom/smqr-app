/** U1: pay a USSD merchant with merchant code + 6-digit sale code from the cashier. */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Button } from '@xaui/native/button';
import { FieldGroup } from '@xaui/native/field-group';
import { InputOTP } from '@xaui/native/input-otp';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Resolved } from '../api/types';
import { StoreIcon } from '../components/icons';
import { Notice, Page } from '../components/ui';
import { checkLocation } from '../lib/location';
import type { Props } from '../navigation';

export function PayWithCodeScreen({ navigation }: Props<'PayWithCode'>) {
  const t = useXAUITheme();
  const [digits, setDigits] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const merchantCode = `MRC${digits}`;
  const ready = digits.length === 6 && otp.length === 6;

  const go = async (code = otp) => {
    if (digits.length !== 6 || code.length !== 6 || busy) return;
    setBusy(true); setErr(null);
    try {
      const resolved = await api<Resolved>('POST', '/v1/codes/resolve', { merchantCode, otp: code });
      const location = await checkLocation(resolved.till.geohash, resolved.merchant.kind === 'mobile');
      navigation.replace('Confirm', { source: { merchantCode, otp: code }, resolved, location });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Check your data or Wi-Fi and try again.'); }
    finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <Typography color={t.colors.muted}>
          Ask the cashier for their merchant code and the 6-digit sale code their phone received by SMS.
        </Typography>

        {err ? <Notice tone="danger">{err}</Notice> : null}

        <TextField>
          <TextField.Label>Merchant code</TextField.Label>
          <FieldGroup>
            <FieldGroup.Prefix isDecorative>
              <Typography fontWeight="600" color={t.colors.muted}>MRC</Typography>
            </FieldGroup.Prefix>
            <FieldGroup.Field value={digits} onChangeText={(v) => setDigits(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="000123" maxLength={6} accessibilityLabel="Merchant code digits" />
            <FieldGroup.Suffix isDecorative><FieldGroup.Icon as={StoreIcon} /></FieldGroup.Suffix>
          </FieldGroup>
          <TextField.Description>Printed on the shop's sign or sticker.</TextField.Description>
        </TextField>

        <Column gap={8}>
          <Typography fontWeight="500">Sale code</Typography>
          <InputOTP maxLength={6} value={otp} onChangeText={setOtp} onComplete={(v) => go(v)} isInvalid={!!err} textInputProps={{ accessibilityLabel: 'Six digit sale code' }}>
            <InputOTP.Group>
              {({ slots }) => slots.map((s) => <InputOTP.Box key={s.index} index={s.index} />)}
            </InputOTP.Group>
          </InputOTP>
          <Typography variant="body-sm" color={t.colors.muted}>Valid for 5 minutes and one payment only.</Typography>
        </Column>

        <Button size="lg" onPress={() => go()} isLoading={busy} isDisabled={!ready}>Find the shop</Button>
        <Typography variant="body-sm" color={t.colors.muted} textAlign="center">You will see the shop and confirm it before any money moves.</Typography>
      </Page>
    </KeyboardAvoidingView>
  );
}
