import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import AiBookChoiceCard from '@/components/AiBookChoiceCard';
import BookCover from '@/components/BookCover';
import { claimGuestTrial } from '@/components/GuestTrialClaimer';
import LibraryPicker from '@/components/LibraryPicker';
import AppButton from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/AppTextInput';
import { getGuestTrialStyles } from '@/components/styles/GuestTrial.styles';
import { Spacing } from '@/src/styles/designTokens';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useWideLayout } from '@/hooks/useWideLayout';
import { guestTrialApi, type AiSearchBook } from '@/src/services/api';
import type { AppDispatch, RootState } from '@/src/store';
import {
  GUEST_TRIAL_KEY, borrowableHeadline, countTrialLines, guestSituations, guestTrialExample, guestTrialMaxLines,
  noPickNote, otherSituations, pickCandidates, pickNote, shelve, storedTrial, type GuestBook, type GuestBorrowable, type PickScope,
} from '@/src/utils/guestTrial';
import { asOfLabel, naruAttribution, shortLibraryName, type LibraryInfo } from '@/src/utils/libraryAvailability';

type Library = Pick<LibraryInfo, 'libCode' | 'libName'>;

const serverMessage = (failure: any, fallback: string) => {
  const status = failure?.response?.status;
  const message = failure?.response?.data?.message;
  if (status === 429 && failure?.response?.data?.code !== 'GUEST_DAILY_LIMIT') return '요청이 많아요. 1분 뒤에 다시 시도해주세요.';
  if ((status === 400 || status === 429 || status === 503) && typeof message === 'string' && message) return message;
  return fallback;
};

export default function TryScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const insets = useSafeAreaInsets();
  const styles = getGuestTrialStyles(useColorScheme() ?? 'light');
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const wide = useWideLayout();
  const [library, setLibrary] = useState<Library | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<GuestBorrowable | null>(null);
  const [situation, setSituation] = useState('');
  const [picks, setPicks] = useState<{ scope: PickScope; situation: string; books: AiSearchBook[] } | null>(null);
  const [busy, setBusy] = useState<'borrowable' | 'pick' | 'save' | null>(null);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => () => controller.current?.abort(), []);

  if (!library) {
    return (
      <View style={[styles.screen, styles.fill]}>
      <View style={styles.narrowFrame}>
      <LibraryPicker busyCode={null} onChoose={chosen => setLibrary({ libCode: chosen.libCode, libName: chosen.libName })} header={
        <>
          <Text style={styles.step}>1/3 · 도서관</Text>
          <Text accessibilityRole="header" style={styles.title}>도서관을 골라 주세요</Text>
          <Text style={styles.intro}>읽고 싶은 책 가운데 이 도서관에서 지금 빌릴 수 있는 책을 찾아, 갈피가 오늘 읽을 책을 두 권까지 골라 드려요.</Text>
        </>
      } />
      </View>
      </View>
    );
  }

  const lineCount = countTrialLines(text);
  const books = result?.books ?? [];
  const shelf = shelve(books);
  const candidates = pickCandidates(books);

  const run = async <T,>(kind: 'borrowable' | 'pick', call: (signal: AbortSignal) => Promise<T>, fallback: string): Promise<T | null> => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(kind);
    setError('');
    try {
      return await call(current.signal);
    } catch (failure) {
      if (!current.signal.aborted) setError(serverMessage(failure, fallback));
      return null;
    } finally {
      if (controller.current === current) setBusy(null);
    }
  };

  const check = async () => {
    const found = await run('borrowable', signal => guestTrialApi.borrowable({ ...library, text }, signal),
      '목록을 확인하지 못했어요. 입력한 내용은 남아 있으니 다시 시도해주세요.');
    if (!found) return;
    setResult(found.data.data);
    setPicks(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const pick = async (query = situation) => {
    if (!candidates) return;
    setSituation(query);
    setError('');
    const sent = candidates.books.map(book => ({ isbn13: book.isbn13, title: book.title, authors: book.authors }));
    const answer = await run('pick', signal => guestTrialApi.pick(query.trim(), sent, signal),
      '갈피가 이번에는 고르지 못했어요. 잠시 후 다시 시도해주세요.');
    if (!answer) return;
    setPicks({ scope: candidates.scope, situation: query, books: answer.data.data.books });
  };

  const save = async () => {
    setBusy('save');
    await AsyncStorage.setItem(GUEST_TRIAL_KEY, JSON.stringify(storedTrial(library.libCode, library.libName, books))).catch(() => {});
    if (isAuthenticated) {
      await claimGuestTrial(dispatch);
      setBusy(null);
      router.replace('/my-library');
      return;
    }
    setBusy(null);
    router.push({ pathname: '/auth/register', params: { returnTo: 'my-library' } });
  };

  const bookRow = (book: GuestBook) => (
    <Pressable key={book.isbn13} accessibilityRole="button" accessibilityLabel={`${book.title} 상세 보기`}
      onPress={() => router.push(`/book/${book.isbn13}`)} style={styles.row}>
      <BookCover uri={book.thumbnail ?? undefined} lookupIsbn={book.isbn13} style={styles.cover} resizeMode="cover" />
      <View style={styles.rowText}>
        <Text style={styles.bookTitle} numberOfLines={2}>{book.title}</Text>
        <Text style={styles.meta} numberOfLines={1}>{book.authors.join(', ') || '저자 정보 없음'}</Text>
        {!book.exact ? <Text style={styles.meta} numberOfLines={1}>‘{book.line}’와 가장 가까운 책으로 찾았어요</Text> : null}
      </View>
    </Pressable>
  );

  const group = (title: string, list: GuestBook[], available = false) => list.length ? (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, available && styles.groupTitleAvailable]}>{title} · {list.length}권</Text>
      {list.map(bookRow)}
    </View>
  ) : null;

  const resultList = result && (
    <>
          <Text style={styles.step}>3/3 · 결과</Text>
          <View>
            <Text accessibilityRole="header" style={styles.headline}>{borrowableHeadline(books)}</Text>
            <Text style={styles.asOf}>{asOfLabel(result.asOf)} · {shortLibraryName(result.libName)}</Text>
          </View>
          {group('지금 빌릴 수 있어요', shelf.borrowable, true)}
          {group('대출 중이에요', shelf.onLoan)}
          {group('이 도서관에는 없어요', shelf.notHeld)}
          {group('확인하지 못했어요', shelf.unknown)}
          {result.missing.length ? (
            <Text style={styles.missing}>찾지 못한 줄: {result.missing.join(', ')}</Text>
          ) : null}
          <AppButton title="목록 고치기" compact variant="ghost" disabled={busy !== null}
            onPress={() => { setResult(null); setPicks(null); setError(''); }} />
    </>
  );

  const galpiSection = (
    <>
          {candidates ? (
            <View style={[styles.galpi, wide && styles.galpiWide]}>
              <Text accessibilityRole="header" style={styles.headline}>이 중에 오늘은 뭘 읽을까요?</Text>
              <Text style={styles.intro}>오늘 상황을 고르거나 적으면, AI 사서 갈피가 두 권까지 골라 이유를 붙여 드려요.</Text>
              <View style={styles.chips} role="radiogroup" accessibilityLabel="오늘 상황">
                {guestSituations.map(item => (
                  <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: situation === item }}
                    onPress={() => setSituation(item)} style={[styles.chip, situation === item && styles.chipOn]}>
                    <Text style={[styles.chipText, situation === item && styles.chipTextOn]}>{item}</Text>
                  </Pressable>
                ))}
              </View>
              <FormField label="오늘 상황" value={situation} onChangeText={setSituation} maxLength={200}
                placeholder="예: 출근길 지하철에서 짧게" />
              {error ? <Text role="alert" style={styles.error}>{error}</Text> : null}
              <AppButton title={busy === 'pick' ? '갈피가 고르고 있어요…' : '갈피에게 골라 받기'} loading={busy === 'pick'}
                disabled={!situation.trim() || busy !== null} onPress={() => void pick()} />
              {picks && picks.books.length ? (
                <View style={styles.picks}>
                  <Text style={styles.note}>{pickNote(picks.scope, picks.books.length)}</Text>
                  {picks.books.map((book, index) => (
                    <AiBookChoiceCard key={book.isbn} book={book} position={index + 1} showEvidence
                      onDetails={() => router.push(`/book/${book.isbn}`)} />
                  ))}
                </View>
              ) : picks ? (
                <View style={styles.noPick} testID="try-no-pick">
                  <Text accessibilityRole="header" style={styles.noPickTitle}>이번에는 고르지 못했어요</Text>
                  <Text style={styles.note}>{noPickNote(picks.situation, shelf.borrowable.length)}</Text>
                  <Text style={styles.note}>다른 상황으로 한 번 더 물어볼 수도 있어요.</Text>
                  <View style={styles.chips}>
                    {otherSituations(picks.situation).map(item => (
                      <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${item}(으)로 다시 묻기`}
                        disabled={busy !== null} onPress={() => void pick(item)} style={styles.chip}>
                        <Text style={styles.chipText}>{item}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : error ? <Text role="alert" style={styles.error}>{error}</Text> : null}

    </>
  );

  const signupBox = (
    <>
          {books.length ? (
            <View style={styles.signup}>
              <Text accessibilityRole="header" style={styles.signupTitle}>목록 저장하고 대출 알림 받기</Text>
              <Text style={styles.signupBody}>
                {isAuthenticated
                  ? `찾은 ${books.length}권을 읽고 싶은 책에 담아요. 서재에서 대출 중인 책에 알림을 켜면, 빌릴 수 있게 된 날 알려 드려요.`
                  : `가입하면 이 도서관과 찾은 ${books.length}권이 서재에 그대로 담겨요. 대출 중인 책에 알림을 켜 두면, 빌릴 수 있게 된 날 알려 드려요.`}
              </Text>
              <AppButton title={isAuthenticated ? '내 서재에 담기' : '가입하고 저장하기'} loading={busy === 'save'}
                disabled={busy !== null} onPress={() => void save()} />
              {!isAuthenticated ? (
                <AppButton title="이미 계정이 있어요" compact variant="ghost" disabled={busy !== null} onPress={async () => {
                  await AsyncStorage.setItem(GUEST_TRIAL_KEY, JSON.stringify(storedTrial(library.libCode, library.libName, books))).catch(() => {});
                  router.push({ pathname: '/auth/login', params: { returnTo: 'my-library' } });
                }} />
              ) : null}
            </View>
          ) : null}
    </>
  );

  return (
    <ScrollView ref={scroll} style={styles.screen} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, !(wide && result) && styles.narrowContent, { paddingBottom: Math.max(insets.bottom, Spacing.xl) }]}>
      <View style={styles.libraryRow}>
        <Text style={styles.library} numberOfLines={1}>내 도서관 · {shortLibraryName(library.libName)}</Text>
        <AppButton title="바꾸기" compact variant="ghost" disabled={!!busy}
          onPress={() => { controller.current?.abort(); setLibrary(null); setResult(null); setPicks(null); setError(''); }} />
      </View>

      {!result ? (
        <>
          <Text style={styles.step}>2/3 · 읽고 싶은 책</Text>
          <Text accessibilityRole="header" style={styles.title}>목록을 붙여넣어 주세요</Text>
          <FormField label="책 목록" value={text} multiline editable={busy === null} onChangeText={setText} style={styles.input}
            placeholder={'소년이 온다 - 한강\n불편한 편의점\n아몬드'}
            hint={`한 줄에 한 권, 최대 ${guestTrialMaxLines}권. 저장하지 않아요.`} />
          <Text style={[styles.counter, lineCount > guestTrialMaxLines && styles.counterOver]}>{lineCount}/{guestTrialMaxLines}줄</Text>
          {!text.trim() ? <AppButton title="예시 목록으로 해 보기" variant="secondary" compact style={wide ? styles.wideAction : undefined} onPress={() => setText(guestTrialExample)} /> : null}
          {error ? <Text role="alert" style={styles.error}>{error}</Text> : null}
          <AppButton title={busy === 'borrowable' ? '도서관 서가를 확인하고 있어요…' : '빌릴 수 있는 책 찾기'} loading={busy === 'borrowable'}
            style={wide ? styles.wideAction : undefined}
            disabled={!text.trim() || lineCount > guestTrialMaxLines || busy !== null} onPress={() => void check()} />
        </>
      ) : (
        <>
          {wide ? (
            <View style={styles.columns}>
              <View style={styles.column}>{resultList}</View>
              {/* 가입 상자를 갈피 옆 첫 화면 안에 둔다(왼쪽 목록 끝은 화면 아래로 밀린다). */}
              <View style={styles.column}>{galpiSection}{signupBox}</View>
            </View>
          ) : (
            <>{resultList}{galpiSection}{signupBox}</>
          )}
          <Text style={styles.note}>{naruAttribution}</Text>
        </>
      )}
    </ScrollView>
  );
}
