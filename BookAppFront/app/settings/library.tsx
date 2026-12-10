import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import LibraryPicker from '@/components/LibraryPicker';
import AppButton from '@/components/ui/AppButton';
import ScreenState from '@/components/ui/ScreenState';
import { getLibrarySettingsStyles } from '@/components/styles/LibraryAvailability.styles';
import { useColorScheme } from '@/hooks/useColorScheme';
import { libraryLookupApi } from '@/src/services/api';
import type { AppDispatch, RootState } from '@/src/store';
import { setMyLibrary } from '@/src/store/authSlice';
import { shortLibraryName, type LibraryInfo } from '@/src/utils/libraryAvailability';

export default function LibrarySettingsScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const styles = getLibrarySettingsStyles(useColorScheme() ?? 'light');
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (!isAuthenticated || !user) {
    return (
      <ScreenState title="로그인이 필요해요" description="로그인하면 자주 가는 도서관을 정해 책마다 소장·대출 여부를 볼 수 있어요."
        action="로그인하기" onAction={() => router.push({ pathname: '/auth/login', params: { returnTo: 'my-library' } })} />
    );
  }

  const done = () => (router.canGoBack() ? router.back() : router.replace('/my-library'));

  const choose = async (library: LibraryInfo) => {
    if (saving) return;
    setSaving(library.libCode);
    setError('');
    try {
      const { data } = await libraryLookupApi.setMine({ libCode: library.libCode, libName: library.libName });
      dispatch(setMyLibrary(data.data));
      done();
    } catch {
      setError('도서관을 저장하지 못했어요. 다시 골라주세요.');
    } finally {
      setSaving(null);
    }
  };

  const clear = async () => {
    setSaving('clear');
    setError('');
    try {
      await libraryLookupApi.clearMine();
      dispatch(setMyLibrary(null));
    } catch {
      setError('도서관 설정을 지우지 못했어요. 다시 시도해주세요.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <LibraryPicker busyCode={saving} error={error} onChoose={library => void choose(library)} header={
      <>
        <Text style={styles.intro}>자주 가는 도서관을 한 곳 고르면, 책 상세에서 그 도서관의 소장·대출 여부를 보여드려요.</Text>
        {user.library_name ? (
          <View style={styles.currentRow}>
            <Text style={styles.current}>지금 내 도서관: {shortLibraryName(user.library_name)}</Text>
            <AppButton title="해제" compact variant="ghost" loading={saving === 'clear'} disabled={!!saving}
              onPress={() => void clear()} />
          </View>
        ) : null}
      </>
    } />
  );
}
