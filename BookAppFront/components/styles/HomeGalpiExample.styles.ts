import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getHomeGalpiExampleStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    section: { marginHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: c.line },
    eyebrow: { ...Typography.caption, color: c.inkSoft, marginBottom: Spacing.xs },
    title: { ...Typography.section, color: c.text },
    stepLabel: { ...Typography.compactLabel, color: c.inkSoft, marginTop: Spacing.md, marginBottom: Spacing.xs },
    list: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
    listItem: { ...Typography.caption, color: c.text, borderWidth: 1, borderColor: c.line, borderRadius: UI.controlRadius,
      paddingHorizontal: Spacing.xs, paddingVertical: Spacing.xxs },
    listItemAvailable: { color: c.text },
    listItemOnLoan: { color: c.inkSoft, borderStyle: 'dashed' },
    listItemPicked: { borderColor: c.text },
    situation: { ...Typography.body, color: c.text, backgroundColor: c.surface2, borderRadius: UI.cardRadius,
      paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, alignSelf: 'flex-start' },
    picks: { gap: Spacing.sm },
    pick: { flexDirection: 'row', gap: Spacing.sm, borderWidth: 1, borderColor: c.line, borderRadius: UI.cardRadius, padding: Spacing.sm },
    cover: { width: 56, height: 80, backgroundColor: c.surface2 },
    pickText: { flex: 1, minWidth: 0, gap: Spacing.xxs },
    pickIndex: { ...Typography.caption, color: c.inkSoft },
    pickTitle: { ...Typography.bookTitle, color: c.text },
    pickAuthor: { ...Typography.caption, color: c.inkSoft },
    reason: { ...Typography.body, color: c.text, marginTop: Spacing.xxs },
    evidence: { ...Typography.caption, color: c.inkSoft, borderLeftWidth: 2, borderLeftColor: c.line, paddingLeft: Spacing.xs },
    note: { ...Typography.caption, color: c.inkSoft, marginTop: Spacing.sm },
    actions: { gap: Spacing.xs, marginTop: Spacing.md },
    actionsWide: { alignItems: 'flex-start' },
    wideAction: { minWidth: 280 },
  });
}
