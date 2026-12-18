import { Spacing, Typography, UI } from '@/src/styles/designTokens';
import { StyleSheet, type TextStyle } from 'react-native';
import { Colors } from '@/constants/Colors';
import { SCREEN_LAYOUT } from './screenLayout';

export const getHomeScreenStyles = (colorScheme: 'light' | 'dark') => {
  const c = Colors[colorScheme];

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { paddingBottom: SCREEN_LAYOUT.bottomPadding },
    mastheadRight: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 16 },
    issueBar: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line, paddingHorizontal: SCREEN_LAYOUT.gutter, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', backgroundColor: c.background },
    issueBarText: { ...Typography.caption, letterSpacing: 0.2, textTransform: 'uppercase', color: c.inkSoft },
    authButtons: { flexDirection: 'row', gap: Spacing.xs },
    authButton: { paddingHorizontal: Spacing.sm },
    notificationBellButton: { position: 'relative', justifyContent: 'center', alignItems: 'center', width: UI.iconButtonSize, height: UI.iconButtonSize, borderRadius: UI.controlRadius },
    notificationDot: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: c.danger, top: Spacing.xs, right: Spacing.xs },
    aiSection: { marginHorizontal: SCREEN_LAYOUT.gutter, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: c.line, marginTop: Spacing.lg },
    aiContent: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
    aiCopy: { flex: 1, minWidth: 0 },
    aiLabel: { ...Typography.caption, color: c.inkSoft, marginBottom: Spacing.xs },
    aiTitle: { ...Typography.section, color: c.text, letterSpacing: -0.5 },
    aiSubtitle: { ...Typography.caption, color: c.inkSoft, marginTop: Spacing.xs },
    aiActions: { gap: Spacing.sm },
    // 데스크탑에서는 버튼을 칸 폭에 맞춰 늘이지 않고 글자에 맞는 폭으로 둔다.
    aiActionsWide: { alignItems: 'flex-start' },
    wideAction: { minWidth: 280 },
    aiSectionWide: { borderBottomWidth: 0 },
    // 좁은 칸에서 한글 제목이 '책으/로'처럼 글자 중간에서 끊기지 않게 낱말 단위로 줄을 바꾼다(웹 전용 값).
    aiTitleWide: { ...Typography.display, fontSize: 36, lineHeight: 50, wordBreak: 'keep-all' } as TextStyle,
    // 가입 전 소개 문장은 첫 화면의 핵심 설명이라 본문 크기로 둔다.
    aiSubtitleGuest: { ...Typography.body, marginTop: Spacing.sm },
    wideHero: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.lg },
    wideColumn: { flex: 1, minWidth: 0 },
    // 오른쪽 예시가 길어도 왼쪽 소개와 체험 버튼이 화면에 남도록 고정한다(웹 전용 값).
    wideHeroColumn: { flex: 1, minWidth: 0, position: 'sticky' as 'relative', top: 0 },
    aiGuestGap: { height: Spacing.lg },
    aiTrustNote: { ...Typography.caption, color: c.inkSoft, marginTop: Spacing.sm },
    aiPromptText: { ...Typography.compactLabel, color: c.inkSoft, height: 24, marginTop: Spacing.sm, marginBottom: Spacing.md },
    recentSection: { paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: c.line },
    recentHeading: { flex: 1, gap: Spacing.xxs },
    recentError: { ...Typography.caption, color: c.inkSoft, paddingHorizontal: SCREEN_LAYOUT.gutter },
    sectionHeader: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: 28, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm, alignItems: 'center' },
    sectionTitle: { ...Typography.section, color: c.text, letterSpacing: -0.3, flexShrink: 1 },
    sectionCount: { ...Typography.caption, color: c.inkSoft, letterSpacing: 0.1 },
    sectionDivider: { height: 1, backgroundColor: c.line, marginHorizontal: SCREEN_LAYOUT.gutter },
    birthYearHint: { ...Typography.caption, paddingHorizontal: SCREEN_LAYOUT.gutter, paddingBottom: 12, color: c.inkSoft, letterSpacing: 0.1 },
    centeredView: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: SCREEN_LAYOUT.gutter },
    modalView: { backgroundColor: c.card, alignItems: 'center', borderWidth: 1, borderColor: c.line, width: '100%', maxWidth: SCREEN_LAYOUT.formMaxWidth, padding: Spacing.lg, borderRadius: UI.dialogRadius },
    modalTitle: { ...Typography.section, marginBottom: 12, textAlign: 'center', color: c.text },
    modalText: { ...Typography.body, marginBottom: 20, textAlign: 'center', color: c.inkSoft },
  });
};
