/** Rally design tokens: "library at dusk". Mirrors design-prototype/. */
export const colors = {
  charcoal: '#1C1D1B',
  paper: '#F4F1EA',
  paper2: '#EBE6DB',
  paper3: '#E8E3D8',
  card: '#FFFFFF',
  hairline: '#E8E3D8',
  forest: '#3F5A47',
  forestDeep: '#2C4233',
  forestText: '#C7D6CB',
  sage: '#B9D0BE',
  brass: '#B8864B',
  cream: '#E9D9B8',
  ink: '#1C1D1B',
  ink2: '#4A4B47',
  muted: '#6E6C64',
  faint: '#7C7A72',
  // dark (live room)
  night: '#1C1D1B',
  nightCard: '#232421',
  nightRaised: '#26272A',
  nightLine: '#33342F',
  nightMuted: '#9A988F',
  nightText: '#F4F1EA',
  nightSoft: '#C9C6BC',
  // status
  studying: '#8FBF9A',
  onBreak: '#E0B067',
  away: '#6E6C64',
  finished: '#9CB7D9',
  danger: '#B4483C',
} as const;

export const avatarTints = ['#C9B79C', '#8FA597', '#B5A3C2', '#D8A48A', '#A9B8C9', '#E9D9B8', '#B9C4A0'] as const;

export const fonts = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemibold: 'Inter_600SemiBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;
export const radius = { sm: 12, md: 16, lg: 20, xl: 24, xxl: 28, pill: 999 } as const;

export const shadow = {
  card: {
    shadowColor: '#1C1D1B',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
} as const;

export type RoomTheme = 'library' | 'forest' | 'brass' | 'night' | 'paper';
export const roomThemes: Record<RoomTheme, { bg: string; fg: string; sub: string }> = {
  library: { bg: colors.charcoal, fg: colors.nightText, sub: colors.nightSoft },
  forest: { bg: colors.forest, fg: colors.paper, sub: colors.forestText },
  brass: { bg: '#8A6434', fg: colors.paper, sub: '#EAD9BF' },
  night: { bg: '#20263A', fg: colors.paper, sub: '#C3C9DA' },
  paper: { bg: colors.card, fg: colors.ink, sub: colors.muted },
};

export type PresenceStatus = 'studying' | 'break' | 'away' | 'finished';
export const statusStyle: Record<PresenceStatus, { dot: string; text: string; label: string }> = {
  studying: { dot: colors.studying, text: colors.sage, label: 'Studying' },
  break: { dot: colors.onBreak, text: colors.onBreak, label: 'On a break' },
  away: { dot: colors.away, text: colors.nightMuted, label: 'Away' },
  finished: { dot: colors.finished, text: colors.finished, label: 'Finished' },
};
