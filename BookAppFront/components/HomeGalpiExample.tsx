import { router } from 'expo-router';
import { Text, View } from 'react-native';
import BookCover from '@/components/BookCover';
import AppButton from '@/components/ui/AppButton';
import { useColorScheme } from '@/hooks/useColorScheme';
import { GALPI_EXAMPLE } from '@/src/constants/galpiExample';
import { getHomeGalpiExampleStyles } from './styles/HomeGalpiExample.styles';

export default function HomeGalpiExample({ wide = false }: { wide?: boolean }) {
  const styles = getHomeGalpiExampleStyles(useColorScheme() ?? 'light');
  const picked = new Set(GALPI_EXAMPLE.picks.map(book => book.isbn));
  return (
    <View style={styles.section} testID="home-galpi-example">
      <Text style={styles.eyebrow}>예시 · 가입 전에 미리 보기</Text>
      <Text accessibilityRole="header" style={styles.title}>갈피는 이렇게 골라 줘요</Text>

      <Text style={styles.stepLabel}>1. 붙여넣은 목록 {GALPI_EXAMPLE.list.length}권 중, 다니는 도서관에서 지금 빌릴 수 있는 책</Text>
      <View style={styles.list} accessibilityLabel={`읽고 싶은 책 ${GALPI_EXAMPLE.list.length}권`}>
        {GALPI_EXAMPLE.list.map(book => (
          <Text key={book.isbn} style={[styles.listItem, book.availableNow ? styles.listItemAvailable : styles.listItemOnLoan, picked.has(book.isbn) && styles.listItemPicked]}
            accessibilityLabel={`${book.title}, ${book.availableNow ? '대출 가능' : '대출 중'}`}>
            {book.availableNow ? '대출 가능 · ' : '대출 중 · '}{book.title}
          </Text>
        ))}
      </View>

      <Text style={styles.stepLabel}>2. 오늘 상황</Text>
      <Text style={styles.situation}>“{GALPI_EXAMPLE.situation}”</Text>

      <Text style={styles.stepLabel}>3. 대출 가능한 책 중 갈피가 고른 두 권</Text>
      <View style={styles.picks}>
        {GALPI_EXAMPLE.picks.map((book, index) => (
          <View key={book.isbn} style={styles.pick}>
            <BookCover lookupIsbn={book.isbn} style={styles.cover} resizeMode="contain" />
            <View style={styles.pickText}>
              <Text style={styles.pickIndex}>{String(index + 1).padStart(2, '0')}</Text>
              <Text style={styles.pickTitle}>{book.title}</Text>
              <Text style={styles.pickAuthor}>{book.authors}</Text>
              <Text style={styles.reason}>{book.reason}</Text>
              <Text style={styles.evidence} accessibilityLabel={`책 소개 근거: ${book.evidence}`}>{book.evidence}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.note}>대출 상태는 예시예요. 추천 이유는 책 소개에 실제로 있는 문장을 근거로 붙이고, 결과는 내 목록·도서관·오늘 상황에 따라 달라져요.</Text>

      <View style={[styles.actions, wide && styles.actionsWide]}>
        <AppButton title="내 목록으로 해 보기" variant="secondary" style={wide ? styles.wideAction : undefined} onPress={() => router.push('/try')}
          accessibilityHint="가입 없이 도서관을 고르고 목록을 붙여넣는 화면으로 이동해요." />
        <AppButton title="이미 계정이 있어요" variant="ghost" compact onPress={() => router.push('/auth/login')} />
      </View>
    </View>
  );
}
