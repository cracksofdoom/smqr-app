/**
 * A merchant QR sticker as it will print. Every measure is a fraction of the width, so the same design
 * reads the same on a phone preview and on paper. The web portal draws the identical layout as SVG.
 */
import React from 'react';
import QRCode from 'react-native-qrcode-svg';
import { Text, View } from 'react-native';
import type { StickerDesign } from '../api/types';
import { colorHex, SAFETY_LINE } from '../lib/sticker';

// Same density as a real signed payload (~180 characters), so the preview looks like the real thing.
const PREVIEW_PAYLOAD = '00020101021126410012ug.smqr.pay0109MRC0001230202T1520458125303800580' + '2UG5917PREVIEW STICKER6007KAMPALA8041000ksmqr-1010917971635000306A1B2C3D48100' + 'Z85PREVIEWONLYNOTPAYABLE6304ABCD';

interface Props {
  design: StickerDesign;
  shop: string;
  merchantCode: string;
  till: string;
  payload?: string | null;
  width: number;
}

export function Sticker({ design, shop, merchantCode, till, payload, width: w }: Props) {
  const c = colorHex(design.color);
  const value = payload ?? PREVIEW_PAYLOAD;
  const tillLine = design.showTill ? `${merchantCode} · Till ${till}` : merchantCode;
  const label = `${design.headline}. ${shop}. ${tillLine}.`;
  const qr = (size: number) => <QRCode value={value} size={size} ecl="M" color="#111111" backgroundColor="#FFFFFF" />;

  if (design.template === 'poster') {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: w, backgroundColor: c, borderRadius: w * 0.06, padding: w * 0.07, alignItems: 'center', gap: w * 0.045 }}>
        <Text style={{ color: '#FFFFFF', fontSize: w * 0.095, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' }} numberOfLines={2}>{design.headline}</Text>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: w * 0.05, padding: w * 0.05 }}>{qr(w * 0.6)}</View>
        <View style={{ alignItems: 'center', gap: w * 0.008 }}>
          <Text style={{ color: '#FFFFFF', fontSize: w * 0.068, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>{shop}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.82)', fontSize: w * 0.04, fontWeight: '600', letterSpacing: 0.3 }}>{tillLine}</Text>
        </View>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: w * 0.034, lineHeight: w * 0.048, textAlign: 'center' }}>{SAFETY_LINE}</Text>
      </View>
    );
  }

  if (design.template === 'minimal') {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: w, backgroundColor: '#FFFFFF', borderRadius: w * 0.05, borderWidth: Math.max(2, w * 0.008), borderColor: c, padding: w * 0.07, alignItems: 'center', gap: w * 0.04 }}>
        <Text style={{ color: c, fontSize: w * 0.06, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>{design.headline}</Text>
        {qr(w * 0.66)}
        <View style={{ alignItems: 'center', gap: w * 0.008 }}>
          <Text style={{ color: '#1D1D1F', fontSize: w * 0.068, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>{shop}</Text>
          <Text style={{ color: '#6E6E73', fontSize: w * 0.04, fontWeight: '600', letterSpacing: 0.3 }}>{tillLine}</Text>
        </View>
        <Text style={{ color: '#6E6E73', fontSize: w * 0.034, lineHeight: w * 0.048, textAlign: 'center' }}>{SAFETY_LINE}</Text>
      </View>
    );
  }

  // card
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: w, backgroundColor: '#FFFFFF', borderRadius: w * 0.06, overflow: 'hidden', borderWidth: 1, borderColor: '#E3E3E8' }}>
      <View style={{ backgroundColor: c, paddingHorizontal: w * 0.07, paddingVertical: w * 0.05 }}>
        <Text style={{ color: '#FFFFFF', fontSize: w * 0.08, fontWeight: '800', letterSpacing: -0.3, textAlign: 'center' }} numberOfLines={1}>{design.headline}</Text>
      </View>
      <View style={{ alignItems: 'center', paddingHorizontal: w * 0.07, paddingTop: w * 0.06, paddingBottom: w * 0.05, gap: w * 0.04 }}>
        {qr(w * 0.64)}
        <View style={{ alignItems: 'center', gap: w * 0.008 }}>
          <Text style={{ color: '#1D1D1F', fontSize: w * 0.068, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>{shop}</Text>
          <Text style={{ color: '#6E6E73', fontSize: w * 0.04, fontWeight: '600', letterSpacing: 0.3 }}>{tillLine}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: c + '14', paddingHorizontal: w * 0.07, paddingVertical: w * 0.04 }}>
        <Text style={{ color: '#3A3A3C', fontSize: w * 0.034, lineHeight: w * 0.048, textAlign: 'center' }}>{SAFETY_LINE}</Text>
      </View>
    </View>
  );
}
