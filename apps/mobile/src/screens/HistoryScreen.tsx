import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl } from 'react-native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { EmptyState } from '@xaui/native/empty-state';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column } from '@xaui/native/view';
import { api } from '../api/client';
import { ReceiptIcon } from '../components/icons';
import { Loading, Notice, StatusChip } from '../components/ui';
import { formatUgx } from '../lib/ids';
import type { Props } from '../navigation';

interface PaymentRow { id: string; amount: number; status: string; created_at: string; merchant_name: string }

function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay ? `Today, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export function HistoryScreen({ navigation }: Props<'History'>) {
  const t = useXAUITheme();
  const [rows, setRows] = useState<PaymentRow[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await api<PaymentRow[]>('GET', '/v1/payments')); setFailed(false); }
    catch { setFailed(true); setRows((r) => r ?? []); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (!rows) return <Loading label="Loading payments" />;
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.colors.background }}
      contentContainerStyle={{ padding: 20, gap: 12, flexGrow: 1 }}
      data={rows}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.colors.accent} />}
      ListHeaderComponent={failed ? <Notice tone="danger" title="Could not load payments">Pull down to try again.</Notice> : undefined}
      ListEmptyComponent={failed ? undefined : (
        <Column flex={1} justifyContent="center">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon"><Icon as={ReceiptIcon} /></EmptyState.Media>
              <EmptyState.Title>No payments yet</EmptyState.Title>
              <EmptyState.Description>Every shop you pay shows up here, with its receipt.</EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Button onPress={() => navigation.replace('Scan')}>Scan to pay</Button>
            </EmptyState.Content>
          </EmptyState>
        </Column>
      )}
      renderItem={({ item }) => (
        <Card isPressable size="sm" onPress={() => navigation.navigate('PaymentStatus', { id: item.id })} accessibilityLabel={`${formatUgx(item.amount)} to ${item.merchant_name}, ${item.status}`}>
          <Card.Body flexDirection="row" alignItems="center" gap={12}>
            <Column flex={1} gap={2}>
              <Card.Title numberOfLines={1}>{item.merchant_name}</Card.Title>
              <Card.Description>{when(item.created_at)}</Card.Description>
            </Column>
            <Column alignItems="flex-end" gap={6}>
              <Typography fontWeight="700">{formatUgx(item.amount)}</Typography>
              <StatusChip status={item.status} size="xs" />
            </Column>
          </Card.Body>
        </Card>
      )}
    />
  );
}
