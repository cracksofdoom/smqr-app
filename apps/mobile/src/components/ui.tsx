/**
 * Shared screen pieces built on @xaui/native. Screens compose XAUI components directly;
 * this file holds only what more than one screen needs, so every screen reads the same way:
 * one scrolling Page, Notices for anything that must be read, StatusChips for payment state.
 */
import React from 'react';
import { RefreshControl, ScrollView, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '@xaui/native/alert';
import { Chip } from '@xaui/native/chip';
import { Spinner } from '@xaui/native/spinner';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import type { Payment } from '../api/types';
import { AlertIcon, CheckCircleIcon, InfoIcon, XCircleIcon } from './icons';

/** The scrolling body every screen sits in. */
export function Page({ children, onRefresh, refreshing = false, ...rest }: ScrollViewProps & { onRefresh?: () => void; refreshing?: boolean }) {
  const t = useXAUITheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 20, paddingBottom: 20 + insets.bottom, gap: 20 }}
      style={{ flex: 1, backgroundColor: t.colors.background }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} /> : undefined}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

/** Full-screen wait. */
export function Loading({ label }: { label?: string }) {
  const t = useXAUITheme();
  return (
    <Column flex={1} alignItems="center" justifyContent="center" gap={12} backgroundColor={t.colors.background}>
      <Spinner size="lg" accessibilityLabel={label ?? 'Loading'} />
      {label ? <Typography variant="body-sm" color={t.colors.muted}>{label}</Typography> : null}
    </Column>
  );
}

export type Tone = 'info' | 'ok' | 'warn' | 'danger';
const toneVariant = { info: 'secondary', ok: 'success-soft', warn: 'warning-soft', danger: 'danger-soft' } as const;
const toneIcon = { info: InfoIcon, ok: CheckCircleIcon, warn: AlertIcon, danger: XCircleIcon };

/** A message the user has to read. The meaning is always in the words, never only in the colour. */
export function Notice({ tone, title, children }: { tone: Tone; title?: string; children?: React.ReactNode }) {
  return (
    <Alert variant={toneVariant[tone]}>
      <Alert.Icon as={toneIcon[tone]} />
      <Alert.Content>
        {title ? <Alert.Title>{title}</Alert.Title> : null}
        {children ? <Alert.Description>{children}</Alert.Description> : null}
      </Alert.Content>
    </Alert>
  );
}

const statusLook: Record<Payment['status'], { label: string; variant: 'success-soft' | 'warning-soft' | 'danger-soft' | 'default' }> = {
  succeeded: { label: 'Paid', variant: 'success-soft' },
  pending: { label: 'Waiting for PIN', variant: 'warning-soft' },
  initiated: { label: 'Starting', variant: 'warning-soft' },
  failed: { label: 'Failed', variant: 'danger-soft' },
  held: { label: 'On hold', variant: 'warning-soft' },
  reversed: { label: 'Reversed', variant: 'default' },
};

export function StatusChip({ status, size = 'sm', alignSelf }: { status: string; size?: 'xs' | 'sm' | 'md'; alignSelf?: 'center' | 'flex-start' | 'flex-end' }) {
  const look = statusLook[status as Payment['status']] ?? { label: status, variant: 'default' as const };
  return (
    <Chip variant={look.variant} size={size} alignSelf={alignSelf}>
      <Chip.Dot />
      <Chip.Label>{look.label}</Chip.Label>
    </Chip>
  );
}

/** Small uppercase heading over a group of content. */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  const t = useXAUITheme();
  return (
    <Typography variant="body-xs" color={t.colors.muted} textTransform="uppercase" letterSpacing={0.8} fontWeight="600" accessibilityRole="header">
      {children}
    </Typography>
  );
}

/** A label and its value on one line, for receipts and details. */
export function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  const t = useXAUITheme();
  return (
    <Row justifyContent="space-between" alignItems="center" gap={16}>
      <Typography variant="body-sm" color={t.colors.muted}>{label}</Typography>
      <Typography variant="body-sm" fontWeight="600" textAlign="right" flexShrink={1}>{value}</Typography>
    </Row>
  );
}
