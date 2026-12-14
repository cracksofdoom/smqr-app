/**
 * Check 1 + 2: the verified shop (name from KYC, agent photo, area, months active) and the location result,
 * with one question: "Is this the shop in front of you?". No stops the payment and files a report.
 */
import React, { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform } from 'react-native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { Chip } from '@xaui/native/chip';
import { Divider } from '@xaui/native/divider';
import { FieldGroup } from '@xaui/native/field-group';
import { Icon } from '@xaui/native/system';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Payment } from '../api/types';
import { CheckIcon, MapPinIcon, PhoneIcon, StoreIcon } from '../components/icons';
import { Notice, Page } from '../components/ui';
import { formatUgx, idempotencyKey, normalizePhone } from '../lib/ids';
import type { Props } from '../navigation';
import { useSession } from '../session';

function formatDistance(m?: number) {
  if (m === undefined) return 'far';
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
}

export function ConfirmScreen({ route, navigation }: Props<'Confirm'>) {
  const t = useXAUITheme();
  const { resolved: r, location, source } = route.params;
  const { me } = useSession();
  const [amount, setAmount] = useState('');
  const [payFrom, setPayFrom] = useState(me?.phone?.replace('+256', '0') ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(idempotencyKey()).current; // same key on retry: one payment only (T10)
  const m = r.merchant;
  const fixedAmount = r.amount ?? undefined;
  const typed = Number(amount);
  const amountOk = fixedAmount !== undefined || (Number.isInteger(typed) && typed >= 500 && typed <= r.maxAmount);
  const amountError = fixedAmount === undefined && amount !== '' && !amountOk
    ? (typed < 500 ? 'The smallest payment is UGX 500.' : `This shop accepts up to ${formatUgx(r.maxAmount)} per payment.`)
    : null;
  const where = [m.area, m.city].filter(Boolean).join(', ');

  const pay = async () => {
    const phone = normalizePhone(payFrom);
    if (!phone) return setErr('Enter the mobile money number to pay from.');
    setBusy(true); setErr(null);
    try {
      const p = await api<Payment>('POST', '/v1/payments', {
        ...source, ...(fixedAmount === undefined ? { amount: typed } : {}),
        payerPhone: phone, confirmedShop: true, locationCheck: location.check, ...(location.area5 ? { payerArea5: location.area5 } : {}),
      }, { 'Idempotency-Key': key });
      navigation.replace('PaymentStatus', { id: p.id });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Try again: you will not be charged twice.'); } finally { setBusy(false); }
  };

  const notThisShop = async () => {
    if ('payload' in source) await api('POST', '/v1/reports/not-this-shop', { payload: source.payload }).catch(() => {});
    navigation.popToTop();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <Typography variant="h3" accessibilityRole="header">Is this the shop in front of you?</Typography>

        <Card radius="2xl" padding={0} gap={0}>
          {m.photoUrl ? (
            <Image source={{ uri: m.photoUrl }} style={{ width: '100%', height: 190, borderTopLeftRadius: t.radius['2xl'], borderTopRightRadius: t.radius['2xl'] }} accessibilityLabel="Shop photo taken by our field agent at registration" />
          ) : (
            <Column height={110} alignItems="center" justifyContent="center" backgroundColor={t.colors.surfaceSecondary} borderTopStartRadius={t.radius['2xl']} borderTopEndRadius={t.radius['2xl']}>
              <Icon as={StoreIcon} size={36} color={t.colors.muted} />
            </Column>
          )}
          <Card.Body padding={18} gap={12}>
            <Column gap={4}>
              <Card.Title fontSize={22} lineHeight={28}>{m.name}</Card.Title>
              {m.legalName ? <Card.Description>Registered as {m.legalName}</Card.Description> : null}
            </Column>
            <Row gap={8} flexWrap="wrap">
              {m.verified ? (
                <Chip variant="success-soft" size="sm"><Chip.Icon as={CheckIcon} /><Chip.Label>Verified shop</Chip.Label></Chip>
              ) : (
                <Chip variant="warning-soft" size="sm">Not verified</Chip>
              )}
              <Chip variant="default" size="sm">{m.monthsActive < 1 ? 'New this month' : `${m.monthsActive} month${m.monthsActive === 1 ? '' : 's'} on SMQR`}</Chip>
            </Row>
            <Divider />
            <Row gap={8} alignItems="center">
              <Icon as={MapPinIcon} size={16} color={t.colors.muted} />
              <Typography variant="body-sm" color={t.colors.muted} flex={1}>{where || 'Area not recorded'} · {m.code} · Till {r.till.label}</Typography>
            </Row>
          </Card.Body>
        </Card>

        {location.check === 'mismatch' ? (
          <Notice tone="danger" title="This shop is somewhere else">
            This code belongs to a shop in {where}, about {formatDistance(location.distanceM)} from you. Check you are paying the right shop.
          </Notice>
        ) : location.check === 'unchecked' ? (
          <Notice tone="warn" title="Location not checked">{m.kind === 'mobile' ? 'This is a mobile seller, so there is no fixed location to compare.' : 'We could not read your location. Check the shop name above carefully.'}</Notice>
        ) : (
          <Notice tone="ok" title="Location matches this shop" />
        )}
        {r.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}

        <Column gap={16}>
          {fixedAmount !== undefined ? (
            <Card variant="secondary" alignItems="center">
              <Card.Description>Amount set by the shop</Card.Description>
              <Card.Title fontSize={32} lineHeight={40}>{formatUgx(fixedAmount)}</Card.Title>
            </Card>
          ) : (
            <TextField isInvalid={!!amountError}>
              <TextField.Label>Amount</TextField.Label>
              <FieldGroup>
                <FieldGroup.Prefix isDecorative><Typography fontWeight="600" color={t.colors.muted}>UGX</Typography></FieldGroup.Prefix>
                <FieldGroup.Field value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="0" fontSize={20} fontWeight="600" accessibilityLabel="Amount in Uganda shillings" />
              </FieldGroup>
              {amountError ? <TextField.Error>{amountError}</TextField.Error> : <TextField.Description>Up to {formatUgx(r.maxAmount)}</TextField.Description>}
            </TextField>
          )}
          <TextField>
            <TextField.Label>Pay from</TextField.Label>
            <FieldGroup>
              <FieldGroup.Prefix isDecorative><FieldGroup.Icon as={PhoneIcon} /></FieldGroup.Prefix>
              <FieldGroup.Field value={payFrom} onChangeText={setPayFrom} keyboardType="phone-pad" placeholder="0772 123 456" />
            </FieldGroup>
            <TextField.Description>Your MTN or Airtel mobile money number.</TextField.Description>
          </TextField>
        </Column>

        {err ? <Notice tone="danger">{err}</Notice> : null}

        <Column gap={10}>
          <Button size="lg" onPress={pay} isLoading={busy} isDisabled={!amountOk}>Yes, pay this shop</Button>
          <Button size="lg" variant="danger-soft" onPress={notThisShop} isDisabled={busy}>No, this is not the shop</Button>
        </Column>
        <Typography variant="body-sm" color={t.colors.muted} textAlign="center">
          Next, your phone shows a mobile money prompt. Approve it with your PIN there. Never type your PIN into this app.
        </Typography>
      </Page>
    </KeyboardAvoidingView>
  );
}
