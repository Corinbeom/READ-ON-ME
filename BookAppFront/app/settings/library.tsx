import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import AppButton from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/AppTextInput';
import ScreenState from '@/components/ui/ScreenState';
import { getLibrarySettingsStyles } from '@/components/styles/LibraryAvailability.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { libraryLookupApi } from '@/src/services/api';
import type { AppDispatch, RootState } from '@/src/store';
import { setMyLibrary } from '@/src/store/authSlice';
import {
  filterLibraries, libraryDistricts, libraryRegions, naruAttribution, shortLibraryName, type LibraryInfo,
} from '@/src/utils/libraryAvailability';

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = getLibrarySettingsStyles(useColorScheme() ?? 'light');
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export default function LibrarySettingsScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() ?? 'light';
  const styles = getLibrarySettingsStyles(scheme);
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const [region, setRegion] = useState<string | null>(null);
  const [libraries, setLibraries] = useState<LibraryInfo[]>([]);
  const [district, setDistrict] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!region) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setLibraries([]);
    setDistrict(null);
    libraryLookupApi.libraries(region, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setLibraries(data.data); })
      .catch(() => { if (!controller.signal.aborted) setError('도서관 목록을 불러오지 못했어요. 잠시 후 다시 시도해주세요.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [region]);

  const districts = useMemo(() => libraryDistricts(libraries), [libraries]);
  const shown = useMemo(() => filterLibraries(libraries, district, query), [libraries, district, query]);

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
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + insets.bottom }]}
      keyboardShouldPersistTaps="handled"
      data={region && !loading ? shown : []}
      keyExtractor={library => library.libCode}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.intro}>자주 가는 도서관을 한 곳 고르면, 책 상세에서 그 도서관의 소장·대출 여부를 보여드려요.</Text>
          {user.library_name ? (
            <View style={styles.currentRow}>
              <Text style={styles.current}>지금 내 도서관: {shortLibraryName(user.library_name)}</Text>
              <AppButton title="해제" compact variant="ghost" loading={saving === 'clear'} disabled={!!saving}
                onPress={() => void clear()} />
            </View>
          ) : null}
          <Text style={styles.sectionTitle}>시·도</Text>
          <View style={styles.chips} role="radiogroup" accessibilityLabel="시·도">
            {libraryRegions.map(item => (
              <Chip key={item.code} label={item.name} on={region === item.code} onPress={() => setRegion(item.code)} />
            ))}
          </View>
          {region && districts.length > 1 ? (
            <>
              <Text style={styles.sectionTitle}>시·군·구</Text>
              <View style={styles.chips} role="radiogroup" accessibilityLabel="시·군·구">
                {districts.map(name => (
                  <Chip key={name} label={name} on={(district ?? '전체') === name} onPress={() => setDistrict(name)} />
                ))}
              </View>
            </>
          ) : null}
          {region && libraries.length > 0 ? (
            <FormField label="도서관 이름이나 동네로 찾기" value={query} onChangeText={setQuery}
              autoCorrect={false} autoCapitalize="none" placeholder="예: 정독, 마포" />
          ) : null}
          {loading ? <ActivityIndicator color={Colors[scheme].inkSoft} /> : null}
          {error ? <Text role="alert" style={styles.error}>{error}</Text> : null}
          {region && !loading && libraries.length > 0 && shown.length === 0 ? (
            <Text style={styles.intro}>찾는 도서관이 없어요. 다른 낱말로 찾아보세요.</Text>
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.libName} 고르기`}
          disabled={!!saving} onPress={() => void choose(item)} style={styles.row}>
          <Text style={styles.rowName}>{saving === item.libCode ? '저장하고 있어요…' : item.libName}</Text>
          {item.address ? <Text style={styles.rowAddress}>{item.address}</Text> : null}
        </Pressable>
      )}
      ListFooterComponent={region && libraries.length > 0 ? <Text style={styles.attribution}>{naruAttribution}</Text> : null}
    />
  );
}
