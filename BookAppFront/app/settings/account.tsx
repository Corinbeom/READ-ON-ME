import { isAxiosError } from 'axios';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import AppButton from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/AppTextInput';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { authApi } from '@/src/services/api';
import type { AppDispatch, RootState } from '@/src/store';
import { logout } from '@/src/store/authSlice';
import { Spacing, Typography } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';
import customAlert from '@/src/utils/alert';

const DELETED = [
  '계정(이메일·닉네임·연령대·선택한 도서관)',
  '서재에 담은 책과 읽기 상태',
  '내가 쓴 리뷰와 누른 좋아요',
  '갈피 추천 기록, 대출 알림 신청, 받은 알림, 기기 알림 설정',
];

export default function AccountScreen() {
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch<AppDispatch>();
  const { user, isAuthenticated, token } = useSelector((state: RootState) => state.auth);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // A saved session is still being restored after a reload; don't send the member to the login screen yet.
  if (token && !user) return <ScreenState title="계정 정보를 확인하고 있어요" loading />;
  if (!isAuthenticated || !user) {
    return <ScreenState title="로그인한 뒤 탈퇴할 수 있어요" action="로그인" onAction={() => router.replace('/auth/login')} />;
  }
  const emailAccount = !!user.email;
  const text = { color: c.text };
  const muted = { color: c.inkSoft };

  const remove = async () => {
    setDeleting(true);
    setError('');
    try {
      await authApi.deleteAccount(emailAccount ? password : null);
      dispatch(logout());
      router.replace('/');
      customAlert('탈퇴했어요', '그동안 Read On Me를 써주셔서 고마워요.');
    } catch (failure) {
      const code = isAxiosError(failure) ? failure.response?.data?.code : undefined;
      setError(code === 'PASSWORD_MISMATCH' ? '비밀번호가 맞지 않아요.' : '탈퇴하지 못했어요. 잠시 후 다시 시도해주세요.');
    } finally {
      setDeleting(false);
    }
  };

  const confirm = () => customAlert('정말 탈퇴할까요?', '지운 정보는 되돌릴 수 없어요.', [
    { text: '취소', style: 'cancel' },
    { text: '탈퇴하기', style: 'destructive', onPress: () => { void remove(); } },
  ]);

  return (
    <ScrollView style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.xl) }]}>
      <Text style={[Typography.body, text]}>탈퇴하면 아래 정보가 바로 지워지고 되돌릴 수 없어요.</Text>
      <View style={styles.list}>
        {DELETED.map(item => <Text key={item} style={[Typography.body, text]}>· {item}</Text>)}
      </View>
      <Text style={[Typography.caption, muted]}>
        별점을 남긴 추천 평가는 누가 남겼는지 알 수 없는 상태로 추천 품질 개선에 남아요. 운영자의 열람 기록은 법에 따라 1년 보관해요.
      </Text>
      {emailAccount ? (
        <FormField label="비밀번호 확인" placeholder="지금 쓰는 비밀번호" secureTextEntry autoCapitalize="none"
          autoComplete="current-password" value={password} onChangeText={value => { setPassword(value); setError(''); }} />
      ) : (
        <Text style={[Typography.caption, muted]}>
          카카오 연결은 카카오톡 설정 → 카카오계정 → 연결된 서비스 관리에서 끊을 수 있어요.
        </Text>
      )}
      {error ? <Text accessibilityRole="alert" style={[Typography.label, { color: c.danger }]}>{error}</Text> : null}
      <AppButton title="탈퇴하기" variant="secondary" loading={deleting}
        disabled={deleting || (emailAccount && !password)} onPress={confirm} />
      <AppButton title="개인정보처리방침 보기" variant="ghost" compact onPress={() => router.push('/privacy')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, gap: Spacing.md, maxWidth: 560, width: '100%', alignSelf: 'center' },
  list: { gap: Spacing.xxs },
});
