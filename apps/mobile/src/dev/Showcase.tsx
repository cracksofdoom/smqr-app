/**
 * Screenshot showcase (development only). Renders the real screens with sample data and a sample
 * signed-in user, so the store page, README and website show the app as it really looks.
 *
 * Driven by scripts/capture-screenshots.mjs: it serves the scene index on http://localhost:8099/scene,
 * this component polls it, and the script takes a simulator screenshot after each change.
 * Nothing here runs unless src/dev/showcase.flag.ts says so, and never in a release build.
 */
import React, { useEffect, useState } from 'react';
import { LogBox } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Scaffold } from '@xaui/native/scaffold';
import { useColorMode, useXAUITheme, XAUIProvider } from '@xaui/native/theme';
import type { Payment, Resolved } from '../api/types';
import type { LocationResult } from '../lib/location';
import type { RootStack } from '../navigation';
import { ConfirmScreen } from '../screens/ConfirmScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { MerchantApplyScreen } from '../screens/MerchantApplyScreen';
import { MerchantHomeScreen } from '../screens/MerchantHomeScreen';
import { PayWithCodeScreen } from '../screens/PayWithCodeScreen';
import { PaymentStatusScreen } from '../screens/PaymentStatusScreen';
import { SellScreen } from '../screens/SellScreen';
import { SignInScreen } from '../screens/SignInScreen';
import { SessionContext, type Me } from '../session';
import { appTheme } from '../theme';

// Screenshots must not carry dev-only warning toasts.
LogBox.ignoreAllLogs(true);

const CONTROL_URL = 'http://localhost:8099/scene';
const Stack = createNativeStackNavigator<RootStack>();

// ---------- sample data (the demo merchant from apps/api seed, and test vector E2) ----------
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const customer: Me = { id: 'u1', phone: '+256772555301', display_name: 'Amina Nalwoga', role: 'customer' };
const merchantUser: Me = { id: 'u2', phone: '+256772000123', display_name: 'Kato Musa', role: 'merchant' };

const kato: Resolved = {
  codeId: 'c1', kind: 'dynamic', amount: 15000, reference: 'T1-0042', expiresAt: Math.floor(Date.now() / 1000) + 120, maxAmount: 5_000_000,
  merchant: { code: 'MRC000123', name: 'Kato General Store', legalName: 'Kato Musa Trading Ltd', photoUrl: null, area: 'Wandegeya', city: 'Kampala', kind: 'fixed', tier: 'standard', monthsActive: 14, isNew: false, verified: true },
  till: { label: 'T1', geohash: 's00twy0' },
  warnings: [],
};
const lookalike: Resolved = {
  ...kato, codeId: 'c2', kind: 'static', amount: null, reference: null,
  merchant: { ...kato.merchant, code: 'MRC000999', name: 'Kato Genaral Store', legalName: null, area: 'Nakawa', monthsActive: 0, isNew: true, verified: true },
  till: { label: 'T1', geohash: 's00w4c2' },
  warnings: ['This shop joined SMQR this month. Take extra care that it is the shop in front of you.'],
};
const payment = (status: Payment['status']): Payment => ({
  id: `p-${status}`, status, amount: 15000, currency: 'UGX', merchantName: 'Kato General Store', merchantCode: 'MRC000123',
  reference: 'T1-0042', createdAt: minutesAgo(1), completedAt: status === 'succeeded' ? minutesAgo(0) : null, failureReason: null,
  canReportWrongShopUntil: new Date(Date.now() + 29 * 60_000).toISOString(),
});

const responses: Record<string, unknown> = {
  'GET /v1/payments/p-succeeded': payment('succeeded'),
  'GET /v1/payments/p-pending': payment('pending'),
  'GET /v1/payments': [
    { id: 'p-succeeded', amount: 15000, status: 'succeeded', created_at: minutesAgo(3), merchant_name: 'Kato General Store' },
    { id: 'h2', amount: 4500, status: 'succeeded', created_at: minutesAgo(190), merchant_name: 'Mama Rose Chapati' },
    { id: 'h3', amount: 32000, status: 'succeeded', created_at: minutesAgo(60 * 26), merchant_name: 'Wandegeya Pharmacy' },
    { id: 'h4', amount: 12000, status: 'failed', created_at: minutesAgo(60 * 50), merchant_name: 'Boda Fuel Point' },
    { id: 'h5', amount: 85000, status: 'succeeded', created_at: minutesAgo(60 * 75), merchant_name: 'Kasubi Hardware' },
    { id: 'h6', amount: 7000, status: 'reversed', created_at: minutesAgo(60 * 120), merchant_name: 'Nakasero Fresh Juice' },
  ],
  'GET /v1/merchants/me': { id: 'm1', code: 'MRC000123', trading_name: 'Kato General Store', legal_name: 'Kato Musa Trading Ltd', status: 'active', tier: 'standard', kind: 'fixed', tills: [{ id: 't1', label: 'T1', city: 'Kampala', area: 'Wandegeya', geohash: 's00twy0', active: true }] },
  'GET /v1/merchants/me/balance': { owed: 1_284_500, held: 0, inHoldWindow: 0, available: 1_184_500 },
  'GET /v1/merchants/me/payments?limit=30': [
    { id: 'r1', amount: 15000, status: 'succeeded', created_at: minutesAgo(1), reference: 'T1-0042', till: 'T1', payer_phone: '+256772xxx301' },
    { id: 'r2', amount: 3500, status: 'succeeded', created_at: minutesAgo(14), reference: 'T1-0041', till: 'T1', payer_phone: '+256701xxx118' },
    { id: 'r3', amount: 22000, status: 'pending', created_at: minutesAgo(16), reference: 'T1-0040', till: 'T1', payer_phone: '+256752xxx940' },
    { id: 'r4', amount: 8000, status: 'succeeded', created_at: minutesAgo(42), reference: 'T1-0039', till: 'T1', payer_phone: '+256783xxx027' },
  ],
};

/** Answers the app's API calls from the sample data; everything else goes to the real fetch. */
function installFakeApi() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = String(input);
    const m = /^https?:\/\/[^/]+(\/v1\/.*)$/.exec(url);
    const key = m ? `${(init?.method ?? 'GET').toUpperCase()} ${m[1]}` : '';
    if (m) {
      const body = key in responses ? responses[key] : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(input, init);
  }) as typeof fetch;
}

// ---------- scenes: one per screenshot, in capture order ----------
type Scene = { id: string; me: Me | null; route: keyof RootStack; params?: object; title?: string };
const confirmParams = (resolved: Resolved, location: LocationResult) => ({ source: { payload: 'sample' }, resolved, location });
export const SCENES: Scene[] = [
  { id: 'sign-in', me: null, route: 'SignIn' },
  { id: 'home', me: customer, route: 'Home' },
  { id: 'confirm-verified', me: customer, route: 'Confirm', params: confirmParams(kato, { check: 'match', distanceM: 18 }) },
  { id: 'confirm-lookalike', me: customer, route: 'Confirm', params: confirmParams(lookalike, { check: 'mismatch', distanceM: 4300 }) },
  { id: 'receipt-paid', me: customer, route: 'PaymentStatus', params: { id: 'p-succeeded' } },
  { id: 'receipt-pending', me: customer, route: 'PaymentStatus', params: { id: 'p-pending' } },
  { id: 'history', me: customer, route: 'History' },
  { id: 'pay-with-code', me: customer, route: 'PayWithCode' },
  { id: 'merchant-home', me: merchantUser, route: 'MerchantHome' },
  { id: 'sell', me: merchantUser, route: 'Sell', params: { tillId: 't1', tillLabel: 'T1' } },
  { id: 'register-shop', me: customer, route: 'MerchantApply' },
];

const titles: Partial<Record<keyof RootStack, string>> = {
  PayWithCode: 'Pay with code', Confirm: 'Confirm shop', PaymentStatus: 'Receipt', History: 'My payments',
  MerchantApply: 'Register my shop', MerchantHome: 'My shop', Sell: 'New sale',
};
const components = {
  SignIn: SignInScreen, Home: HomeScreen, Confirm: ConfirmScreen, PaymentStatus: PaymentStatusScreen, History: HistoryScreen,
  PayWithCode: PayWithCodeScreen, MerchantHome: MerchantHomeScreen, Sell: SellScreen, MerchantApply: MerchantApplyScreen,
} as const;

function SceneView({ scene }: { scene: Scene }) {
  const t = useXAUITheme();
  const mode = useColorMode();
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, primary: t.colors.accent, background: t.colors.background, card: t.colors.background, text: t.colors.foreground, border: t.colors.separator } };
  const fullScreen = scene.route === 'SignIn' || scene.route === 'Home';
  // Home sits under every other screen, so the header shows a real back button.
  const routes = fullScreen ? [{ name: scene.route, params: scene.params }] : [{ name: 'Home' }, { name: scene.route, params: scene.params }];
  const session = { me: scene.me, loading: false, reload: async () => {}, signOut: async () => {} };
  return (
    <SessionContext.Provider value={session}>
      <NavigationContainer key={scene.id} theme={navTheme} initialState={{ index: routes.length - 1, routes } as never}>
        <Scaffold>
          <Scaffold.StatusBar />
          <Scaffold.Navigator>
            <Stack.Navigator screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
              {(Object.keys(components) as (keyof typeof components)[]).map((name) => (
                <Stack.Screen
                  key={name}
                  name={name}
                  component={components[name] as never}
                  options={{ title: titles[name], headerShown: !(name === 'SignIn' || name === 'Home'), ...(name === 'PaymentStatus' ? { headerBackVisible: false } : {}) }}
                />
              ))}
            </Stack.Navigator>
          </Scaffold.Navigator>
        </Scaffold>
      </NavigationContainer>
    </SessionContext.Provider>
  );
}

export default function Showcase() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    installFakeApi();
    let stop = false;
    const poll = async () => {
      try {
        const r = await fetch(CONTROL_URL);
        const j = (await r.json()) as { index: number };
        if (!stop && Number.isInteger(j.index)) setIndex(Math.max(0, Math.min(SCENES.length - 1, j.index)));
      } catch { /* capture script not running: stay on the current scene */ }
      if (!stop) setTimeout(poll, 400);
    };
    poll();
    return () => { stop = true; };
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <XAUIProvider theme={appTheme} colorMode="system">
          <SceneView scene={SCENES[index]} />
        </XAUIProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
