import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { THRESHOLDS, barWidth, percent, rate, refLabel, weekLabel, type Growth } from '@/src/utils/operationsInsights';

type Props = { growth: Growth | null; failed: boolean; onRetry: () => void };

export default function OperationsGrowth({ growth, failed, onRetry }: Props) {
  const colors = Colors[useColorScheme() ?? 'light'];
  if (failed) return <ScreenState title="성장 지표를 불러오지 못했어요" action="다시 시도" onAction={onRetry} />;
  if (!growth) return <ScreenState title="성장 지표를 불러오고 있어요" loading />;
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const card = [styles.card, { borderColor: colors.line, backgroundColor: colors.card }];
  const maxSignups = Math.max(0, ...growth.sources.map(source => source.signups));
  const below = (part: number, whole: number, threshold: number) => (rate(part, whole) ?? 1) < threshold;

  return (
    <>
      <View style={card} testID="operations-growth-cohorts">
        <Text accessibilityRole="header" style={[styles.title, text]}>가입 주차별 퍼널</Text>
        <Text style={[styles.note, muted]}>
          활성화 = 서재 5권 이상 + 갈피 추천 1회 이상 · 재방문 = 가입 다음 날부터 7일 안에 다시 사용. 기준 미달은 ▼로 표시해요.
        </Text>
        <View style={[styles.tableRow, styles.tableHead, { borderColor: colors.line }]}>
          <Text style={[styles.caption, muted, styles.colLabel]}>가입 주</Text>
          <Text style={[styles.caption, muted, styles.colNumber]}>가입</Text>
          <Text style={[styles.caption, muted, styles.colWide]}>활성화</Text>
          <Text style={[styles.caption, muted, styles.colWide]}>7일 재방문</Text>
        </View>
        {[...growth.cohorts].reverse().map(cohort => {
          const lowActivation = cohort.signups >= THRESHOLDS.minCohortSignups
            && below(cohort.activated, cohort.signups, THRESHOLDS.activationRate);
          const lowReturn = cohort.complete && cohort.signups >= THRESHOLDS.minCohortSignups
            && below(cohort.returned, cohort.signups, THRESHOLDS.returnRate);
          return (
            <View key={cohort.weekStart} style={styles.tableRow}>
              <Text style={[styles.label, text, styles.colLabel]}>{weekLabel(cohort.weekStart)}</Text>
              <Text style={[styles.label, text, styles.colNumber]}>{cohort.signups}명</Text>
              <Text style={[styles.label, lowActivation ? { color: colors.danger } : text, styles.colWide]}>
                {lowActivation ? '▼ ' : ''}{percent(cohort.activated, cohort.signups)}
                <Text style={[styles.caption, muted]}> ({cohort.activated})</Text>
              </Text>
              <Text style={[styles.label, lowReturn ? { color: colors.danger } : text, styles.colWide]}>
                {!cohort.complete && cohort.signups > 0 ? <Text style={[styles.caption, muted]}>집계 중 · </Text> : null}
                {lowReturn ? '▼ ' : ''}{percent(cohort.returned, cohort.signups)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={card} testID="operations-growth-sources">
        <Text accessibilityRole="header" style={[styles.title, text]}>유입 경로 · 최근 30일</Text>
        <Text style={[styles.note, muted]}>링크의 ?ref= 값 기준. 꼬리표 없이 들어온 가입은 “경로 없음”이에요.</Text>
        {growth.sources.length === 0 ? <Text style={[styles.caption, muted]}>최근 30일 가입이 없어요</Text>
          : growth.sources.map(source => (
            <View key={source.ref} style={styles.tableRow} accessibilityLabel={`${refLabel(source.ref)} 가입 ${source.signups}명, 활성화 ${source.activated}명`}>
              <Text style={[styles.label, text, styles.colLabel]} numberOfLines={1}>{refLabel(source.ref)}</Text>
              <View style={[styles.barTrack, { backgroundColor: colors.line }]}>
                <View style={[styles.bar, { width: barWidth(source.signups, maxSignups), backgroundColor: colors.text }]} />
              </View>
              <Text style={[styles.label, text, styles.colNumber]}>{source.signups}명</Text>
              <Text style={[styles.caption, muted, styles.colNumber]}>활성 {percent(source.activated, source.signups)}</Text>
            </View>
          ))}
      </View>
    </>
  );
}
