import { Platform, StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getMainTabBarStyles(scheme: 'light' | 'dark', insets: { bottom: number; left: number; right: number }, wide = false) {
  const c = Colors[scheme];
  // 데스크탑에서는 아래 떠 있는 탭바 대신 위쪽 가로 메뉴로 둔다.
  if (wide) return StyleSheet.create({
    space: { backgroundColor: c.background, paddingTop: Spacing.sm, paddingHorizontal: SCREEN_LAYOUT.gutter,
      borderBottomWidth: 1, borderBottomColor: c.line },
    bar: { flexDirection: 'row', alignSelf: 'flex-end', gap: Spacing.xxs },
    target: { minHeight: UI.compactControlHeight, paddingBottom: Spacing.xs },
    content: { pointerEvents: 'none', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
      paddingHorizontal: Spacing.md, minHeight: UI.compactControlHeight, borderRadius: 999, borderWidth: 2 },
  });
  return StyleSheet.create({
    space: {
      backgroundColor: c.background,
      paddingTop: Spacing.xs,
      paddingBottom: insets.bottom + Spacing.sm,
      paddingLeft: Math.max(Spacing.md, insets.left),
      paddingRight: Math.max(Spacing.md, insets.right),
    },
    bar: {
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      flexDirection: 'row',
      padding: Spacing.xxs,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 20,
      backgroundColor: c.card,
      ...Platform.select({
        web: { boxShadow: `0 4px 16px rgba(0, 0, 0, ${scheme === 'dark' ? 0.24 : 0.08})` },
        default: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: scheme === 'dark' ? 0.24 : 0.08, shadowRadius: 12, elevation: 4 },
      }),
    },
    target: { flex: 1, minHeight: UI.tabHeight, paddingHorizontal: Spacing.xxs, paddingVertical: Spacing.xxs },
    content: { pointerEvents: 'none', flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: Spacing.xxs, borderRadius: 14, borderWidth: 2 },
  });
}
