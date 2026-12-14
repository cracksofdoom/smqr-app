/**
 * Every payment this shop has received, with today / 7-day / 30-day totals.
 * Payer numbers stay masked: a merchant sees enough to match a receipt, not to build a contact list.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl } from 'react-native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { EmptyState } from '@xaui/native/empty-state';
import { Segment } from '@xaui/native/segment';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { ReceivedPayment, ReceivedSummary, Tally } from '../api/types';
import { ReceiptIcon } from '../components/icons';
import { Loading, Notice, StatusChip } from '../components/ui';
import { formatUgx } from '../lib/ids';
import type { Props } from '../navigation';

type Filter = 'all' | 'succeeded' | 'pending' | 'failed';
const PAGE = 30;

function when(iso: string) {
  const d = new Date(iso);
  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `Today, ${t}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${t}`;
}

function Stat({ label, tally }: { label: string; tally: Tally }) {
  const t = useXAUITheme();
  return (
    <Column flex={1} gap={2}>
      <Typography variant="body-xs" color={t.colors.muted}>{label}</Typography>
      <Typography fontWeight="700" fontSize={15} numberOfLines={1} adjustsFontSizeToFit>{formatUgx(tally.total)}</Typography>
      <Typography variant="body-xs" color={t.colors.muted}>{tally.count} {tally.count === 1 ? 'payment' : 'payments'}</Typography>
    </Column>
  );
}

export function PaymentsReceivedScreen(_: Props<'PaymentsReceived'>) {
  const t = useXAUITheme();
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState<ReceivedPayment[] | null>(null);
  const [sum, setSum] = useState<ReceivedSummary | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const query = (f: Filter, before?: string) =>
    `/v1/merchants/me/payments?limit=${PAGE}${f === 'all' ? '' : `&status=${f}`}${before ? `&before=${encodeURIComponent(before)}` : ''}`;

  const load = useCallback(async (f: Filter) => {
    try {
      const [r, s] = await Promise.all([api<ReceivedPayment[]>('GET', query(f)), api<ReceivedSummary>('GET', '/v1/merchants/me/payments/summary')]);
      setRows(r); setSum(s); setMore(r.length === PAGE); setErr(null);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Pull down to try again.'); setRows((x) => x ?? []); }
  }, []);
  useEffect(() => { setRows(null); load(filter); }, [filter, load]);

  const refresh = async () => { setRefreshing(true); await load(filter); setRefreshing(false); };
  const loadMore = async () => {
    if (!rows?.length || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await api<ReceivedPayment[]>('GET', query(filter, rows[rows.length - 1].created_at));
      setRows([...rows, ...r]); setMore(r.length === PAGE);
    } catch { setErr('Could not load more. Try again.'); }
    finally { setLoadingMore(false); }
  };

  const header = (
    <Column gap={16} marginBottom={4}>
      {sum ? (
        <Card>
          <Card.Body flexDirection="row" gap={12}>
            <Stat label="Today" tally={sum.today} />
            <Stat label="Last 7 days" tally={sum.week} />
            <Stat label="Last 30 days" tally={sum.month} />
          </Card.Body>
        </Card>
      ) : null}
      <Segment value={filter} onValueChange={(v) => setFilter(v as Filter)} size="sm">
        <Segment.Item value="all"><Segment.Label>All</Segment.Label></Segment.Item>
        <Segment.Item value="succeeded"><Segment.Label>Paid</Segment.Label></Segment.Item>
        <Segment.Item value="pending"><Segment.Label>Waiting</Segment.Label></Segment.Item>
        <Segment.Item value="failed"><Segment.Label>Failed</Segment.Label></Segment.Item>
      </Segment>
      {err ? <Notice tone="danger">{err}</Notice> : null}
    </Column>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.colors.background }}
      contentContainerStyle={{ padding: 20, gap: 10, flexGrow: 1 }}
      data={rows ?? []}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.colors.accent} />}
      ListHeaderComponent={header}
      ListEmptyComponent={rows === null ? <Loading /> : err ? undefined : (
        <EmptyState variant="outlined" size="sm" padding={20}>
          <EmptyState.Header>
            <EmptyState.Media variant="icon"><Icon as={ReceiptIcon} /></EmptyState.Media>
            <EmptyState.Title>{filter === 'all' ? 'No payments yet' : 'Nothing here'}</EmptyState.Title>
            <EmptyState.Description>{filter === 'all' ? 'Payments appear here the moment they land.' : 'No payments with this status.'}</EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      )}
      ListFooterComponent={more ? <Button variant="tertiary" onPress={loadMore} isLoading={loadingMore} marginTop={6}>Show older payments</Button> : undefined}
      renderItem={({ item }) => (
        <Card size="sm" accessible accessibilityLabel={`${formatUgx(item.amount)} from ${item.payer_phone}, ${item.status}, ${when(item.created_at)}`}>
          <Card.Body flexDirection="row" alignItems="center" gap={12}>
            <Column flex={1} gap={2}>
              <Typography fontWeight="700">{formatUgx(item.amount)}</Typography>
              <Typography variant="body-xs" color={t.colors.muted} numberOfLines={1}>
                {item.payer_phone} · {item.code_kind === 'static' ? (item.code_name ?? 'Sticker') : `Sale ${item.reference ?? ''}`}
              </Typography>
              <Typography variant="body-xs" color={t.colors.muted}>{when(item.created_at)} · Till {item.till}</Typography>
            </Column>
            <StatusChip status={item.status} size="xs" />
          </Card.Body>
        </Card>
      )}
    />
  );
}
