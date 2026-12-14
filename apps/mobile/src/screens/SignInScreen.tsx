/**
 * Phone + SMS code sign-in, in two steps. The code arrives by SMS (EgoSMS on the API side),
 * fills from the SMS autofill suggestion, and verifies itself once the sixth digit lands.
 */
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@xaui/native/button';
import { FieldGroup } from '@xaui/native/field-group';
import { InputOTP, type InputOTPHandle } from '@xaui/native/input-otp';
import { Icon } from '@xaui/native/system';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError, signIn } from '../api/client';
import { PhoneIcon, QrIcon, ShieldIcon } from '../components/icons';
import { Notice, Page } from '../components/ui';
import { normalizePhone } from '../lib/ids';
import { useSession } from '../session';

const RESEND_AFTER_S = 30;

function maskedNumber(e164: string) {
  const local = e164.replace('+256', '0');
  return `${local.slice(0, 4)} ••• ${local.slice(-3)}`;
}

export function SignInScreen() {
  const t = useXAUITheme();
  const insets = useSafeAreaInsets();
  const { reload } = useSession();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const otp = useRef<InputOTPHandle>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const request = async () => {
    const p = normalizePhone(phone);
    if (!p) return setErr('Enter a Uganda mobile number, for example 0772 123 456.');
    setBusy(true); setErr(null);
    try {
      await api('POST', '/v1/auth/otp/request', { phone: p });
      setSentTo(p); setCode(''); setWait(RESEND_AFTER_S);
      setTimeout(() => otp.current?.focus(), 300);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Check your data or Wi-Fi and try again.'); }
    finally { setBusy(false); }
  };

  const verify = async (value: string) => {
    if (!sentTo || value.length !== 6 || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api<{ accessToken: string; refreshToken: string }>('POST', '/v1/auth/otp/verify', { phone: sentTo, code: value, displayName: name.trim() || undefined, deviceName: 'phone' });
      await signIn(r.accessToken, r.refreshToken);
      await reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'No connection. Check your data or Wi-Fi and try again.');
      setCode(''); otp.current?.clear();
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, gap: 28 }}>
        <Column gap={16}>
          <Column width={56} height={56} borderRadius={t.radius.xl} backgroundColor={t.colors.accent} alignItems="center" justifyContent="center">
            <Icon as={QrIcon} size={28} color={t.colors.accentForeground} />
          </Column>
          <Column gap={8}>
            <Typography variant="h2" accessibilityRole="header">{sentTo ? 'Enter your code' : 'Pay any shop, safely'}</Typography>
            <Typography color={t.colors.muted}>
              {sentTo ? `We sent a 6-digit code by SMS to ${maskedNumber(sentTo)}. It expires in 5 minutes.` : 'Sign in with your mobile number. We will send you a one-time code by SMS.'}
            </Typography>
          </Column>
        </Column>

        {err ? <Notice tone="danger">{err}</Notice> : null}

        {!sentTo ? (
          <Column gap={16}>
            <TextField isInvalid={!!err && !normalizePhone(phone)}>
              <TextField.Label>Mobile number</TextField.Label>
              <FieldGroup>
                <FieldGroup.Prefix isDecorative><FieldGroup.Icon as={PhoneIcon} /></FieldGroup.Prefix>
                <FieldGroup.Field value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0772 123 456" autoComplete="tel" textContentType="telephoneNumber" returnKeyType="next" />
              </FieldGroup>
            </TextField>
            <TextField>
              <TextField.Label>Your name</TextField.Label>
              <TextField.Field value={name} onChangeText={setName} placeholder="Optional" autoComplete="name" textContentType="name" maxLength={80} returnKeyType="done" onSubmitEditing={request} />
              <TextField.Description>Shown to shops on your receipts.</TextField.Description>
            </TextField>
            <Button size="lg" onPress={request} isLoading={busy} isDisabled={phone.replace(/\D/g, '').length < 9}>Send code</Button>
          </Column>
        ) : (
          <Column gap={20}>
            <InputOTP
              ref={otp}
              maxLength={6}
              size="lg"
              value={code}
              onChangeText={setCode}
              onComplete={verify}
              isInvalid={!!err}
              isDisabled={busy}
              textInputProps={{ textContentType: 'oneTimeCode', autoComplete: 'sms-otp', accessibilityLabel: 'Six digit code from SMS' }}
            >
              <InputOTP.Group>
                {({ slots }) => slots.map((s) => <InputOTP.Box key={s.index} index={s.index} />)}
              </InputOTP.Group>
            </InputOTP>
            <Button size="lg" onPress={() => verify(code)} isLoading={busy} isDisabled={code.length !== 6}>Sign in</Button>
            <Row justifyContent="space-between" alignItems="center">
              <Button variant="ghost" size="sm" onPress={() => { setSentTo(null); setErr(null); }}>Change number</Button>
              <Button variant="ghost" size="sm" onPress={request} isDisabled={wait > 0 || busy}>
                {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
              </Button>
            </Row>
          </Column>
        )}

        <Row gap={10} alignItems="flex-start" marginTop="auto">
          <Icon as={ShieldIcon} size={18} color={t.colors.muted} />
          <Typography variant="body-sm" color={t.colors.muted} flex={1}>
            Never share your code, not even with someone who says they work for SMQR. We will never ask for it.
          </Typography>
        </Row>
      </Page>
    </KeyboardAvoidingView>
  );
}
