import { isAxiosError } from 'axios';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import AppButton from '@/components/ui/AppButton';
import OperationsAttention from '@/components/OperationsAttention';
import OperationsGalpiQuality from '@/components/OperationsGalpiQuality';
import OperationsGrowth from '@/components/OperationsGrowth';
import OperationsGeneralFeedback from '@/components/OperationsGeneralFeedback';
import OperationsHealth from '@/components/OperationsHealth';
import OperationsOverview from '@/components/OperationsOverview';
import OperationsRecommendationFeedback from '@/components/OperationsRecommendationFeedback';
import OperationsUserOverview from '@/components/OperationsUserOverview';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { Chips } from '@/components/operations/OpsKit';
import { operationsApi, type OperationsSummary } from '@/src/services/api';
import type { RootState } from '@/src/store';
import { Spacing, Typography } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';
import type { Attention, AttentionItem, Growth, OverviewDays } from '@/src/utils/operationsInsights';

type Section = 'overview' | 'feedback' | 'users' | 'growth' | 'galpi-quality' | 'health';
const sections: { value: Section; label: string }[] = [
  { value: 'overview', label: '한눈에' },
  { value: 'growth', label: '성장' },
  { value: 'galpi-quality', label: '갈피 품질' },
  { value: 'feedback', label: '피드백' },
  { value: 'users', label: '유저' },
  { value: 'health', label: '운영 현황' },
];
type FeedbackKind = 'general' | 'recommendation';

export default function OperationsScreen() {
  const { isAuthenticated, isLoading, user } = useSelector((state: RootState) => state.auth);
  const colors = Colors[useColorScheme() ?? 'light'];
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {isLoading ? <ScreenState title="로그인 상태를 확인하고 있어요" loading />
        : isAuthenticated && user ? <OperationsDashboard key={user.id} />
        : <ScreenState title="운영 계정으로 로그인해주세요" action="로그인"
          onAction={() => router.push({ pathname: '/auth/login', params: { returnTo: 'operations' } })} />}
    </View>
  );
}

function OperationsDashboard() {
  const colors = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<OperationsSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [denied, setDenied] = useState(false);
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState<Section>('overview');
  const [feedbackKind, setFeedbackKind] = useState<FeedbackKind>('general');
  const [days, setDays] = useState<OverviewDays>(7);
  const [growth, setGrowth] = useState<Growth | null>(null);
  const [growthFailed, setGrowthFailed] = useState(false);
  const [attention, setAttention] = useState<Attention | null>(null);
  const [attentionFailed, setAttentionFailed] = useState(false);
  const [alerts, setAlerts] = useState<AttentionItem[] | null>(null);
  const [alertsFailed, setAlertsFailed] = useState(false);
  const canLoadFeedback = summary !== null && !denied;

  const refresh = () => {
    setSummaryError('');
    setRevision(value => value + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    void operationsApi.summary(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) {
        setSummary(data);
        setDenied(false);
      }
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (isAxiosError(failure) && failure.response?.status === 403) {
        setSummary(null);
        setDenied(true);
      } else {
        setSummaryError('운영 정보를 불러오지 못했어요.');
      }
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!canLoadFeedback) return;
    const controller = new AbortController();
    setGrowthFailed(false);
    setAttentionFailed(false);
    setAlertsFailed(false);
    void operationsApi.alerts(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setAlerts(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setAlertsFailed(true);
    });
    void operationsApi.growth(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setGrowth(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setGrowthFailed(true);
    });
    void operationsApi.attention(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setAttention(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setAttentionFailed(true);
    });
    return () => controller.abort();
  }, [canLoadFeedback, revision]);

  if (denied) return <ScreenState title="이 계정은 운영 권한이 없어요" action="홈으로 돌아가기" onAction={() => router.replace('/')} />;
  if (!summary) return summaryError
    ? <ScreenState title={summaryError} action="다시 시도" onAction={refresh} />
    : <ScreenState title="운영 정보를 불러오고 있어요" loading />;

  const muted = { color: colors.inkSoft };
  const text = { color: colors.text };

  return (
    <ScrollView style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.xl) }]}>
      <View style={[styles.tabBar, { borderColor: colors.line }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}
          contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {sections.map(item => {
            const on = section === item.value;
            return (
              <Pressable key={item.value} accessibilityRole="tab" accessibilityState={{ selected: on }}
                onPress={() => setSection(item.value)} style={[styles.tab, { borderColor: on ? colors.text : 'transparent' }]}>
                <Text style={[Typography.label, on ? text : muted]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <AppButton title="새로고침" compact variant="ghost" onPress={refresh} />
      </View>
      {section === 'overview' ? null : <OperationsAttention items={alerts} failed={alertsFailed} onRetry={refresh} />}
      {summaryError ? <Text accessibilityRole="alert" style={[Typography.label, { color: colors.danger }]}>{summaryError}</Text> : null}
      {section === 'overview' ? <OperationsOverview revision={revision} days={days} onDays={setDays} alerts={alerts}
        alertsFailed={alertsFailed} attention={attention} growth={growth} onOpen={setSection} onRetry={refresh} />
      : section === 'feedback' ? <>
        <Chips label="피드백 종류" value={feedbackKind} onChange={setFeedbackKind}
          options={[{ value: 'general', label: '일반 피드백' }, { value: 'recommendation', label: '추천 피드백' }]} />
        {feedbackKind === 'recommendation' ? <OperationsRecommendationFeedback revision={revision} />
          : <OperationsGeneralFeedback revision={revision} counts={summary.feedbackCounts} onChanged={refresh} />}
      </>
      : section === 'users' ? <OperationsUserOverview revision={revision} recommendation={summary.recommendation} />
      : section === 'growth' ? <OperationsGrowth growth={growth} failed={growthFailed} onRetry={refresh} revision={revision} />
      : section === 'galpi-quality' ? <OperationsGalpiQuality revision={revision} />
      : <OperationsHealth revision={revision} recommendation={summary.recommendation} attention={attention} attentionFailed={attentionFailed} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.md, gap: Spacing.sm },
  // The tab strip scrolls sideways on a phone instead of wrapping onto a second line.
  tabBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderBottomWidth: 1 },
  tabScroll: { flex: 1, minWidth: 0 },
  tabs: { flexDirection: 'row', gap: Spacing.xxs },
  tab: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 2, marginBottom: -1 },
});
