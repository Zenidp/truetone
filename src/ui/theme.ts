/**
 * A dark, neutral surface on purpose: this app asks people to judge colour, so
 * the chrome around the photo must not tint what they are looking at.
 */
export const theme = {
  color: {
    bg: '#0E0F12',
    surface: '#17191D',
    surfaceLift: '#1F2228',
    border: '#2A2E36',
    text: '#F2F3F5',
    textDim: '#9AA0AB',
    textFaint: '#6B7280',
    good: '#5FD3A0',
    bad: '#F2765E',
    neutral: '#7C8794',
    accent: '#E8E3DA',
  },
  radius: { sm: 8, md: 14, lg: 22, pill: 999 },
  space: (n: number) => n * 4,
  font: {
    display: { fontSize: 30, fontWeight: '700' as const, letterSpacing: -0.6 },
    title: { fontSize: 21, fontWeight: '700' as const, letterSpacing: -0.3 },
    body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
    label: { fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.8 },
    mono: { fontSize: 13, fontWeight: '600' as const },
  },
};

/** Green for improvement, red for regression, grey when it barely moved. */
export function deltaColor(delta: number): string {
  if (delta > 3) return theme.color.good;
  if (delta < -3) return theme.color.bad;
  return theme.color.neutral;
}

export function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : `${r}`;
}
