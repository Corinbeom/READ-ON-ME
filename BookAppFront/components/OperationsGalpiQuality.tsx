import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { operationsApi } from '@/src/services/api';
import { THRESHOLDS, barWidth, percent, rate, reasonLabel, sourceLabel, type GalpiQuality } from '@/src/utils/operationsInsights';

const seconds = (value: number | null) => value == null ? '—' : `${(value / 1000).toFixed(1)}초`;
const dayLabel = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day}`;
};

export default function OperationsGalpiQuality({ revision }: { revision: number }) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const [quality, setQuality] = useState<GalpiQuality | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void operationsApi.galpiQuality(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setQuality(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, revision]);

  if (failed) return <ScreenState title="갈피 품질을 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />;
  if (!quality) return <ScreenState title="갈피 품질을 불러오고 있어요" loading />;
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const card = [styles.card, { borderColor: colors.line, backgroundColor: colors.card }];
  const maxDay = Math.max(0, ...quality.days.map(day => day.completed));

  return (
    <>
      <View style={card} testID="operations-quality-days">
        <Text accessibilityRole="header" style={[styles.title, text]}>갈피 추천 · 최근 7일</Text>
        <Text style={[styles.note, muted]}>막대는 하루 완료 건수. 오류율 {THRESHOLDS.errorRateWarning * 100}% 이상이거나 P95 {THRESHOLDS.p95WarningMs / 1000}초 이상인 날은 ▼로 표시해요.</Text>
        <View style={[styles.tableRow, styles.tableHead, { borderColor: colors.line }]}>
          <Text style={[styles.caption, muted, { width: 44 }]}>날짜</Text>
          <Text style={[styles.caption, muted, styles.colWide]}>완료</Text>
          <Text style={[styles.caption, muted, styles.colNumber]}>결과 없음</Text>
          <Text style={[styles.caption, muted, styles.colNumber]}>오류</Text>
          <Text style={[styles.caption, muted, styles.colNumber]}>P95</Text>
        </View>
        {quality.days.map(day => {
          const bad = (day.completed > 0 && (rate(day.errors, day.completed) ?? 0) >= THRESHOLDS.errorRateWarning)
            || (day.p95Ms ?? 0) >= THRESHOLDS.p95WarningMs;
          return (
            <View key={day.date} style={styles.tableRow}
              accessibilityLabel={`${dayLabel(day.date)} 완료 ${day.completed}건, 결과 없음 ${day.noMatch}건, 오류 ${day.errors}건, P95 ${seconds(day.p95Ms)}`}>
              <Text style={[styles.label, bad ? { color: colors.danger } : text, { width: 44 }]}>{bad ? '▼' : ''}{dayLabel(day.date)}</Text>
              <View style={[styles.colWide, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                <View style={[styles.barTrack, { backgroundColor: colors.line }]}>
                  <View style={[styles.bar, { width: barWidth(day.completed, maxDay), backgroundColor: colors.text }]} />
                </View>
                <Text style={[styles.label, text, { width: 36, textAlign: 'right' }]}>{day.completed}</Text>
              </View>
              <Text style={[styles.label, text, styles.colNumber]}>{day.noMatch}</Text>
              <Text style={[styles.label, day.errors ? { color: colors.danger } : text, styles.colNumber]}>{day.errors}</Text>
              <Text style={[styles.caption, muted, styles.colNumber]}>{seconds(day.p95Ms)}</Text>
            </View>
          );
        })}
      </View>

      <View style={card} testID="operations-quality-sources">
        <Text accessibilityRole="header" style={[styles.title, text]}>어디서 골랐나 · 최근 7일</Text>
        {quality.sources.length === 0 ? <Text style={[styles.caption, muted]}>완료된 추천이 없어요</Text>
          : <View style={styles.metrics}>
            {quality.sources.map(source => (
              <View key={source.source} style={styles.metric}>
                <Text style={[styles.caption, muted]}>{sourceLabel(source.source)}</Text>
                <Text style={[styles.label, text]}>{source.completed}건 · 결과 제공 {percent(source.withResults, source.completed)}</Text>
                <Text style={[styles.caption, muted]}>대체 {source.fallback} · 결과 없음 {source.noMatch} · 오류 {source.errors}</Text>
              </View>
            ))}
          </View>}
      </View>

      {quality.reasons.length ? (
        <View style={card}>
          <Text accessibilityRole="header" style={[styles.title, text]}>결과 사유 상위</Text>
          {quality.reasons.map(reason => (
            <View key={reason.reason} style={styles.tableRow}>
              <Text style={[styles.label, text, styles.colWide]}>{reasonLabel(reason.reason)}</Text>
              <Text style={[styles.label, text, styles.colNumber]}>{reason.count}건</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={card} testID="operations-quality-misses">
        <Text accessibilityRole="header" style={[styles.title, text]}>결과가 없었던 질문</Text>
        <Text style={[styles.note, muted]}>사람들이 찾았지만 갈피가 고르지 못한 요청이에요. 검수 목록을 늘릴 때 우선순위로 써요.</Text>
        {quality.misses.length === 0 ? <Text style={[styles.caption, muted]}>최근 7일 동안 없어요</Text>
          : quality.misses.map(miss => (
            <View key={`${miss.createdAt}-${miss.query}`} style={[styles.listItem, { borderColor: colors.line }]}>
              <Text style={[styles.body, text]}>“{miss.query}”</Text>
              <Text style={[styles.caption, muted]}>
                {new Date(miss.createdAt).toLocaleString('ko-KR')} · {sourceLabel(miss.source)}{miss.reason ? ` · ${reasonLabel(miss.reason)}` : ''}
              </Text>
            </View>
          ))}
      </View>
    </>
  );
}
