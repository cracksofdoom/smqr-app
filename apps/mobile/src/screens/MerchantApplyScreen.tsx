import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Button } from '@xaui/native/button';
import { EmptyState } from '@xaui/native/empty-state';
import { FieldGroup } from '@xaui/native/field-group';
import { Icon } from '@xaui/native/system';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import { CameraIcon, CheckCircleIcon, MapPinIcon, PhoneIcon, ShieldIcon } from '../components/icons';
import { Notice, Page, SectionLabel } from '../components/ui';
import { normalizePhone } from '../lib/ids';
import type { Props } from '../navigation';

const STEPS = [
  { icon: CameraIcon, text: 'A field agent visits and photographs your shop. Customers see that photo, so nobody can pose as you.' },
  { icon: MapPinIcon, text: 'The agent records your location, so customers are warned if a code is used far from your shop.' },
  { icon: ShieldIcon, text: 'Once verified, sign in again and start selling.' },
];

export function MerchantApplyScreen({ navigation }: Props<'MerchantApply'>) {
  const t = useXAUITheme();
  const [name, setName] = useState('');
  const [payout, setPayout] = useState('');
  const [reg, setReg] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async () => {
    const p = normalizePhone(payout);
    if (!p) return setErr('Enter the mobile money number for payouts, for example 0772 123 456.');
    setBusy(true); setErr(null);
    try {
      const r = await api<{ code: string }>('POST', '/v1/merchants', { tradingName: name.trim(), payoutPhone: p, registrationNo: reg.trim() || undefined });
      setDone(r.code);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Check your data or Wi-Fi and try again.'); } finally { setBusy(false); }
  };

  if (done) {
    return (
      <Page contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}>
        <EmptyState color={t.colors.success}>
          <EmptyState.Header>
            <EmptyState.Media variant="icon"><Icon as={CheckCircleIcon} /></EmptyState.Media>
            <EmptyState.Title>Application {done} received</EmptyState.Title>
            <EmptyState.Description>A field agent will visit to photograph your shop and record its location. Sign in again after approval to start selling.</EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button onPress={() => navigation.popToTop()}>Back to home</Button>
          </EmptyState.Content>
        </EmptyState>
      </Page>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <Typography color={t.colors.muted}>Get paid by QR straight to your mobile money. Customers see your registered name and a photo our agent takes, never one you upload.</Typography>

        {err ? <Notice tone="danger">{err}</Notice> : null}

        <Column gap={16}>
          <TextField>
            <TextField.Label>Shop name</TextField.Label>
            <TextField.Field value={name} onChangeText={setName} maxLength={25} placeholder="As written on your signboard" autoCapitalize="words" />
            <TextField.Description>{name.length}/25 characters</TextField.Description>
          </TextField>
          <TextField>
            <TextField.Label>Payout number</TextField.Label>
            <FieldGroup>
              <FieldGroup.Prefix isDecorative><FieldGroup.Icon as={PhoneIcon} /></FieldGroup.Prefix>
              <FieldGroup.Field value={payout} onChangeText={setPayout} keyboardType="phone-pad" placeholder="0772 123 456" />
            </FieldGroup>
            <TextField.Description>The mobile money number your sales are paid out to.</TextField.Description>
          </TextField>
          <TextField>
            <TextField.Label>URSB registration number</TextField.Label>
            <TextField.Field value={reg} onChangeText={setReg} placeholder="Optional" autoCapitalize="characters" />
          </TextField>
        </Column>

        <Button size="lg" onPress={submit} isLoading={busy} isDisabled={name.trim().length < 2 || !payout}>Apply</Button>

        <Column gap={12}>
          <SectionLabel>What happens next</SectionLabel>
          {STEPS.map((s) => (
            <Row key={s.text} gap={12} alignItems="flex-start">
              <Icon as={s.icon} size={20} color={t.colors.accent} />
              <Typography variant="body-sm" flex={1}>{s.text}</Typography>
            </Row>
          ))}
        </Column>
      </Page>
    </KeyboardAvoidingView>
  );
}
