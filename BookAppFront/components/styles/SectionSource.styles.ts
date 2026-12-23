import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Typography } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export const getSectionSourceStyles = (theme: 'light' | 'dark') => {
  const c = Colors[theme];
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6, paddingHorizontal: SCREEN_LAYOUT.gutter, paddingBottom: 12 },
    chip: { ...Typography.caption, color: c.text, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
    date: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    text: { ...Typography.caption, color: c.inkSoft },
    highlight: { ...Typography.caption, color: c.success },
  });
};
