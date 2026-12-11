import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getGuestTrialStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  return StyleSheet.create({
    screen: { backgroundColor: c.background },
    content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, gap: Spacing.lg },
    step: { ...Typography.caption, color: c.inkSoft },
    title: { ...Typography.title, color: c.text },
    intro: { ...Typography.body, color: c.inkSoft },
    libraryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
    library: { ...Typography.label, color: c.text, flex: 1 },
    input: { minHeight: 200 },
    counter: { ...Typography.caption, color: c.inkSoft, textAlign: 'right' },
    counterOver: { color: c.danger },
    error: { ...Typography.label, color: c.danger },
    headline: { ...Typography.section, color: c.text },
    asOf: { ...Typography.caption, color: c.inkSoft },
    group: { gap: Spacing.xxs },
    groupTitle: { ...Typography.label, color: c.text, paddingTop: Spacing.xs },
    groupTitleAvailable: { color: c.success },
    row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: UI.controlHeight,
      paddingVertical: Spacing.xs, borderBottomWidth: 1, borderColor: c.line },
    cover: { width: 40, height: 58, backgroundColor: c.surface2 },
    rowText: { flex: 1, gap: Spacing.xxs },
    bookTitle: { ...Typography.bookTitle, color: c.text },
    meta: { ...Typography.caption, color: c.inkSoft },
    missing: { ...Typography.caption, color: c.inkSoft },
    galpi: { gap: Spacing.sm, paddingTop: Spacing.md, borderTopWidth: 1, borderColor: c.line },
    galpiWide: { padding: Spacing.lg, borderWidth: 1, borderTopWidth: 1 },
    fill: { flex: 1 },
    // 위쪽 머리글(홈으로·제목)과 왼쪽 끝을 맞춘다.
    narrowFrame: { flex: 1, width: '100%', maxWidth: SCREEN_LAYOUT.maxWidth, alignSelf: 'flex-start' },
    narrowContent: { width: '100%', maxWidth: SCREEN_LAYOUT.maxWidth, alignSelf: 'flex-start' },
    // 데스크탑 2단계 버튼은 입력칸 폭(590px)까지 늘이지 않는다.
    wideAction: { alignSelf: 'flex-start', minWidth: 280 },
    columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.xl },
    column: { flex: 1, minWidth: 0, gap: Spacing.lg },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
    chip: { minHeight: UI.controlHeight, paddingHorizontal: Spacing.sm, justifyContent: 'center', borderRadius: 999,
      borderWidth: 1, borderColor: c.line },
    chipOn: { backgroundColor: c.text, borderColor: c.text },
    chipText: { ...Typography.compactLabel, color: c.text },
    chipTextOn: { color: c.background },
    note: { ...Typography.caption, color: c.inkSoft },
    picks: { gap: Spacing.md },
    noPick: { gap: Spacing.xs, padding: Spacing.md, borderWidth: 1, borderColor: c.line },
    noPickTitle: { ...Typography.label, color: c.text },
    signup: { gap: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderColor: c.text },
    signupTitle: { ...Typography.section, color: c.text },
    signupBody: { ...Typography.body, color: c.inkSoft },
  });
}
