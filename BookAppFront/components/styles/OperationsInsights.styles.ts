import { StyleSheet } from 'react-native';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';

export const insightStyles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: UI.cardRadius, padding: Spacing.md, gap: Spacing.xs },
  title: { ...Typography.section },
  note: { ...Typography.caption },
  label: { ...Typography.label },
  caption: { ...Typography.caption },
  body: { ...Typography.body },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.md, rowGap: Spacing.sm, paddingTop: Spacing.xs },
  metric: { flexBasis: '44%', flexGrow: 1, minWidth: 106, gap: Spacing.xxs },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xxs },
  tableHead: { borderBottomWidth: 1, paddingBottom: Spacing.xxs },
  colLabel: { width: 84 },
  colNumber: { width: 56, textAlign: 'right' },
  colWide: { flex: 1, minWidth: 0 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  alertRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.xs, paddingVertical: Spacing.xxs },
  alertText: { flex: 1, gap: 2 },
  badge: { ...Typography.caption, borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.xs, overflow: 'hidden' },
  listItem: { borderTopWidth: 1, paddingTop: Spacing.xs, gap: 2 },
  inlineAction: { alignSelf: 'flex-start' },
});
