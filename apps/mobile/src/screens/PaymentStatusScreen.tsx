/** Receipt. Tells the payer to show it to the cashier (check 4) and offers "Wrong shop" for 30 minutes (check 5). */
import React, { useEffect, useState } from 'react';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { Divider } from '@xaui/native/divider';
import { Spinner } from '@xaui/native/spinner';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Payment } from '../api/types';
import { AlertIcon, CheckIcon, FlagIcon, XCircleIcon } from '../components/icons';
import { Detail, Loading, Notice, Page, StatusChip } from '../components/ui';
import { formatUgx } from '../lib/ids';
import type { Props } from '../navigation';

export function PaymentStatusScreen({ route, navigation }: Props<'PaymentStatus'>) {
  const t = useXAUITheme();
  const [p, setP] = useState<Payment | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    let stop = false, delay = 2000;
    const tick = async () => {
      try {
        const next = await api<Payment>('GET', `/v1/payments/${route.params.id}`);
        if (stop) return;
        setP(next);
        if (next.status === 'initiated' || next.status === 'pending') { delay = Math.min(delay * 1.5, 10000); setTimeout(tick, delay); }
      } catch { if (!stop) setTimeout(tick, 5000); }
    };
    tick();
    return () => { stop = true; };
  }, [route.params.id]);

  const report = async () => {
    setReporting(true);
    try { await api('POST', `/v1/payments/${route.params.id}/report-wrong-shop`, {}); setMsg('Reported. We have put a hold on this payment and will contact you.'); }
    catch (e) { setMsg((e as ApiError).message); }
    finally { setReporting(false); }
  };

  if (!p) return <Loading label="Loading receipt" />;
  const waiting = p.status === 'pending' || p.status === 'initiated';
  const open = p.canReportWrongShopUntil && new Date(p.canReportWrongShopUntil).getTime() > Date.now();
  const mark = p.status === 'succeeded'
    ? { icon: CheckIcon, bg: t.colors.success, fg: t.colors.successForeground }
    : p.status === 'failed' ? { icon: XCircleIcon, bg: t.colors.dangerSoft, fg: t.colors.danger }
      : { icon: AlertIcon, bg: t.colors.warningSoft, fg: t.colors.warningSoftForeground };

  return (
    <Page>
      <Column alignItems="center" gap={12} paddingTop={12}>
        <Column width={72} height={72} borderRadius={36} backgroundColor={waiting ? t.colors.warningSoft : mark.bg} alignItems="center" justifyContent="center">
          {waiting ? <Spinner size="lg" variant="warning" accessibilityLabel="Waiting for approval" /> : <Icon as={mark.icon} size={36} color={mark.fg} />}
        </Column>
        <Typography variant="h1" textAlign="center" accessibilityRole="header">{formatUgx(p.amount)}</Typography>
        <Typography color={t.colors.muted} textAlign="center">to {p.merchantName}</Typography>
        <StatusChip status={p.status} size="md" alignSelf="center" />
      </Column>

      {waiting ? <Notice tone="warn" title="Check your phone">Approve the mobile money prompt with your PIN. This screen updates by itself.</Notice> : null}
      {p.status === 'succeeded' ? <Notice tone="ok" title="Show this screen to the cashier">Their phone should show the same amount and reference.</Notice> : null}
      {p.status === 'failed' ? <Notice tone="danger" title="Payment failed">{p.failureReason ? `${p.failureReason}. ` : ''}You were not charged.</Notice> : null}
      {p.status === 'held' ? <Notice tone="warn" title="On hold">This payment is on hold after your report. We will contact you.</Notice> : null}

      <Card>
        <Card.Body gap={12}>
          <Detail label="Reference" value={p.reference ?? '—'} />
          <Divider />
          <Detail label="Merchant" value={p.merchantCode} />
          <Divider />
          <Detail label="Date" value={new Date(p.createdAt).toLocaleString()} />
        </Card.Body>
      </Card>

      {msg ? <Notice tone="info">{msg}</Notice> : null}

      <Column gap={10}>
        <Button size="lg" onPress={() => navigation.popToTop()}>Done</Button>
        {open && !msg ? (
          <Button size="lg" variant="danger-soft" onPress={report} isLoading={reporting}>
            <Button.Icon as={FlagIcon} />
            <Button.Label>Wrong shop? Report it</Button.Label>
          </Button>
        ) : null}
      </Column>
    </Page>
  );
}
