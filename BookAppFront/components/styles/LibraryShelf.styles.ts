import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export function getLibraryShelfStyles(theme: 'light' | 'dark') {
  const c = Colors[theme];
  const book = { width: 112, minHeight: UI.controlHeight };
  const cover = { width: 104, height: 148, backgroundColor: c.surface2 };
  return StyleSheet.create({
    shelf: { paddingTop: Spacing.lg, paddingBottom: Spacing.xs },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, paddingHorizontal: SCREEN_LAYOUT.gutter, marginBottom: Spacing.sm },
    heading: { flexDirection: 'row', alignItems: 'baseline', flex: 1, gap: Spacing.xs, minWidth: 0 },
    // 375px 폭에서 '읽고 싶은 책' 제목이 두 줄로 깨지지 않게 오른쪽 버튼 여백을 줄인다.
    headerActions: { flexDirection: 'row', flexShrink: 0 },
    headerAction: { paddingHorizontal: Spacing.xs },
    title: { ...Typography.section, color: c.text, flexShrink: 0 },
    count: { ...Typography.caption, color: c.inkSoft },
    books: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingBottom: Spacing.xs, gap: Spacing.md },
    // 데스크탑은 옆으로 넘기기 대신 줄바꿈 격자로 보여 준다.
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: SCREEN_LAYOUT.gutter, paddingBottom: Spacing.xs, columnGap: Spacing.md, rowGap: Spacing.lg },
    book,
    cover,
    compactBook: { ...book, width: 82 },
    compactCover: { ...cover, width: 78, height: 111 },
    manage: { position: 'absolute', top: 0, right: 0, width: UI.iconButtonSize, height: UI.iconButtonSize,
      borderBottomLeftRadius: UI.controlRadius, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
    bookTitle: { ...Typography.label, fontFamily: 'NotoSerifKR-Regular', color: c.text, marginTop: Spacing.xs, minHeight: 40 },
    author: { ...Typography.caption, color: c.inkSoft, marginTop: Spacing.xxs },
    isbn: { ...Typography.caption, color: c.inkSoft },
    discovery: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingVertical: Spacing.xl, alignItems: 'center', gap: Spacing.md },
    discoveryTitle: { ...Typography.title, color: c.text, textAlign: 'center' },
    description: { ...Typography.body, color: c.inkSoft, textAlign: 'center' },
    actions: { alignSelf: 'stretch', gap: Spacing.sm },
    compact: { marginTop: Spacing.md, paddingHorizontal: SCREEN_LAYOUT.gutter, paddingVertical: Spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line, gap: Spacing.sm },
    compactTitle: { ...Typography.label, color: c.inkSoft },
    compactActions: { flexDirection: 'row', gap: Spacing.xs },
    compactAction: { flex: 1, paddingHorizontal: Spacing.xs },
    loan: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xxs, marginTop: Spacing.xxs },
    loanDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
    loanLabel: { ...Typography.caption, flexShrink: 1 },
    loanAvailable: { color: c.success },
    loanOnLoan: { color: c.caution },
    loanMuted: { color: c.inkSoft },
    note: { ...Typography.caption, color: c.inkSoft, paddingHorizontal: SCREEN_LAYOUT.gutter, marginTop: -Spacing.xs, marginBottom: Spacing.sm },
    noteRow: { paddingHorizontal: SCREEN_LAYOUT.gutter, marginTop: -Spacing.xs, marginBottom: Spacing.sm, minHeight: 32, justifyContent: 'center' },
    noteLink: { ...Typography.caption, color: c.text, textDecorationLine: 'underline' },
    watchBadge: { position: 'absolute', bottom: 6, left: 6, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.background,
      backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' },
  });
}
