import { Text, View } from 'react-native';
import { Library } from 'lucide-react-native';
import BookCarousel from '@/components/BookCarousel';
import SectionSource from '@/components/SectionSource';
import { Colors } from '@/constants/Colors';
import { useBestsellers } from '@/hooks/useBestsellers';
import { useColorScheme } from '@/hooks/useColorScheme';
import { bestsellerCards } from '@/src/utils/bestsellers';
import { displayRankingDate } from '@/src/utils/bookDisplay';
import { getHomeScreenStyles } from '@/src/styles/HomeScreen.styles';
import type { Book } from '@/src/types/book';
import { getSectionSourceStyles } from './styles/SectionSource.styles';

/** libraryBooks는 바로 위에 보이는 도서관 인기 책이다. 겹치는 책에 도서관 순위를 함께 보여 준다. */
export default function HomeBestsellers({ libraryBooks }: { libraryBooks: Book[] }) {
  const theme = useColorScheme() ?? 'dark';
  const styles = getHomeScreenStyles(theme);
  const sourceStyles = getSectionSourceStyles(theme);
  const list = useBestsellers();
  if (!list?.books.length) return null;
  const cards = bestsellerCards(list, libraryBooks);
  const shared = cards.filter(card => card.badge).length;

  return (
    <View testID="home-bestsellers">
      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>소설·시·희곡 베스트셀러</Text>
        <Text style={styles.sectionCount}>{list.books.length}권</Text>
      </View>
      <SectionSource source="예스24 제공" date={displayRankingDate(list.asOf)}>
        {shared > 0 ? (
          <View style={sourceStyles.date}>
            <Library size={14} color={Colors[theme].success} aria-hidden />
            <Text style={sourceStyles.highlight}>{shared}권은 도서관에서도 인기</Text>
          </View>
        ) : null}
      </SectionSource>
      <View style={styles.sectionDivider} />
      <BookCarousel title="" books={cards} loading={false} />
    </View>
  );
}
