import { useState } from 'react';
import { Text, View } from 'react-native';
import AppButton from '@/components/ui/AppButton';
import { getBookDetailScreenStyles } from '@/src/styles/BookDetailScreen.styles';
import { useColorScheme } from '@/hooks/useColorScheme';

const COLLAPSED_LINES = 3;

export default function BookTableOfContents({ contents }: { contents: string }) {
  const styles = getBookDetailScreenStyles(useColorScheme() ?? 'dark');
  const [expanded, setExpanded] = useState(false);
  const lines = contents.split('\n').filter(line => line.trim());
  const long = lines.length > COLLAPSED_LINES || contents.length > 120;

  return (
    <View style={styles.descriptionSection} testID="book-table-of-contents">
      <Text style={styles.sectionLabel}>목차</Text>
      <Text style={styles.description} numberOfLines={long && !expanded ? COLLAPSED_LINES : undefined} ellipsizeMode="tail">
        {expanded ? contents : lines.join('\n')}
      </Text>
      {long ? (
        <AppButton compact variant="ghost" title={expanded ? '목차 접기' : '목차 펼치기'} accessibilityState={{ expanded }}
          style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => setExpanded(open => !open)} />
      ) : null}
    </View>
  );
}
