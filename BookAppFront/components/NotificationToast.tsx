import { router, type Href } from 'expo-router';
import { BellRing, X } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { getNotificationToastStyles } from '@/components/styles/NotificationToast.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import type { AppDispatch, RootState } from '@/src/store';
import { dismissToast, markNotificationAsRead } from '@/src/store/notificationSlice';
import { TOAST_DURATION_MS } from '@/src/utils/notificationToast';

/** 앱을 쓰는 중에 온 알림을 화면 위에 잠깐 보여준다. 알림 자체는 알림함에 이미 들어가 있다. */
export default function NotificationToast() {
  const dispatch = useDispatch<AppDispatch>();
  const toast = useSelector((state: RootState) => state.notifications.toast);
  const theme = useColorScheme() ?? 'light';
  const styles = getNotificationToastStyles(theme);
  const insets = useSafeAreaInsets();
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!toast) return;
    shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const timer = setTimeout(() => dispatch(dismissToast(toast.id)), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [dispatch, shown, toast]);

  if (!toast) return null;
  const open = () => {
    dispatch(dismissToast(toast.id));
    void dispatch(markNotificationAsRead(toast.id));
    router.push(toast.target as Href);
  };

  return (
    <Animated.View pointerEvents="box-none" style={[styles.host, { top: insets.top + 8, opacity: shown,
      transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] }]}>
      <View style={styles.toast} role="status" testID="notification-toast">
        <Pressable style={styles.body} onPress={open}
          accessibilityRole="button" accessibilityLabel={`${toast.title}. ${toast.message}. 열기`}>
          <View style={styles.icon}>
            <BellRing size={16} color={Colors[theme].success} aria-hidden />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>{toast.title}</Text>
            <Text style={styles.message} numberOfLines={2}>{toast.message}</Text>
          </View>
        </Pressable>
        <Pressable style={styles.close} onPress={() => dispatch(dismissToast(toast.id))} accessibilityRole="button" accessibilityLabel="알림 닫기">
          <X size={18} color={Colors[theme].inkSoft} aria-hidden />
        </Pressable>
      </View>
    </Animated.View>
  );
}
