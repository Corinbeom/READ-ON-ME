import { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import AppButton from '@/components/ui/AppButton';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { Spacing, Typography } from '@/src/styles/designTokens';
import { parseContents } from '@/src/utils/bookContents';

const COLLAPSED_ROWS = 5;

export default function BookTableOfContents({ contents, style, labelStyle }: {
  contents: string;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}) {
  const styles = getStyles(useColorScheme() ?? 'dark');
  const [expanded, setExpanded] = useState(false);
  const entries = useMemo(() => parseContents(contents), [contents]);
  // 한 줄만 숨기면 버튼이 그 줄보다 더 자리를 차지한다.
  const long = entries.length > COLLAPSED_ROWS + 1;
  const shown = long && !expanded ? entries.slice(0, COLLAPSED_ROWS) : entries;

  return (
    <View style={style} testID="book-table-of-contents">
      <Text style={labelStyle}>목차</Text>
      {shown.map((entry, index) => (
        <View key={index} style={[styles.row, index > 0 && (entry.gap || entry.level === 'heading') && styles.gap]}>
          <Text style={[styles.title, entry.level === 'heading' && styles.heading, entry.level === 'sub' && styles.sub]}>{entry.title}</Text>
          {entry.page !== null ? <Text style={styles.page} accessibilityLabel={`${entry.page}쪽`}>{entry.page}</Text> : null}
        </View>
      ))}
      {long ? (
        <AppButton compact variant="ghost" title={expanded ? '목차 접기' : `목차 ${entries.length - COLLAPSED_ROWS}줄 더 보기`}
          accessibilityState={{ expanded }} style={styles.toggle} onPress={() => setExpanded(open => !open)} />
      ) : null}
    </View>
  );
}

const getStyles = (theme: 'light' | 'dark') => {
  const c = Colors[theme];
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md, paddingVertical: 2 },
    gap: { marginTop: Spacing.sm },
    title: { ...Typography.body, flex: 1, color: c.text },
    heading: { ...Typography.label },
    sub: { color: c.inkSoft, paddingLeft: Spacing.md },
    page: { ...Typography.caption, color: c.inkSoft, fontVariant: ['tabular-nums'] },
    toggle: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  });
};
