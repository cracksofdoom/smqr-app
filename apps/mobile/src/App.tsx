import React, { useEffect, useState } from 'react';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button } from '@xaui/native/button';
import { EmptyState } from '@xaui/native/empty-state';
import { Scaffold } from '@xaui/native/scaffold';
import { Icon } from '@xaui/native/system';
import { useColorMode, useXAUITheme, XAUIProvider } from '@xaui/native/theme';
import { Column } from '@xaui/native/view';
import { ShieldIcon } from './components/icons';
import { Loading } from './components/ui';
import type { RootStack } from './navigation';
import { registerPush } from './push';
import { setupPinning } from './security/pinning';
import { loadKeys } from './security/verifier';
import { SessionProvider, useSession } from './session';
import { CodesScreen } from './screens/CodesScreen';
import { ConfirmScreen } from './screens/ConfirmScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MerchantApplyScreen } from './screens/MerchantApplyScreen';
import { MerchantHomeScreen } from './screens/MerchantHomeScreen';
import { PayWithCodeScreen } from './screens/PayWithCodeScreen';
import { PaymentStatusScreen } from './screens/PaymentStatusScreen';
import { PaymentsReceivedScreen } from './screens/PaymentsReceivedScreen';
import { ScanScreen } from './screens/ScanScreen';
import { SellScreen } from './screens/SellScreen';
import { SignInScreen } from './screens/SignInScreen';
import { StickerDesignScreen } from './screens/StickerDesignScreen';
import { appTheme } from './theme';
import { KeyboardAvoidingView } from 'react-native';

const Stack = createNativeStackNavigator<RootStack>();

function Routes() {
  const { me, loading } = useSession();
  useEffect(() => { if (me) registerPush().catch(() => {}); }, [me]);
  if (loading) return <Loading />;
  return (
    <Scaffold>
      <Scaffold.StatusBar />
      <Scaffold.Navigator>
        <Stack.Navigator screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
          {!me ? (
            <Stack.Screen name="SignIn" component={SignInScreen} options={{ headerShown: false }} />
          ) : (
            <>
              <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
              <Stack.Screen name="Scan" component={ScanScreen} options={{ title: 'Scan to pay', headerTransparent: true, headerTintColor: '#FFFFFF' }} />
              <Stack.Screen name="PayWithCode" component={PayWithCodeScreen} options={{ title: 'Pay with code' }} />
              <Stack.Screen name="Confirm" component={ConfirmScreen} options={{ title: 'Confirm shop' }} />
              <Stack.Screen name="PaymentStatus" component={PaymentStatusScreen} options={{ title: 'Receipt', headerBackVisible: false, gestureEnabled: false }} />
              <Stack.Screen name="History" component={HistoryScreen} options={{ title: 'My payments' }} />
              <Stack.Screen name="MerchantApply" component={MerchantApplyScreen} options={{ title: 'Register my shop' }} />
              <Stack.Screen name="MerchantHome" component={MerchantHomeScreen} options={{ title: 'My shop' }} />
              <Stack.Screen name="Sell" component={SellScreen} options={{ title: 'New sale' }} />
              <Stack.Screen name="Codes" component={CodesScreen} options={{ title: 'QR stickers' }} />
              <Stack.Screen name="StickerDesign" component={StickerDesignScreen} options={{ title: 'New sticker' }} />
              <Stack.Screen name="PaymentsReceived" component={PaymentsReceivedScreen} options={{ title: 'Payments received' }} />
            </>
          )}
        </Stack.Navigator>
      </Scaffold.Navigator>
    </Scaffold>
  );
}

/** React Navigation paints its own card behind screens; hand it the XAUI colours so the two never disagree. */
function ThemedNavigation({ children }: { children: React.ReactNode }) {
  const t = useXAUITheme();
  const mode = useColorMode();
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: t.colors.accent, background: t.colors.background, card: t.colors.background, text: t.colors.foreground, border: t.colors.separator },
  };
  return <NavigationContainer theme={theme}>{children}</NavigationContainer>;
}

function StartupFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useXAUITheme();
  return (
    <Column flex={1} justifyContent="center" padding={24} backgroundColor={t.colors.background}>
      <EmptyState color={t.colors.danger}>
        <EmptyState.Header>
          <EmptyState.Media variant="icon"><Icon as={ShieldIcon} /></EmptyState.Media>
          <EmptyState.Title>Cannot start securely</EmptyState.Title>
          <EmptyState.Description>{message}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button onPress={onRetry}>Try again</Button>
        </EmptyState.Content>
      </EmptyState>
    </Column>
  );
}

function Root() {
  const [fatal, setFatal] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFatal(null);
    setupPinning().then(() => loadKeys()).catch((e) => setFatal(String(e?.message ?? e)));
  }, [attempt]);
  if (fatal) return <StartupFailure message={fatal} onRetry={() => setAttempt((n) => n + 1)} />;
  return (
    <SessionProvider>
      <ThemedNavigation><Routes /></ThemedNavigation>
    </SessionProvider>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
      <SafeAreaProvider>
        <XAUIProvider theme={appTheme} colorMode="system">
          <Root />
        </XAUIProvider>
      </SafeAreaProvider>
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}

export function AppForTests() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
      <SafeAreaProvider>
        <XAUIProvider theme={appTheme} colorMode="system">
          <SessionProvider>
            <ThemedNavigation><Routes /></ThemedNavigation>
          </SessionProvider>
        </XAUIProvider>
      </SafeAreaProvider>
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}

export function AppForTestsWithoutSession() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
      <SafeAreaProvider>
        <XAUIProvider theme={appTheme} colorMode="system">
          <ThemedNavigation><Routes /></ThemedNavigation>
        </XAUIProvider>
      </SafeAreaProvider>
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}
