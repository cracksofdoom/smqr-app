/**
 * Check 3: a fresh signed code per sale, shown on the merchant's own screen (a sticker cannot cover it).
 * Expires after 120 s; the screen watches for the payment and shows the result.
 */
import React, { useEffect, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { EmptyState } from '@xaui/native/empty-state';
import { FieldGroup } from '@xaui/native/field-group';
import { ProgressBar } from '@xaui/native/progress-bar';
import { Icon } from '@xaui/native/system';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import { CheckCircleIcon, QrIcon, XCircleIcon } from '../components/icons';
import { Notice, Page } from '../components/ui';
import { formatUgx } from '../lib/ids';
import type { Props } from '../navigation';

interface Code { id: string; payload: string; amount: number; reference: string; expiresAt: number }
interface PaymentRow { id: string; amount: number; status: string; reference: string | null }

export function SellScreen({ route }: Props<'Sell'>) {
  const t = useXAUITheme();
  const [amount, setAmount] = useState('');
  const [code, setCode] = useState<Code | null>(null);
  const [ttl, setTtl] = useState(120);
  const [left, setLeft] = useState(0);
  const [paid, setPaid] = useState<PaymentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const create = async () => {
    setErr(null); setPaid(null); setBusy(true);
    try {
      const c = await api<Code>('POST', `/v1/tills/${route.params.tillId}/codes/dynamic`, { amount: Number(amount) });
      const s = Math.max(1, c.expiresAt - Math.floor(Date.now() / 1000));
      setTtl(s); setLeft(s); setCode(c);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Check your data or Wi-Fi and try again.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!code) return;
    const tick = setInterval(() => setLeft(Math.max(0, code.expiresAt - Math.floor(Date.now() / 1000))), 1000);
    const poll = setInterval(async () => {
      const rows = await api<PaymentRow[]>('GET', '/v1/merchants/me/payments?limit=10').catch(() => [] as PaymentRow[]);
      const hit = rows.find((r) => r.reference === code.reference);
      if (hit && (hit.status === 'succeeded' || hit.status === 'failed')) { setPaid(hit); setCode(null); }
    }, 2000);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [code]);

  const reset = () => { setPaid(null); setCode(null); setAmount(''); };

  if (paid) {
    const ok = paid.status === 'succeeded';
    return (
      <Page contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}>
        <EmptyState color={ok ? t.colors.success : t.colors.danger}>
          <EmptyState.Header>
            <EmptyState.Media variant="icon"><Icon as={ok ? CheckCircleIcon : XCircleIcon} /></EmptyState.Media>
            <EmptyState.Title fontSize={28} lineHeight={36}>{ok ? `Received ${formatUgx(paid.amount)}` : 'Payment failed'}</EmptyState.Title>
            <EmptyState.Description>{ok ? `Reference ${paid.reference}. Check it matches the customer's receipt.` : 'The customer was not charged. Make a new code to try again.'}</EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content gap={8}>
            <Button onPress={reset}>New sale</Button>
            {!ok ? <Button variant="tertiary" onPress={create} isLoading={busy}>Same amount again</Button> : null}
          </EmptyState.Content>
        </EmptyState>
      </Page>
    );
  }

  if (code && left > 0) {
    const urgent = left <= 20;
    return (
      <Page contentContainerStyle={{ flexGrow: 1, padding: 20, gap: 20, justifyContent: 'center' }}>
        <Column alignItems="center" gap={4}>
          <Typography variant="body-sm" color={t.colors.muted}>Till {route.params.tillLabel} · customer scans to pay</Typography>
          <Typography variant="h1" accessibilityRole="header">{formatUgx(code.amount)}</Typography>
        </Column>
        <Card alignItems="center" padding={24}>
          {/* Always on white: phone cameras read dark-on-light codes most reliably, whatever the app's mode. */}
          <Column padding={12} borderRadius={16} backgroundColor="#FFFFFF">
            <QRCode value={code.payload} size={248} ecl="M" color="#000000" backgroundColor="#FFFFFF" />
          </Column>
        </Card>
        <ProgressBar value={left} maxValue={ttl} variant={urgent ? 'warning' : 'primary'} size="sm">
          <ProgressBar.Header>
            <ProgressBar.Label>Ref {code.reference}</ProgressBar.Label>
            <Typography variant="body-sm" color={urgent ? t.colors.warning : t.colors.muted}>Expires in {left}s</Typography>
          </ProgressBar.Header>
          <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
        </ProgressBar>
        <Button variant="tertiary" onPress={() => setCode(null)}>Cancel sale</Button>
      </Page>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <Typography color={t.colors.muted}>Type the amount, then turn your screen to the customer. Each code works once and expires after 2 minutes.</Typography>
        {code ? <Notice tone="warn" title="Code expired">Nobody paid in time. Make a new code for the same amount.</Notice> : null}
        {err ? <Notice tone="danger">{err}</Notice> : null}
        <TextField size="lg">
          <TextField.Label>Amount</TextField.Label>
          <FieldGroup>
            <FieldGroup.Prefix isDecorative><Typography fontWeight="600" color={t.colors.muted}>UGX</Typography></FieldGroup.Prefix>
            <FieldGroup.Field value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="0" fontSize={24} fontWeight="700" autoFocus accessibilityLabel="Sale amount in Uganda shillings" />
          </FieldGroup>
          <TextField.Description>{amount ? formatUgx(Number(amount)) : 'Minimum UGX 500'}</TextField.Description>
        </TextField>
        <Button size="lg" onPress={create} isLoading={busy} isDisabled={Number(amount) < 500}>
          <Button.Icon as={QrIcon} />
          <Button.Label>{code ? 'New code, same amount' : 'Show payment code'}</Button.Label>
        </Button>
      </Page>
    </KeyboardAvoidingView>
  );
}
