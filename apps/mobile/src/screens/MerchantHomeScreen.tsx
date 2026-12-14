/** Merchant dashboard: balance, live payment list (check 4), "customer paid but I got nothing", payouts. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@xaui/native/button';
import { Pressable } from 'react-native';
import { Card } from '@xaui/native/card';
import { Dialog } from '@xaui/native/dialog';
import { Divider } from '@xaui/native/divider';
import { EmptyState } from '@xaui/native/empty-state';
import { FieldGroup } from '@xaui/native/field-group';
import { Icon } from '@xaui/native/system';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Balance, Merchant } from '../api/types';
import { ChevronRightIcon, ClockIcon, FlagIcon, QrIcon, ReceiptIcon } from '../components/icons';
import { Loading, Notice, Page, SectionLabel, StatusChip, type Tone } from '../components/ui';
import { formatUgx, idempotencyKey } from '../lib/ids';
import type { Props } from '../navigation';

interface PaymentRow { id: string; amount: number; status: string; created_at: string; reference: string | null; till: string; payer_phone: string }

function NavRow({ icon, title, detail, onPress }: { icon: typeof QrIcon; title: string; detail: string; onPress: () => void }) {
  const t = useXAUITheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail}
      style={({ pressed }) => ({ backgroundColor: pressed ? t.colors.surface : 'transparent' })}>
      <Row alignItems="center" gap={12} paddingHorizontal={16} paddingVertical={14}>
        <Icon as={icon} size={22} color={t.colors.accent} />
        <Column flex={1} gap={2}>
          <Typography fontWeight="600">{title}</Typography>
          <Typography variant="body-xs" color={t.colors.muted}>{detail}</Typography>
        </Column>
        <Icon as={ChevronRightIcon} size={18} color={t.colors.muted} />
      </Row>
    </Pressable>
  );
}

export function MerchantHomeScreen({ navigation }: Props<'MerchantHome'>) {
  const t = useXAUITheme();
  const [m, setM] = useState<Merchant | null>(null);
  const [bal, setBal] = useState<Balance | null>(null);
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [payout, setPayout] = useState('');
  const [paying, setPaying] = useState(false);
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmMissing, setConfirmMissing] = useState(false);
  const payoutKey = useRef(idempotencyKey());

  const load = useCallback(async () => {
    try {
      const mm = await api<Merchant>('GET', '/v1/merchants/me'); setM(mm);
      if (mm.status === 'active') {
        setBal(await api<Balance>('GET', '/v1/merchants/me/balance'));
        setRows(await api<PaymentRow[]>('GET', '/v1/merchants/me/payments?limit=30'));
      }
    } catch (e) { setMsg({ tone: 'danger', text: e instanceof ApiError ? e.message : 'No connection. Pull down to try again.' }); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 10000); return () => clearInterval(id); }, [load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const reportMissing = async (tillId: string) => {
    try {
      const r = await api<{ flaggedMerchants: number }>('POST', `/v1/tills/${tillId}/report-missing-payment`, {});
      setMsg({ tone: 'warn', text: `Report sent. ${r.flaggedMerchants} suspicious account(s) flagged. Check your till for a replaced QR sticker.` });
    } catch (e) { setMsg({ tone: 'danger', text: (e as ApiError).message }); }
  };

  const requestPayout = async () => {
    setPaying(true);
    try {
      await api('POST', '/v1/merchants/me/payouts', { amount: Number(payout) }, { 'Idempotency-Key': payoutKey.current });
      payoutKey.current = idempotencyKey(); setPayout(''); setMsg({ tone: 'ok', text: 'Payout requested. It goes to your payout number.' }); load();
    } catch (e) { setMsg({ tone: 'danger', text: (e as ApiError).message }); }
    finally { setPaying(false); }
  };

  if (!m) return msg ? <Page><Notice tone={msg.tone}>{msg.text}</Notice></Page> : <Loading label="Loading your shop" />;

  if (m.status !== 'active') {
    return (
      <Page contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}>
        <EmptyState color={m.status === 'suspended' ? t.colors.danger : t.colors.warning}>
          <EmptyState.Header>
            <EmptyState.Media variant="icon"><Icon as={ClockIcon} /></EmptyState.Media>
            <EmptyState.Title>{m.trading_name}</EmptyState.Title>
            <EmptyState.Description>
              {m.status === 'suspended' ? 'This shop is suspended. Contact support to find out why.' : 'Waiting for verification. You can sell once a field agent has visited and verified your shop.'}
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </Page>
    );
  }

  const till = m.tills[0];
  const amount = Number(payout);
  const payoutError = payout && bal && amount > bal.available ? `You can withdraw up to ${formatUgx(bal.available)}.` : null;

  return (
    <Page onRefresh={refresh} refreshing={refreshing}>
      <Column gap={2}>
        <Typography variant="h3" accessibilityRole="header">{m.trading_name}</Typography>
        <Typography variant="body-sm" color={t.colors.muted}>Merchant {m.code}{till ? ` · Till ${till.label}` : ''}</Typography>
      </Column>

      {bal ? (
        <Card color={t.colors.accent} size="lg">
          <Card.Body gap={4}>
            <Card.Description>Available to withdraw</Card.Description>
            <Card.Title fontSize={34} lineHeight={42}>{formatUgx(bal.available)}</Card.Title>
          </Card.Body>
          <Card.Footer gap={20}>
            <Column>
              <Card.Description>Total owed</Card.Description>
              <Card.Title fontSize={15}>{formatUgx(bal.owed)}</Card.Title>
            </Column>
            {bal.held ? (
              <Column>
                <Card.Description>On hold</Card.Description>
                <Card.Title fontSize={15}>{formatUgx(bal.held)}</Card.Title>
              </Column>
            ) : null}
          </Card.Footer>
        </Card>
      ) : null}

      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      {till ? (
        <Button size="lg" onPress={() => navigation.navigate('Sell', { tillId: till.id, tillLabel: till.label })}>
          <Button.Icon as={QrIcon} />
          <Button.Label>New sale</Button.Label>
        </Button>
      ) : null}

      <Card padding={0}>
        <Card.Body gap={0}>
          <NavRow icon={QrIcon} title="QR stickers" detail="Design, issue and withdraw your printed codes" onPress={() => navigation.navigate('Codes')} />
          <Divider />
          <NavRow icon={ReceiptIcon} title="Payments received" detail="Every payment, with daily and monthly totals" onPress={() => navigation.navigate('PaymentsReceived')} />
        </Card.Body>
      </Card>

      <Column gap={10}>
        <SectionLabel>Recent payments</SectionLabel>
        {rows.length ? (
          <Card padding={0}>
            <Card.Body gap={0}>
              {rows.map((r, i) => (
                <Column key={r.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row alignItems="center" gap={12} paddingHorizontal={16} paddingVertical={12}>
                    <Column flex={1} gap={2}>
                      <Typography fontWeight="700">{formatUgx(r.amount)}</Typography>
                      <Typography variant="body-xs" color={t.colors.muted}>Ref {r.reference ?? '—'} · {r.payer_phone} · {new Date(r.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Typography>
                    </Column>
                    <StatusChip status={r.status} size="xs" />
                  </Row>
                </Column>
              ))}
            </Card.Body>
          </Card>
        ) : (
          <EmptyState variant="outlined" size="sm" padding={20}>
            <EmptyState.Header>
              <EmptyState.Media variant="icon"><Icon as={ReceiptIcon} /></EmptyState.Media>
              <EmptyState.Title>No payments yet</EmptyState.Title>
              <EmptyState.Description>Payments appear here the moment they land.</EmptyState.Description>
            </EmptyState.Header>
          </EmptyState>
        )}
      </Column>

      <Column gap={10}>
        <SectionLabel>Withdraw</SectionLabel>
        <Card>
          <Card.Body gap={12}>
            <TextField isInvalid={!!payoutError}>
              <TextField.Label>Amount</TextField.Label>
              <FieldGroup>
                <FieldGroup.Prefix isDecorative><Typography fontWeight="600" color={t.colors.muted}>UGX</Typography></FieldGroup.Prefix>
                <FieldGroup.Field value={payout} onChangeText={(v) => setPayout(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="0" />
              </FieldGroup>
              {payoutError ? <TextField.Error>{payoutError}</TextField.Error> : null}
            </TextField>
            <Button variant="secondary" onPress={requestPayout} isLoading={paying} isDisabled={!amount || !!payoutError}>Request payout</Button>
          </Card.Body>
        </Card>
      </Column>

      {till ? (
        <Button variant="danger-soft" onPress={() => setConfirmMissing(true)}>
          <Button.Icon as={FlagIcon} />
          <Button.Label>Customer paid but I got nothing</Button.Label>
        </Button>
      ) : null}
      {till ? (
        <Dialog isOpen={confirmMissing} onOpenChange={setConfirmMissing}>
          <Dialog.Overlay />
          <Dialog.Content gap={12}>
            <Dialog.Title>Customer paid but you got nothing?</Dialog.Title>
            <Dialog.Description>We will flag accounts paid near your shop in the last hour. Then check your till for a QR sticker someone may have covered or replaced.</Dialog.Description>
            <Column gap={8} marginTop={8}>
              <Button variant="danger" onPress={() => { setConfirmMissing(false); reportMissing(till.id); }}>Report</Button>
              <Button variant="ghost" onPress={() => setConfirmMissing(false)}>Cancel</Button>
            </Column>
          </Dialog.Content>
        </Dialog>
      ) : null}
    </Page>
  );
}
