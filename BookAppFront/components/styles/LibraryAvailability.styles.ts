import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getLibraryAvailabilityStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    section: { marginHorizontal: SCREEN_LAYOUT.gutter, paddingVertical: Spacing.sm, gap: Spacing.xs,
      borderBottomWidth: 1, borderColor: c.line },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
    heading: { ...Typography.label, color: c.text },
    badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
      minHeight: 40, paddingHorizontal: Spacing.md, borderRadius: 20, borderWidth: 1 },
    badgeAvailable: { backgroundColor: c.successSoft, borderColor: c.success },
    badgeOnLoan: { backgroundColor: c.cautionSoft, borderColor: c.caution },
    badgeMuted: { backgroundColor: c.surface2, borderColor: c.line },
    badgeText: { ...Typography.label, fontSize: 15 },
    inkAvailable: { color: c.success },
    inkOnLoan: { color: c.caution },
    inkMuted: { color: c.inkSoft },
    dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
    dotHollow: { backgroundColor: 'transparent' },
    meta: { ...Typography.compactLabel, color: c.text },
    hint: { ...Typography.caption, color: c.inkSoft },
    watchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44, paddingTop: Spacing.xs },
    watchText: { flex: 1, gap: 2 },
    watchLabel: { ...Typography.label, color: c.text },
    attribution: { ...Typography.caption, color: c.inkFaint },
    visit: { marginTop: Spacing.xs, padding: Spacing.sm, gap: Spacing.xxs, borderRadius: UI.controlRadius, backgroundColor: c.surface2 },
    visitTitle: { ...Typography.compactLabel, color: c.text },
    visitActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs, marginTop: Spacing.xxs },
    hours: { ...Typography.caption, color: c.inkSoft, marginTop: Spacing.xxs },
  });
}

export function getLibrarySettingsStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.background },
    content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.md },
    header: { gap: Spacing.md },
    currentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
    intro: { ...Typography.body, color: c.inkSoft },
    current: { ...Typography.label, color: c.text },
    sectionTitle: { ...Typography.label, color: c.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
    chip: { minHeight: 36, paddingHorizontal: Spacing.sm, borderRadius: 18, borderWidth: 1, borderColor: c.line,
      alignItems: 'center', justifyContent: 'center' },
    chipOn: { backgroundColor: c.text, borderColor: c.text },
    chipText: { ...Typography.compactLabel, color: c.text },
    chipTextOn: { color: c.background },
    row: { minHeight: UI.controlHeight, paddingVertical: Spacing.xs, borderBottomWidth: 1, borderColor: c.line, gap: Spacing.xxs },
    rowName: { ...Typography.bookTitle, color: c.text },
    rowAddress: { ...Typography.caption, color: c.inkSoft },
    error: { ...Typography.label, color: c.danger },
    attribution: { ...Typography.caption, color: c.inkFaint },
  });
}
