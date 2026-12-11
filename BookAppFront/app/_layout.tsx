import { FontDisplay, useFonts } from 'expo-font';
import { router, Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppState, Platform, View } from 'react-native';
import 'react-native-reanimated';
import { Provider, useDispatch, useSelector } from 'react-redux';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useColorScheme } from '@/hooks/useColorScheme';
import { store, AppDispatch, RootState } from '../src/store';
import { Colors } from '@/constants/Colors';
import { ThemedView } from '@/components/ThemedView';
import NotificationListener from '@/components/NotificationListener';
import NotificationToast from '@/components/NotificationToast';
import AppButton from '@/components/ui/AppButton';
import WebAlertHost from '@/components/WebAlertHost';
import SignupRefTracker from '@/components/SignupRefTracker';
import GuestTrialClaimer from '@/components/GuestTrialClaimer';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';
import { useWideLayout } from '@/hooks/useWideLayout';
import { usesWideFrame } from '@/src/utils/screenFrame';
import { Typography } from '@/src/styles/designTokens';
import { getProfile, setToken, logout } from '@/src/store/authSlice';

import { observeSessionExpiry, observeSessionRefresh, refreshSession } from '@/src/services/api';
import { authReturnParams } from '@/src/utils/aiSearchEntry';
import { sessionExpiresAt } from '@/src/utils/sessionExpiry';
import customAlert from '@/src/utils/alert';

/** 웹에서 앱 폭을 정한다. 데스크탑에서는 가입 전 첫 화면과 체험만 넓게 펼치고, 나머지는 휴대폰 폭 그대로 둔다. */
function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const wide = useWideLayout() && usesWideFrame(pathname);
  return (
    <ThemedView style={[{ flex: 1 }, Platform.OS === 'web' && {
      width: '100%', maxWidth: wide ? SCREEN_LAYOUT.wideMaxWidth : SCREEN_LAYOUT.maxWidth, alignSelf: 'center',
    }]}>
      {children}
    </ThemedView>
  );
}

function HomeHeaderButton() {
  return <AppButton title="홈으로" variant="ghost" onPress={() => router.replace('/')} />;
}

// Renew a little before expiry so requests in flight never meet an expired access token.
const REFRESH_AHEAD_MS = 5 * 60 * 1000;
const REFRESH_RETRY_MS = 30000;

function SessionRestorer() {
  const dispatch = useDispatch<AppDispatch>();
  const { token, isAuthenticated } = useSelector((state: RootState) => state.auth);
  const path = usePathname();
  const { prompt, tags } = useGlobalSearchParams();
  const route = useRef({ path, prompt, tags });
  useEffect(() => { route.current = { path, prompt, tags }; }, [path, prompt, tags]);

  const expire = useCallback((rejectedToken: string) => {
    if (store.getState().auth.token !== rejectedToken) return;
    const { path, prompt, tags } = route.current;
    const book = path.match(/^\/book\/([^/]+)$/);
    const params = authReturnParams(book ? 'book-detail' : path.slice(1), prompt, book?.[1], tags);
    dispatch(logout());
    if (path.startsWith('/auth/')) return;
    customAlert('다시 로그인해주세요', '로그인 세션이 만료되었어요.', [
      { text: '나중에', style: 'cancel' },
      { text: '로그인하기', onPress: () => {
        if (!store.getState().auth.token) router.push({ pathname: '/auth/login', params });
      } },
    ]);
  }, [dispatch]);

  useEffect(() => observeSessionExpiry(expire), [expire]);
  useEffect(() => observeSessionRefresh(next => {
    if (store.getState().auth.token !== next) dispatch(setToken(next));
  }), [dispatch]);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('accessToken').then(saved => {
      if (active && saved && !store.getState().auth.token) dispatch(setToken(saved));
    });
    return () => { active = false; };
  }, [dispatch]);

  useEffect(() => {
    if (!token) return;
    const end = sessionExpiresAt(token);
    if (end === null) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const wait = end - REFRESH_AHEAD_MS - Date.now();
      if (wait > 0) {
        timer = setTimeout(check, Math.min(wait, 2147483647));
        return;
      }
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      void refreshSession().then(result => {
        if (!active || store.getState().auth.token !== token) return;
        if (result.status === 'unavailable') {
          timer = setTimeout(check, REFRESH_RETRY_MS);
        } else if (result.status === 'invalid') {
          // Sessions from before refresh tokens keep working until their access token expires.
          const left = end - Date.now();
          if (left <= 0) expire(token);
          else timer = setTimeout(() => expire(token), Math.min(left, 2147483647));
        }
      });
    };
    check();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { active = false; clearTimeout(timer); sub.remove(); };
  }, [token, expire]);

  useEffect(() => {
    if (!token || isAuthenticated || store.getState().auth.token !== token) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const restore = async () => {
      const result = await dispatch(getProfile(token));
      if (!active || store.getState().auth.token !== token || !getProfile.rejected.match(result)) return;
      if (result.payload !== 401 && result.payload !== 403) {
        timer = setTimeout(restore, REFRESH_RETRY_MS);
        return;
      }
      const refreshed = await refreshSession();
      if (!active || store.getState().auth.token !== token) return;
      if (refreshed.status === 'invalid') expire(token);
      else if (refreshed.status === 'unavailable') timer = setTimeout(restore, REFRESH_RETRY_MS);
    };
    void restore();
    return () => { active = false; clearTimeout(timer); };
  }, [dispatch, token, isAuthenticated, expire]);
  return null;
}

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme() ?? 'light';
  const [loaded, fontError] = useFonts({
    SpaceMono: { uri: require('../assets/fonts/SpaceMono-Regular.ttf'), display: FontDisplay.SWAP },
    'Pretendard-SemiBold': { uri: require('../assets/fonts/Pretendard-SemiBold.otf'), display: FontDisplay.SWAP },
    'NotoSerifKR-Regular': { uri: require('../assets/fonts/NotoSerifKR-Regular.ttf'), display: FontDisplay.SWAP },
  });

  useEffect(() => {
    if (Platform.OS === 'web' || loaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [loaded, fontError]);

  useEffect(() => {
    if (fontError) console.warn('Custom fonts could not load; using system fonts.');
  }, [fontError]);

  // Web must remain usable while fonts download. Native keeps its splash
  // until fonts finish, and can continue with system fonts if loading fails.
  if (Platform.OS !== 'web' && !loaded && !fontError) {
    return null;
  }

  const colors = Colors[colorScheme];

  return (
    <Provider store={store}>
      <View style={{ flex: 1, backgroundColor: colors.surface2 }}>
      <AppFrame>
        <SessionRestorer />
        <NotificationListener />
        <WebAlertHost />
        <SignupRefTracker />
        <GuestTrialClaimer />
        <Stack
          screenOptions={{
            // Without a ThemeProvider the navigator paints its light default behind screens, which shows in dark mode.
            contentStyle: { backgroundColor: colors.background },
            headerStyle: {
              backgroundColor: colors.background,
            },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTitleStyle: {
              fontFamily: Typography.section.fontFamily,
              fontSize: Typography.section.fontSize,
            },
          }}
        >
          <Stack.Screen
            name="(tabs)"
            options={{
              headerShown: false,
              title: '',         // ★★★ 이게 있어야 '이전 화면 title = (tabs)' 가 사라짐
              headerBackTitle: '', // 안전하게 back title도 제거
            }}
          />
          <Stack.Screen name="auth/login" options={{ title: '로그인', headerTitle: '' }} />
          <Stack.Screen name="auth/kakao/callback" options={{ title: '카카오 로그인', headerBackVisible: false }} />
          <Stack.Screen name="auth/register" options={{ title: '회원가입', headerTitle: '' }} />
          <Stack.Screen name="ai-books" options={{ headerShown: false }} />
          <Stack.Screen name="reading-keywords" options={{ headerShown: false, title: '요즘 내가 읽는 세계' }} />
          <Stack.Screen name="notifications/index" options={({ navigation }) => ({
            title: '알림',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="feedback" options={({ navigation }) => ({
            title: '의견 보내기',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="privacy" options={({ navigation }) => ({
            title: '개인정보처리방침',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="try" options={({ navigation }) => ({
            title: '가입 없이 해 보기',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="library-import" options={({ navigation }) => ({
            title: '목록 붙여넣기',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="settings/account" options={({ navigation }) => ({
            title: '회원 탈퇴',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="settings/library" options={({ navigation }) => ({
            title: '내 도서관',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen name="operations" options={({ navigation }) => ({
            title: '서비스 운영',
            headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
          })} />
          <Stack.Screen
            name="book/[isbn]"
            options={({ navigation }) => ({
              title: '',
              headerBackTitle: ' ',
              headerLeft: navigation.canGoBack() ? undefined : () => <HomeHeaderButton />,
            })}
          />
          <Stack.Screen name="+not-found" />
        </Stack>
        <NotificationToast />
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      </AppFrame>
      </View>
    </Provider>
  );
}
