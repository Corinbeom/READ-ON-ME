import { Tabs } from 'expo-router';
import MainTabBar from '@/components/navigation/MainTabBar';
import { useWideLayout } from '@/hooks/useWideLayout';

export default function TabLayout() {
  const wide = useWideLayout();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarPosition: wide ? 'top' : 'bottom' }}
      tabBar={(props) => <MainTabBar {...props} wide={wide} />}>
      <Tabs.Screen name="index" options={{ title: '홈' }} />
      <Tabs.Screen name="search" options={{ title: '검색' }} />
      <Tabs.Screen name="my-library" options={{ title: '서재' }} />
    </Tabs>
  );
}
