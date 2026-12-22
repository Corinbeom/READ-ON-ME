import { useState } from 'react';
import { Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import AppButton from '@/components/ui/AppButton';
import AppTextInput from '@/components/ui/AppTextInput';
import { useColorScheme } from '@/hooks/useColorScheme';
import type { AppDispatch } from '@/src/store';
import { saveReadingPage } from '@/src/store/libraryStatusSlice';
import { parsePage, readingProgress } from '@/src/utils/readingProgress';
import { getBookLibraryStatusStyles } from './styles/BookLibraryStatus.styles';

export default function ReadingProgressEditor({ bookId, userId, currentPage, totalPages, disabled, onComplete }: {
  bookId: number;
  userId: number;
  currentPage: number | null;
  totalPages: number | null;
  disabled: boolean;
  onComplete: () => void;
}) {
  const dispatch = useDispatch<AppDispatch>();
  const styles = getBookLibraryStatusStyles(useColorScheme() ?? 'light');
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const progress = readingProgress(currentPage, totalPages);

  const save = async () => {
    const parsed = parsePage(input, totalPages);
    if ('error' in parsed) { setError(parsed.error); return; }
    setError('');
    setSaving(true);
    const result = await dispatch(saveReadingPage({ bookId, userId, page: parsed.page }));
    setSaving(false);
    if (saveReadingPage.fulfilled.match(result)) setInput('');
    else setError('읽은 쪽을 저장하지 못했어요. 다시 시도해주세요.');
  };

  return (
    <View style={styles.progress} testID="reading-progress">
      {progress ? <Text style={styles.progressText}>{progress.text}</Text> : null}
      {progress?.percent != null ? (
        <View style={styles.progressTrack} role="progressbar" accessibilityLabel="읽기 진행률"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
          <View style={[styles.progressFill, { width: `${progress.percent}%` }]} />
        </View>
      ) : null}
      <View style={styles.progressForm}>
        <AppTextInput style={styles.progressInput} accessibilityLabel="읽은 쪽" placeholder="몇 쪽까지 읽었나요?"
          inputMode="numeric" maxLength={4} value={input} invalid={!!error} editable={!disabled && !saving}
          onChangeText={text => { setInput(text); setError(''); }} onSubmitEditing={() => { void save(); }} />
        <AppButton title="저장" variant="secondary" accessibilityLabel="읽은 쪽 저장"
          disabled={disabled || !input.trim()} loading={saving} onPress={() => { void save(); }} />
      </View>
      {error ? <Text role="alert" style={[styles.message, styles.error]}>{error}</Text> : null}
      {progress?.finished ? (
        <View style={styles.progressDone}>
          <Text style={styles.message}>마지막 쪽까지 읽었어요. 완독으로 바꿀까요?</Text>
          <AppButton title="완독으로 바꾸기" compact variant="secondary" disabled={disabled || saving} onPress={onComplete} />
        </View>
      ) : null}
    </View>
  );
}
