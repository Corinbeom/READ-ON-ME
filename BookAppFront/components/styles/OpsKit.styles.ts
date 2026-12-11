import { StyleSheet } from 'react-native';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';

/** 운영 화면 공통 부품: 큰 숫자 카드, 막대, 출처 표시. 한눈에 탭과 같은 위계를 다른 탭에도 쓴다. */
export const opsStyles = StyleSheet.create({
  stack: { gap: Spacing.sm },
  card: { borderWidth: 1, borderRadius: UI.cardRadius, padding: Spacing.md, gap: Spacing.xxs },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: Spacing.xs, rowGap: 2, marginBottom: 2 },
  cardTitle: { ...Typography.label, fontSize: 15 },
  meta: { ...Typography.caption },
  note: { ...Typography.caption },
  body: { ...Typography.body },
  label: { ...Typography.label },
  caption: { ...Typography.caption },

  gridWide: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'stretch' },
  gridNarrow: { gap: Spacing.sm },
  cell: { flex: 1, minWidth: 0 },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: { flexGrow: 1, flexBasis: '45%', minWidth: 140, borderWidth: 1, borderRadius: UI.cardRadius, padding: Spacing.md, gap: 2 },
  statWide: { flexBasis: 0 },
  statLabel: { ...Typography.caption },
  numberRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  number: { fontFamily: 'Pretendard-SemiBold', fontSize: 32, lineHeight: 40, fontVariant: ['tabular-nums'] },
  numberSmall: { fontSize: 24, lineHeight: 30 },
  unit: { ...Typography.compactLabel },
  statSub: { ...Typography.caption },

  source: { borderTopWidth: 1, borderStyle: 'dashed', marginTop: Spacing.xs, paddingTop: Spacing.xs },
  sourceTitle: { ...Typography.caption, fontSize: 11 },
  sourceText: { ...Typography.caption, fontSize: 11 },
  more: { alignSelf: 'flex-start', marginTop: Spacing.xxs, paddingVertical: 2 },
  moreText: { ...Typography.caption, textDecorationLine: 'underline' },

  hbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 26 },
  hbarLabel: { ...Typography.caption, width: 96 },
  hbarTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  hbarFill: { height: 8 },
  hbarValue: { ...Typography.caption, minWidth: 44, textAlign: 'right' },

  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: Spacing.sm },
  barCol: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0, height: '100%', justifyContent: 'flex-end' },
  barStack: { width: '100%', maxWidth: 30, flex: 1, flexDirection: 'column-reverse', justifyContent: 'flex-start', gap: 2 },
  barPart: { width: '100%', borderRadius: 3 },
  barTop: { ...Typography.caption, fontSize: 10 },
  barDate: { ...Typography.caption, fontSize: 10 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xxs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 10, height: 10, borderRadius: 2 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xxs },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xxs },
  chipText: { ...Typography.caption },

  badge: { ...Typography.caption, fontSize: 11, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  rowStart: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs },
  divider: { borderTopWidth: 1, paddingTop: Spacing.xs, marginTop: Spacing.xxs },
});
