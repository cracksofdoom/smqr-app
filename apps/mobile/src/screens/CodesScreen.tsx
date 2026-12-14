/**
 * QR stickers: the till's live printed code, its history, and recent one-time sale codes.
 * Only one sticker per till works at a time. A new one withdraws the old the moment it is issued.
 */
import React, { useCallback, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { Chip } from '@xaui/native/chip';
import { Dialog } from '@xaui/native/dialog';
import { Divider } from '@xaui/native/divider';
import { EmptyState } from '@xaui/native/empty-state';
import { Segment } from '@xaui/native/segment';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { CodeItem, Merchant } from '../api/types';
import { QrIcon } from '../components/icons';
import { Sticker } from '../components/Sticker';
import { Loading, Notice, Page, SectionLabel, type Tone } from '../components/ui';
import { formatUgx } from '../lib/ids';
import { DEFAULT_DESIGN } from '../lib/sticker';
import type { Props } from '../navigation';

const stateLook: Record<CodeItem['state'], { label: string; variant: 'success-soft' | 'default' | 'warning-soft' }> = {
  issued: { label: 'Live', variant: 'success-soft' },
  consumed: { label: 'Paid', variant: 'success-soft' },
  revoked: { label: 'Withdrawn', variant: 'default' },
  expired: { label: 'Expired', variant: 'default' },
};

const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
const time = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

export function CodesScreen({ navigation }: Props<'Codes'>) {
  const t = useXAUITheme();
  const { width } = useWindowDimensions();
  const [m, setM] = useState<Merchant | null>(null);
  const [codes, setCodes] = useState<CodeItem[] | null>(null);
  const [tab, setTab] = useState<'static' | 'dynamic'>('static');
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirm, setConfirm] = useState<CodeItem | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [mm, cc] = await Promise.all([api<Merchant>('GET', '/v1/merchants/me'), api<CodeItem[]>('GET', '/v1/merchants/me/codes?limit=60')]);
      setM(mm); setCodes(cc);
    } catch (e) { setMsg({ tone: 'danger', text: e instanceof ApiError ? e.message : 'No connection. Pull down to try again.' }); setCodes((c) => c ?? []); }
  }, []);
  // Reload whenever the screen comes back into view, so a sticker issued in the designer shows at once.
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const withdraw = async (c: CodeItem) => {
    setBusy(true);
    try {
      await api('POST', `/v1/merchants/me/codes/${c.id}/revoke`, {});
      setMsg({ tone: 'warn', text: 'Sticker withdrawn. Anyone who scans it now is told not to pay. Take it off your till.' });
      await load();
    } catch (e) { setMsg({ tone: 'danger', text: e instanceof ApiError ? e.message : 'No connection. Try again.' }); }
    finally { setBusy(false); setConfirm(null); }
  };

  if (!m || !codes) return <Loading label="Loading your stickers" />;
  const till = m.tills[0];
  const stickers = codes.filter((c) => c.kind === 'static');
  const live = stickers.find((c) => c.state === 'issued');
  const older = stickers.filter((c) => c !== live);
  const sales = codes.filter((c) => c.kind === 'dynamic');
  const previewWidth = Math.min(width - 88, 300);

  return (
    <Page onRefresh={refresh} refreshing={refreshing}>
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      <Segment value={tab} onValueChange={(v) => setTab(v as 'static' | 'dynamic')}>
        <Segment.Item value="static"><Segment.Label>Printed stickers</Segment.Label></Segment.Item>
        <Segment.Item value="dynamic"><Segment.Label>Sale codes</Segment.Label></Segment.Item>
      </Segment>

      {tab === 'static' ? (
        <>
          {live && till ? (
            <Card size="lg">
              <Card.Body alignItems="center" gap={16}>
                <Row alignSelf="stretch" justifyContent="space-between" alignItems="center">
                  <Column flex={1} gap={2}>
                    <Card.Title numberOfLines={1}>{live.name ?? `Till ${live.till.label} sticker`}</Card.Title>
                    <Card.Description>Issued {day(live.createdAt)}</Card.Description>
                  </Column>
                  <Chip variant="success-soft" size="sm"><Chip.Dot /><Chip.Label>Live</Chip.Label></Chip>
                </Row>
                <Sticker design={live.design ?? DEFAULT_DESIGN} shop={m.trading_name} merchantCode={m.code} till={live.till.label} payload={live.payload} width={previewWidth} />
                <Row alignSelf="stretch" justifyContent="space-around">
                  <Column alignItems="center" gap={2}>
                    <Typography fontWeight="700">{live.payments.count}</Typography>
                    <Typography variant="body-xs" color={t.colors.muted}>Payments</Typography>
                  </Column>
                  <Column alignItems="center" gap={2}>
                    <Typography fontWeight="700">{formatUgx(live.payments.total)}</Typography>
                    <Typography variant="body-xs" color={t.colors.muted}>Received</Typography>
                  </Column>
                </Row>
              </Card.Body>
              <Card.Footer flexDirection="column" alignItems="stretch" gap={8}>
                <Button variant="secondary" onPress={() => navigation.navigate('StickerDesign', { tillId: live.till.id, tillLabel: live.till.label, codeId: live.id, design: live.design ?? DEFAULT_DESIGN, name: live.name ?? undefined })}>
                  Change the look
                </Button>
                <Button variant="danger-soft" onPress={() => setConfirm(live)}>Withdraw sticker</Button>
              </Card.Footer>
            </Card>
          ) : (
            <EmptyState variant="outlined" padding={24}>
              <EmptyState.Header>
                <EmptyState.Media variant="icon"><Icon as={QrIcon} /></EmptyState.Media>
                <EmptyState.Title>No live sticker</EmptyState.Title>
                <EmptyState.Description>A printed sticker lets customers pay any amount at your till, even when your phone is busy.</EmptyState.Description>
              </EmptyState.Header>
            </EmptyState>
          )}

          {till ? (
            <Button size="lg" onPress={() => navigation.navigate('StickerDesign', { tillId: till.id, tillLabel: till.label, replacing: !!live })}>
              <Button.Icon as={QrIcon} />
              <Button.Label>{live ? 'Design a new sticker' : 'Design a sticker'}</Button.Label>
            </Button>
          ) : null}

          {older.length ? (
            <Column gap={10}>
              <SectionLabel>Earlier stickers</SectionLabel>
              <Card padding={0}>
                <Card.Body gap={0}>
                  {older.map((c, i) => (
                    <Column key={c.id}>
                      {i > 0 ? <Divider /> : null}
                      <Row alignItems="center" gap={12} paddingHorizontal={16} paddingVertical={12}>
                        <Column flex={1} gap={2}>
                          <Typography fontWeight="600" numberOfLines={1}>{c.name ?? `Till ${c.till.label} sticker`}</Typography>
                          <Typography variant="body-xs" color={t.colors.muted}>
                            {day(c.createdAt)}{c.revokedAt ? ` to ${day(c.revokedAt)}` : ''} · {c.payments.count} paid · {formatUgx(c.payments.total)}
                          </Typography>
                        </Column>
                        <Chip variant={stateLook[c.state].variant} size="xs"><Chip.Label>{stateLook[c.state].label}</Chip.Label></Chip>
                      </Row>
                    </Column>
                  ))}
                </Card.Body>
              </Card>
            </Column>
          ) : null}
        </>
      ) : (
        <Column gap={10}>
          <Typography variant="body-sm" color={t.colors.muted}>Codes you showed on your screen for one sale. Each works once and expires after two minutes.</Typography>
          {sales.length ? (
            <Card padding={0}>
              <Card.Body gap={0}>
                {sales.map((c, i) => (
                  <Column key={c.id}>
                    {i > 0 ? <Divider /> : null}
                    <Row alignItems="center" gap={12} paddingHorizontal={16} paddingVertical={12}>
                      <Column flex={1} gap={2}>
                        <Typography fontWeight="700">{formatUgx(c.amount ?? 0)}</Typography>
                        <Typography variant="body-xs" color={t.colors.muted}>Ref {c.reference ?? '—'} · Till {c.till.label} · {time(c.createdAt)}</Typography>
                      </Column>
                      <Chip variant={stateLook[c.state].variant} size="xs"><Chip.Label>{stateLook[c.state].label}</Chip.Label></Chip>
                    </Row>
                  </Column>
                ))}
              </Card.Body>
            </Card>
          ) : (
            <EmptyState variant="outlined" size="sm" padding={20}>
              <EmptyState.Header>
                <EmptyState.Media variant="icon"><Icon as={QrIcon} /></EmptyState.Media>
                <EmptyState.Title>No sale codes yet</EmptyState.Title>
                <EmptyState.Description>Start a new sale from your shop screen to show one.</EmptyState.Description>
              </EmptyState.Header>
            </EmptyState>
          )}
        </Column>
      )}

      <Dialog isOpen={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <Dialog.Overlay />
        <Dialog.Content gap={12}>
          <Dialog.Title>Withdraw this sticker?</Dialog.Title>
          <Dialog.Description>It stops working straight away. Customers who scan it are told not to pay. Use this if the sticker was damaged, stolen or covered.</Dialog.Description>
          <Column gap={8} marginTop={8}>
            <Button variant="danger" isLoading={busy} onPress={() => confirm && withdraw(confirm)}>Withdraw</Button>
            <Button variant="ghost" onPress={() => setConfirm(null)}>Keep it</Button>
          </Column>
        </Dialog.Content>
      </Dialog>
    </Page>
  );
}
