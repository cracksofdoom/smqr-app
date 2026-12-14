/**
 * SMQR Pay theme. Built once at module level (createTheme memoizes on identity).
 * Only the source colours are set; XAUI derives soft, pressed and contrast shades in OKLab.
 * Green is the brand: money that arrived, and the colour Ugandan mobile money users already trust.
 */
import { createTheme } from '@xaui/native/theme';

export const appTheme = createTheme({
  colors: {
    light: { accent: '#0B7A4B', accentForeground: '#FFFFFF', success: '#0B7A4B', link: '#0B7A4B' },
    dark: { accent: '#3CCB84', accentForeground: '#04140C', success: '#3CCB84', link: '#3CCB84' },
  },
});
