import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { Icon } from '@xaui/native/system';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { ChevronRightIcon, HashIcon, LogOutIcon, ReceiptIcon, ScanIcon, StoreIcon } from '../components/icons';
import { Notice, Page, SectionLabel } from '../components/ui';
import type { Props } from '../navigation';
import { useSession } from '../session';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function HomeScreen({ navigation }: Props<'Home'>) {
  const t = useXAUITheme();
  const insets = useSafeAreaInsets();
  const { me, signOut } = useSession();
  const firstName = me?.display_name?.trim().split(/\s+/)[0];
  const isMerchant = me?.role === 'merchant';

  return (
    <Page contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, gap: 24 }}>
      <Row justifyContent="space-between" alignItems="center">
        <Column gap={2} flex={1}>
          <Typography variant="body-sm" color={t.colors.muted}>{greeting()}</Typography>
          <Typography variant="h3" numberOfLines={1} accessibilityRole="header">{firstName ?? me?.phone.replace('+256', '0')}</Typography>
        </Column>
        <Button variant="ghost" isIconOnly accessibilityLabel="Sign out" onPress={signOut}>
          <Button.Icon as={LogOutIcon} />
        </Button>
      </Row>

      <Card isPressable color={t.colors.accent} size="lg" onPress={() => navigation.navigate('Scan')} accessibilityLabel="Scan to pay">
        <Card.Header flexDirection="row" justifyContent="space-between" alignItems="center">
          <Column width={52} height={52} borderRadius={t.radius.lg} backgroundColor="rgba(255,255,255,0.18)" alignItems="center" justifyContent="center">
            <Icon as={ScanIcon} size={28} color={t.colors.accentForeground} />
          </Column>
          <Icon as={ChevronRightIcon} size={22} color={t.colors.accentForeground} />
        </Card.Header>
        <Card.Body>
          <Card.Title fontSize={24} lineHeight={30}>Scan to pay</Card.Title>
          <Card.Description>Point your camera at the shop's SMQR code. We check it is real before you pay.</Card.Description>
        </Card.Body>
      </Card>

      <Row gap={12}>
        <Card isPressable flex={1} onPress={() => navigation.navigate('PayWithCode')}>
          <Card.Header><Icon as={HashIcon} size={22} color={t.colors.accent} /></Card.Header>
          <Card.Body>
            <Card.Title>Pay with code</Card.Title>
            <Card.Description>For shops without a QR</Card.Description>
          </Card.Body>
        </Card>
        <Card isPressable flex={1} onPress={() => navigation.navigate('History')}>
          <Card.Header><Icon as={ReceiptIcon} size={22} color={t.colors.accent} /></Card.Header>
          <Card.Body>
            <Card.Title>My payments</Card.Title>
            <Card.Description>Receipts and status</Card.Description>
          </Card.Body>
        </Card>
      </Row>

      <Column gap={10}>
        <SectionLabel>{isMerchant ? 'Your shop' : 'Sell with SMQR'}</SectionLabel>
        <Card isPressable variant="secondary" onPress={() => navigation.navigate(isMerchant ? 'MerchantHome' : 'MerchantApply')}>
          <Card.Body flexDirection="row" alignItems="center" gap={14}>
            <Icon as={StoreIcon} size={24} color={t.colors.accent} />
            <Column flex={1} gap={2}>
              <Card.Title>{isMerchant ? 'Open my shop' : 'Register my shop'}</Card.Title>
              <Card.Description>{isMerchant ? 'Take payments, see your balance, request payouts' : 'Get paid by QR, straight to mobile money'}</Card.Description>
            </Column>
            <Icon as={ChevronRightIcon} size={20} color={t.colors.muted} />
          </Card.Body>
        </Card>
      </Column>

      <Notice tone="info" title="Your PIN stays with you">
        You approve every payment on your phone's mobile money prompt. Never type your PIN into this app.
      </Notice>
    </Page>
  );
}
