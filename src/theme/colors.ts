export interface ThemePalette {
  mode: 'dark' | 'light';
  bg: string;
  bgElevated: string;
  card: string;
  cardAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  purple: string;
  purpleSoft: string;
  tabBar: string;
  tabBarBorder: string;
  inputBg: string;
  overlay: string;
}

export const darkPalette: ThemePalette = {
  mode: 'dark',
  bg: '#090D16',
  bgElevated: '#0F1524',
  card: '#131B2E',
  cardAlt: '#1A243C',
  border: '#1E2A45',
  borderStrong: '#2D3C60',
  text: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  primary: '#6366F1',
  primarySoft: 'rgba(99, 102, 241, 0.16)',
  primaryText: '#FFFFFF',
  success: '#10B981',
  successSoft: 'rgba(16, 185, 129, 0.16)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  danger: '#F43F5E',
  dangerSoft: 'rgba(244, 63, 94, 0.16)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.16)',
  purple: '#A855F7',
  purpleSoft: 'rgba(168, 85, 247, 0.16)',
  tabBar: '#0D1321',
  tabBarBorder: '#1B2540',
  inputBg: '#0E1422',
  overlay: 'rgba(0, 0, 0, 0.65)',
};

export const lightPalette: ThemePalette = {
  mode: 'light',
  bg: '#F3F6FB',
  bgElevated: '#FFFFFF',
  card: '#FFFFFF',
  cardAlt: '#F8FAFC',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  primary: '#4F46E5',
  primarySoft: 'rgba(79, 70, 229, 0.10)',
  primaryText: '#FFFFFF',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#E11D48',
  dangerSoft: 'rgba(225, 29, 72, 0.12)',
  info: '#0284C7',
  infoSoft: 'rgba(2, 132, 199, 0.12)',
  purple: '#9333EA',
  purpleSoft: 'rgba(147, 51, 234, 0.12)',
  tabBar: '#FFFFFF',
  tabBarBorder: '#E2E8F0',
  inputBg: '#F8FAFC',
  overlay: 'rgba(15, 23, 42, 0.45)',
};
