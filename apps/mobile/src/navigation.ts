import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Resolved, StickerDesign } from './api/types';
import type { LocationResult } from './lib/location';

export type RootStack = {
  SignIn: undefined;
  Home: undefined;
  Scan: undefined;
  PayWithCode: undefined;
  Confirm: { source: { payload: string } | { merchantCode: string; otp: string }; resolved: Resolved; location: LocationResult };
  PaymentStatus: { id: string };
  History: undefined;
  MerchantApply: undefined;
  MerchantHome: undefined;
  Sell: { tillId: string; tillLabel: string };
  Codes: undefined;
  StickerDesign: { tillId: string; tillLabel: string; codeId?: string; design?: StickerDesign; name?: string; replacing?: boolean };
  PaymentsReceived: undefined;
};
export type Props<K extends keyof RootStack> = NativeStackScreenProps<RootStack, K>;
