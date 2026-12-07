import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getLibraryImportStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    screen: { backgroundColor: c.background },
    content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, gap: Spacing.lg },
    intro: { ...Typography.body, color: c.inkSoft },
    input: { minHeight: 240 },
    counter: { ...Typography.caption, color: c.inkSoft, textAlign: 'right' },
    counterOver: { color: c.danger },
    error: { ...Typography.label, color: c.danger },
    notice: { gap: Spacing.sm },
    summary: { ...Typography.body, color: c.text },
    section: { gap: Spacing.xs },
    sectionTitle: { ...Typography.section, color: c.text },
    sectionHint: { ...Typography.caption, color: c.inkSoft },
    row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: UI.controlHeight,
      paddingVertical: Spacing.xs, borderBottomWidth: 1, borderColor: c.line },
    rowMuted: { opacity: 0.55 },
    check: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: c.text, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: c.text },
    checkMark: { ...Typography.caption, color: c.background },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.text, alignItems: 'center', justifyContent: 'center' },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.text },
    cover: { width: 40, height: 58, backgroundColor: c.surface2 },
    rowText: { flex: 1, gap: Spacing.xxs },
    bookTitle: { ...Typography.bookTitle, color: c.text },
    meta: { ...Typography.caption, color: c.inkSoft },
    ambiguous: { gap: Spacing.xxs, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderColor: c.line },
    line: { ...Typography.label, color: c.text },
    footer: { gap: Spacing.sm, paddingTop: Spacing.sm },
  });
}
