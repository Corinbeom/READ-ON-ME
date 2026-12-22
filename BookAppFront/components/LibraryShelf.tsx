import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { Link, router } from 'expo-router';
import { BellRing, Ellipsis } from 'lucide-react-native';
import BookmarkMascot from '@/components/BookmarkMascot';
import AppButton from '@/components/ui/AppButton';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import type { BookDto } from '@/src/types/BookDto';
import { aiSearchHref } from '@/src/utils/aiSearchEntry';
import { getIsbn13 } from '@/src/utils/bookUtils';
import { shelfAvailability, type AvailabilityByIsbn, type LibraryAvailability } from '@/src/utils/libraryAvailability';
import type { UserLibrary } from '@/src/utils/libraryOverview';
import { pageReadLabel } from '@/src/utils/readingProgress';
import BookCover from '@/components/BookCover';
import { getLibraryShelfStyles } from './styles/LibraryShelf.styles';

export function LibraryBookCard({ book, onPress, onManage, compact = false, showIsbn = false, lookupCover = true, watched = false, availability, currentPage }: {
  book: Pick<BookDto, 'title' | 'isbn13' | 'authors' | 'thumbnail'>;
  watched?: boolean;
  currentPage?: number;
  availability?: LibraryAvailability;
  onPress?: () => void;
  onManage?: () => void;
  compact?: boolean;
  showIsbn?: boolean;
  lookupCover?: boolean;
}) {
  const theme = useColorScheme() ?? 'light';
  const styles = getLibraryShelfStyles(theme);
  const isbn = getIsbn13(book);
  const authors = Array.isArray(book.authors) ? book.authors.join(', ') : book.authors;
  const cover = compact ? styles.compactCover : styles.cover;
  const loan = shelfAvailability(availability);
  const loanInk = loan ? { available: styles.loanAvailable, onLoan: styles.loanOnLoan, notHeld: styles.loanMuted, unknown: styles.loanMuted }[loan.tone] : null;
  const content = (
    <TouchableOpacity style={compact ? styles.compactBook : styles.book} onPress={onPress} onLongPress={onManage}
      disabled={!isbn && !onManage} activeOpacity={0.75}
      accessibilityLabel={`${book.title}${authors ? ` · ${authors}` : ''}${showIsbn && isbn ? ` · ISBN ${isbn}` : ''}${currentPage ? ` · ${pageReadLabel(currentPage)}` : ''}${watched ? ' · 대출 알림 켜짐' : ''}${loan ? ` · ${loan.label}` : ''} · ${isbn ? '책 상세 보기' : '상세 보기 불가'}`}>
      <View>
        <BookCover uri={book.thumbnail} lookupIsbn={lookupCover ? isbn : undefined} style={cover} />
        {watched ? (
          <View style={styles.watchBadge} accessibilityLabel="대출 알림 켜짐">
            <BellRing size={14} color={Colors[theme].background} aria-hidden />
          </View>
        ) : null}
      </View>
      <Text style={styles.bookTitle} numberOfLines={2}>{book.title}</Text>
      <Text style={styles.author} numberOfLines={1}>{isbn ? authors || '저자 정보 없음' : '상세 보기 불가'}</Text>
      {currentPage ? <Text style={styles.author} numberOfLines={1}>{pageReadLabel(currentPage)}</Text> : null}
      {showIsbn && isbn ? <Text style={styles.isbn}>ISBN {isbn}</Text> : null}
      {loan ? (
        <View style={styles.loan}>
          <View style={[styles.loanDot, { borderColor: loanInk?.color },
            loan.tone === 'notHeld' ? null : { backgroundColor: loanInk?.color }]} />
          <Text style={[styles.loanLabel, loanInk]} numberOfLines={1}>{loan.label}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
  const card = isbn ? <Link href={`/book/${isbn}`} asChild>{content}</Link> : content;
  return onManage ? (
    <View>
      {card}
      <TouchableOpacity style={styles.manage} accessibilityRole="button" accessibilityLabel={`${book.title} 관리`} onPress={onManage}>
        <Ellipsis size={20} color={Colors[theme].text} aria-hidden />
      </TouchableOpacity>
    </View>
  ) : card;
}

export const openLibraryImport = () => router.push('/library-import');

export default function LibraryShelf({ title, books, onShowAll, onManage, onImport, watchedIds, availability, currentPages, note, onNote, grid = false }: {
  title: string; books: BookDto[]; onShowAll: () => void; onManage?: (book: BookDto) => void; onImport?: () => void;
  /** 데스크탑: 옆으로 넘기는 한 줄 대신 두 줄까지 격자로 보여 준다. */
  grid?: boolean;
  watchedIds?: ReadonlySet<number>;
  availability?: AvailabilityByIsbn;
  currentPages?: UserLibrary['currentPages'];
  /** 제목 아래 한 줄 안내. onNote가 있으면 누를 수 있다. */
  note?: string | null;
  onNote?: () => void;
}) {
  const styles = getLibraryShelfStyles(useColorScheme() ?? 'light');
  if (!books.length) return null;
  return (
    <View style={styles.shelf} testID={`library-shelf-${title}`}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.count}>{books.length}권</Text>
        </View>
        <View style={styles.headerActions}>
          {onImport ? <AppButton title="목록 붙여넣기" compact variant="ghost" style={styles.headerAction} onPress={onImport} /> : null}
          <AppButton title="전체 보기" compact variant="ghost" style={styles.headerAction}
            accessibilityLabel={`${title} 전체 ${books.length}권 보기`} onPress={onShowAll} />
        </View>
      </View>
      {note ? onNote ? (
        <TouchableOpacity style={styles.noteRow} accessibilityRole="link" onPress={onNote}>
          <Text style={styles.noteLink}>{note} →</Text>
        </TouchableOpacity>
      ) : <Text style={styles.note}>{note}</Text> : null}
      {grid ? (
        <View style={styles.grid}>
          {books.slice(0, 10).map(item => (
            <LibraryBookCard key={item.id} book={item} watched={!!item.id && !!watchedIds?.has(item.id)}
              currentPage={currentPages?.[item.id]} availability={availability?.[getIsbn13(item)]} onManage={onManage ? () => onManage(item) : undefined} />
          ))}
        </View>
      ) : (
        <FlatList horizontal data={books.slice(0, 6)} contentContainerStyle={styles.books} showsHorizontalScrollIndicator={false}
          keyExtractor={(book) => String(book.id)} extraData={[watchedIds, availability, currentPages]}
          renderItem={({ item }) => <LibraryBookCard book={item} watched={!!item.id && !!watchedIds?.has(item.id)}
            currentPage={currentPages?.[item.id]} availability={availability?.[getIsbn13(item)]} onManage={onManage ? () => onManage(item) : undefined} />} />
      )}
    </View>
  );
}

export function LibraryDiscovery({ guest = false, compact = false }: { guest?: boolean; compact?: boolean }) {
  const styles = getLibraryShelfStyles(useColorScheme() ?? 'light');
  if (compact) return (
    <View style={styles.compact}>
      <Text style={styles.compactTitle}>다음에 읽을 책도 골라볼까요?</Text>
      <View style={styles.compactActions}>
        <AppButton title="책 찾아보기" variant="secondary" style={styles.compactAction} onPress={() => router.push('/search')} />
        <AppButton title="AI 사서 갈피" variant="secondary" style={styles.compactAction} onPress={() => router.push(aiSearchHref())} />
      </View>
      <AppButton title="읽고 싶은 책 목록 붙여넣기" variant="ghost" onPress={openLibraryImport} />
    </View>
  );
  return (
    <View style={styles.discovery} testID={guest ? 'library-guest' : 'library-empty'}>
      <BookmarkMascot state="idle" size={88} compact />
      <Text accessibilityRole="header" style={styles.discoveryTitle}>{guest ? '나만의 서재를 만들어보세요' : '첫 번째 책을 담아볼까요?'}</Text>
      <Text style={styles.description}>{guest ? '로그인하면 읽고 싶은 책과 독서 기록을\n한곳에 모을 수 있어요.' : '마음에 드는 책의 상세 화면에서 ‘읽고 싶어요’를 누르거나,\n적어 둔 목록을 붙여넣어 한 번에 담아보세요.'}</Text>
      <View style={styles.actions}>
        <AppButton title={guest ? '로그인하고 서재 만들기' : '책 찾아보기'} onPress={() => router.push(guest ? { pathname: '/auth/login', params: { returnTo: 'my-library' } } : '/search')} />
        <AppButton title={guest ? '책 먼저 둘러보기' : '갈피와 고르기'} variant="secondary"
          onPress={() => router.push(guest ? '/search' : aiSearchHref())} />
        {guest ? null : <AppButton title="읽고 싶은 책 목록 붙여넣기" variant="ghost" onPress={openLibraryImport} />}
      </View>
    </View>
  );
}
