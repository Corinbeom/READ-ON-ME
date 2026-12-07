import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import BookCover from '@/components/BookCover';
import AppButton from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/AppTextInput';
import ScreenState from '@/components/ui/ScreenState';
import { getLibraryImportStyles } from '@/components/styles/LibraryImport.styles';
import { Spacing } from '@/src/styles/designTokens';
import { useColorScheme } from '@/hooks/useColorScheme';
import type { AppDispatch, RootState } from '@/src/store';
import { commitLibraryImport, previewLibraryImport, type LibraryImportError } from '@/src/store/libraryStatusSlice';
import type { ImportBook, ImportPreview, ImportPreviewItem } from '@/src/types/libraryImport';
import customAlert from '@/src/utils/alert';
import {
  countImportLines, importMaxLines, initialImportSelection, replaceImportItem, selectedImportIsbns, type ImportSelection,
} from '@/src/utils/libraryImport';

const errorMessage = (failure: LibraryImportError | undefined, fallback: string) => {
  if (failure?.status === 429) return '요청이 많아요. 1분 뒤에 다시 시도해주세요.';
  if (failure?.status === 400 && failure.message) return failure.message;
  return fallback;
};

const authorsOf = (book: ImportBook) => book.authors.join(', ') || '저자 정보 없음';

export default function LibraryImportScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const insets = useSafeAreaInsets();
  const styles = getLibraryImportStyles(useColorScheme() ?? 'light');
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selection, setSelection] = useState<ImportSelection>({});
  const [busy, setBusy] = useState<'preview' | 'commit' | number | null>(null);
  const [error, setError] = useState('');
  const lineCount = countImportLines(text);
  const items = preview?.items ?? [];
  const isbns = preview ? selectedImportIsbns(items, selection) : [];

  if (!isAuthenticated) {
    return (
      <ScreenState title="로그인이 필요해요" description="로그인하면 읽고 싶은 책 목록을 한 번에 서재에 담을 수 있어요."
        action="로그인하기" onAction={() => router.push({ pathname: '/auth/login', params: { returnTo: 'my-library' } })} />
    );
  }

  const check = async () => {
    setBusy('preview');
    setError('');
    const result = await dispatch(previewLibraryImport(text));
    setBusy(null);
    if (previewLibraryImport.fulfilled.match(result)) {
      setPreview(result.payload);
      setSelection(initialImportSelection(result.payload.items));
    } else {
      setError(errorMessage(result.payload, '목록을 확인하지 못했어요. 입력한 내용은 남아 있으니 다시 시도해주세요.'));
    }
  };

  const retryLine = async (index: number) => {
    if (!preview) return;
    setBusy(index);
    setError('');
    const result = await dispatch(previewLibraryImport(items[index].line));
    setBusy(null);
    const next = previewLibraryImport.fulfilled.match(result) ? result.payload.items[0] : undefined;
    if (!next) {
      setError(errorMessage(result.payload as LibraryImportError | undefined, '이 줄을 다시 찾지 못했어요. 잠시 후 다시 시도해주세요.'));
      return;
    }
    const replaced = replaceImportItem(items, selection, index, next);
    setPreview({ ...preview, items: replaced.items });
    setSelection(replaced.selection);
  };

  const commit = async () => {
    setBusy('commit');
    setError('');
    const result = await dispatch(commitLibraryImport(isbns));
    setBusy(null);
    if (!commitLibraryImport.fulfilled.match(result)) {
      setError(errorMessage(result.payload, '서재에 담지 못했어요. 다시 시도해주세요.'));
      return;
    }
    const { added, skipped } = result.payload;
    customAlert('서재에 담았어요', `${added}권을 읽고 싶은 책에 담았어요.${skipped ? ` 이미 서재에 있던 ${skipped}권은 그대로 두었어요.` : ''}`);
    if (router.canGoBack()) router.back();
    else router.replace('/my-library');
  };

  const choose = (index: number, isbn: string | null) => setSelection(current => ({ ...current, [index]: isbn }));

  const bookRow = (book: ImportBook, line: string) => (
    <>
      <BookCover uri={book.thumbnail ?? undefined} style={styles.cover} resizeMode="cover" />
      <View style={styles.rowText}>
        <Text style={styles.bookTitle} numberOfLines={2}>{book.title}</Text>
        <Text style={styles.meta} numberOfLines={1}>{authorsOf(book)}{book.publisher ? ` · ${book.publisher}` : ''}</Text>
        {line ? <Text style={styles.meta} numberOfLines={1}>붙여넣은 줄: {line}</Text> : null}
      </View>
    </>
  );

  const indexed = items.map((item, index) => ({ item, index }));
  const group = (status: ImportPreviewItem['status']) => indexed.filter(({ item }) => item.status === status);
  const matched = group('MATCHED');
  const ambiguous = group('AMBIGUOUS');
  const owned = group('ALREADY_IN_LIBRARY');
  const missing = [...group('NOT_FOUND'), ...group('LOOKUP_FAILED')].sort((a, b) => a.index - b.index);
  const working = busy !== null;

  return (
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.xl) }]}>
      {!preview ? (
        <>
          <Text style={styles.intro}>메모장이나 다른 앱에 적어 둔 읽고 싶은 책 목록을 붙여넣으면, 책을 찾아 ‘읽고 싶은 책’에 한 번에 담아드려요.</Text>
          <View>
            <FormField label="책 목록" value={text} multiline editable={!working} onChangeText={setText} style={styles.input}
              placeholder={'소년이 온다 - 한강\n불편한 편의점\n아몬드 (손원평)'}
              hint={`한 줄에 한 권, 최대 ${importMaxLines}권. 저자는 '제목 - 저자'로 적으면 더 정확해요.`} />
            <Text style={[styles.counter, lineCount > importMaxLines && styles.counterOver]}>{lineCount}/{importMaxLines}줄</Text>
          </View>
          {error ? <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>{error}</Text></View> : null}
          <AppButton title={error ? '다시 시도' : '확인'} loading={busy === 'preview'}
            disabled={!lineCount || lineCount > importMaxLines || working} onPress={() => void check()} />
        </>
      ) : (
        <>
          <Text style={styles.summary}>
            {preview.summary.total}줄 중 {preview.summary.matched}권을 찾았어요.
            {preview.summary.ambiguous ? ` ${preview.summary.ambiguous}줄은 맞는 책을 골라주세요.` : ''}
          </Text>

          {matched.length ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>찾은 책</Text>
              {matched.map(({ item, index }) => {
                const on = !!selection[index];
                return (
                  <TouchableOpacity key={index} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                    aria-checked={on} disabled={working} onPress={() => choose(index, on ? null : item.match!.isbn13)}>
                    <View style={[styles.check, on && styles.checkOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
                    {bookRow(item.match!, '')}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {ambiguous.length ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>맞는 책을 골라주세요</Text>
              <Text style={styles.sectionHint}>제목이나 저자가 정확히 맞는 책을 찾지 못한 줄이에요.</Text>
              {ambiguous.map(({ item, index }) => (
                <View key={index} style={styles.ambiguous} role="radiogroup" accessibilityLabel={item.line}>
                  <Text style={styles.line}>{item.line}</Text>
                  {item.candidates.map(candidate => {
                    const on = selection[index] === candidate.isbn13;
                    return (
                      <TouchableOpacity key={candidate.isbn13} style={[styles.row, candidate.inLibrary && styles.rowMuted]}
                        accessibilityRole="radio" accessibilityState={{ checked: on, disabled: candidate.inLibrary }} aria-checked={on}
                        disabled={candidate.inLibrary || working} onPress={() => choose(index, candidate.isbn13)}>
                        <View style={styles.radio}>{on ? <View style={styles.radioDot} /> : null}</View>
                        {bookRow(candidate, '')}
                        {candidate.inLibrary ? <Text style={styles.meta}>이미 서재에 있어요</Text> : null}
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity style={styles.row} accessibilityRole="radio" accessibilityState={{ checked: !selection[index] }}
                    aria-checked={!selection[index]} disabled={working} onPress={() => choose(index, null)}>
                    <View style={styles.radio}>{!selection[index] ? <View style={styles.radioDot} /> : null}</View>
                    <Text style={styles.meta}>이 줄은 담지 않기</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}

          {owned.length ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>이미 서재에 있는 책</Text>
              {owned.map(({ item, index }) => (
                <View key={index} style={[styles.row, styles.rowMuted]}>{bookRow(item.match!, '')}</View>
              ))}
            </View>
          ) : null}

          {missing.length ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>찾지 못한 줄</Text>
              {missing.map(({ item, index }) => (
                <View key={index} style={[styles.row, item.status === 'NOT_FOUND' && styles.rowMuted]}>
                  <View style={styles.rowText}>
                    <Text style={styles.line}>{item.line}</Text>
                    <Text style={styles.meta}>{item.status === 'NOT_FOUND' ? '검색 결과가 없어요' : '책을 찾는 중에 문제가 생겼어요'}</Text>
                  </View>
                  {item.status === 'LOOKUP_FAILED' ? (
                    <AppButton title="이 줄만 다시 찾기" compact variant="secondary" loading={busy === index}
                      disabled={working} onPress={() => void retryLine(index)} />
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <View style={styles.footer}>
            {!isbns.length ? <Text style={styles.sectionHint}>담을 수 있는 책이 없어요.</Text> : null}
            <AppButton title={`${isbns.length}권 담기`} loading={busy === 'commit'} disabled={!isbns.length || working}
              onPress={() => void commit()} />
            <AppButton title="목록 다시 고치기" variant="secondary" disabled={working}
              onPress={() => { setPreview(null); setError(''); }} />
          </View>
        </>
      )}
    </ScrollView>
  );
}
