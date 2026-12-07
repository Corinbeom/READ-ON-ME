import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getNotificationToastStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    host: { position: 'absolute', left: SCREEN_LAYOUT.gutter, right: SCREEN_LAYOUT.gutter, zIndex: 1000 },
    toast: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 56, paddingVertical: Spacing.sm,
      paddingLeft: Spacing.md, paddingRight: Spacing.xs, borderRadius: 16, borderWidth: 1, borderColor: c.line,
      backgroundColor: c.card, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
      elevation: 6 },
    icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' },
    body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    text: { flex: 1, gap: 2 },
    title: { ...Typography.label, color: c.text },
    message: { ...Typography.caption, color: c.inkSoft },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  });
}
