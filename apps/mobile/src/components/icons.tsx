/**
 * App icon set. XAUI ships no icons: it sizes and colours whatever `as` component it is given,
 * passing `size` and `color`. These are 24-unit stroke glyphs drawn with react-native-svg.
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { IconComponentProps } from '@xaui/native/system';

function glyph(children: React.ReactNode) {
  return function Glyph({ size = 24, color = 'currentColor' }: IconComponentProps) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </Svg>
    );
  };
}

export const ScanIcon = glyph(<><Path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><Path d="M7 12h10" /></>);
export const HashIcon = glyph(<Path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />);
export const ReceiptIcon = glyph(<><Path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2z" /><Path d="M9 7h6M9 11h6M9 15h4" /></>);
export const StoreIcon = glyph(<><Path d="M4 4h16l1 5H3l1-5z" /><Path d="M5 9v11h14V9" /><Path d="M10 20v-6h4v6" /></>);
export const CheckIcon = glyph(<Path d="M20 6 9 17l-5-5" />);
export const CheckCircleIcon = glyph(<><Circle cx={12} cy={12} r={9} /><Path d="m8 12 3 3 5-6" /></>);
export const AlertIcon = glyph(<><Path d="M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z" /><Path d="M12 9v4M12 17h.01" /></>);
export const InfoIcon = glyph(<><Circle cx={12} cy={12} r={9} /><Path d="M12 11v5M12 8h.01" /></>);
export const XCircleIcon = glyph(<><Circle cx={12} cy={12} r={9} /><Path d="m15 9-6 6M9 9l6 6" /></>);
export const ShieldIcon = glyph(<><Path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3z" /><Path d="m9 12 2 2 4-4" /></>);
export const MapPinIcon = glyph(<><Path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><Circle cx={12} cy={9.5} r={2.5} /></>);
export const LogOutIcon = glyph(<Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />);
export const ChevronRightIcon = glyph(<Path d="m9 6 6 6-6 6" />);
export const ClockIcon = glyph(<><Circle cx={12} cy={12} r={9} /><Path d="M12 7v5l3 2" /></>);
export const PhoneIcon = glyph(<><Rect x={6} y={2} width={12} height={20} rx={2} /><Path d="M11 18h2" /></>);
export const WalletIcon = glyph(<><Path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2" /><Path d="M3 6v12a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-3" /></>);
export const QrIcon = glyph(<><Rect x={3} y={3} width={7} height={7} rx={1} /><Rect x={14} y={3} width={7} height={7} rx={1} /><Rect x={3} y={14} width={7} height={7} rx={1} /><Path d="M14 14h3v3M21 14v.01M14 21h.01M17 21h4v-4" /></>);
export const FlagIcon = glyph(<Path d="M5 21V4M5 4h11l-2 4 2 4H5" />);
export const ArrowDownIcon = glyph(<Path d="M12 5v14M6 13l6 6 6-6" />);
export const CameraIcon = glyph(<><Path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><Circle cx={12} cy={13.5} r={3.5} /></>);
export const MessageIcon = glyph(<Path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" />);
