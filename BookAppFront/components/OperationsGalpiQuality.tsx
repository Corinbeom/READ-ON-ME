import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Badge, Columns, DayBars, HBar, OpsCard, Stat, StatRow, SplitBar, useOps } from '@/components/operations/OpsKit';
import { opsStyles as styles } from '@/components/styles/OpsKit.styles';
import ScreenState from '@/components/ui/ScreenState';
import { operationsApi } from '@/src/services/api';
import { THRESHOLDS, percent, rate, reasonLabel, sourceLabel, type GalpiQuality, type QualityDay } from '@/src/utils/operationsInsights';

const seconds = (value: number | null) => value == null ? '—' : `${(value / 1000).toFixed(1)}초`;
const badDay = (day: QualityDay) => (day.completed > 0 && (rate(day.errors, day.completed) ?? 0) >= THRESHOLDS.errorRateWarning)
  || (day.p95Ms ?? 0) >= THRESHOLDS.p95WarningMs;

/** 갈피 품질 탭: 7일 숫자, 날짜별 결과 막대, 어디서 골랐나, 결과 사유, 결과 없던 질문. */
export default function OperationsGalpiQuality({ revision }: { revision: number }) {
  const { colors, wide, text, muted } = useOps();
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

  const sum = (pick: (day: QualityDay) => number) => quality.days.reduce((total, day) => total + pick(day), 0);
  const completed = sum(day => day.completed);
  const withResults = sum(day => day.withResults);
  const noMatch = sum(day => day.noMatch);
  const errors = sum(day => day.errors);
  const p95 = Math.max(0, ...quality.days.map(day => day.p95Ms ?? 0)) || null;
  const errorHot = completed >= THRESHOLDS.minJobsForRate && (rate(errors, completed) ?? 0) >= THRESHOLDS.errorRateWarning;
  const slow = (p95 ?? 0) >= THRESHOLDS.p95WarningMs;
  const parts = [
    { label: '결과 제공', color: colors.text },
    { label: '결과 없음', color: colors.inkSoft, opacity: 0.45 },
    { label: '오류', color: colors.danger },
  ];
  const maxReason = Math.max(1, ...quality.reasons.map(reason => reason.count));

  const days = (
    <OpsCard title="날짜별 추천" meta="최근 7일 · 막대 위는 그날 P95" testID="operations-quality-days"
      source={['갈피 추천 작업 기록', `회원 추천·체험 고르기가 끝날 때 한 건씩 · 오류율 ${THRESHOLDS.errorRateWarning * 100}% 이상이거나 P95 ${THRESHOLDS.p95WarningMs / 1000}초 이상인 날은 빨간 숫자`]}>
      <DayBars height={150} parts={parts}
        days={quality.days.map(day => ({ date: day.date, flag: badDay(day), values: [day.withResults, day.noMatch, day.errors] }))}
        top={index => quality.days[index].completed ? seconds(quality.days[index].p95Ms) : null} />
    </OpsCard>
  );

  const sources = (
    <OpsCard title="어디서 골랐나" meta="최근 7일" testID="operations-quality-sources"
      source={['갈피 추천 작업 기록', '검수 목록 = 사람이 확인한 책에서 · 대체 = 조건에 맞는 책을 대신 보여 줌']}>
      {quality.sources.length === 0 ? <Text style={[styles.caption, muted]}>완료된 추천이 없어요</Text>
        : quality.sources.map(source => (
          <View key={source.source} style={{ paddingVertical: 4 }}>
            <View style={styles.row}>
              <Text style={[styles.label, text]}>{sourceLabel(source.source)}</Text>
              <Text style={[styles.caption, muted]}>{source.completed}건 · 결과 {percent(source.withResults, source.completed)}</Text>
            </View>
            <SplitBar values={[source.withResults - source.fallback, source.fallback, source.noMatch, source.errors]} parts={[
              { label: '추천', color: colors.text },
              { label: '대체', color: colors.text, opacity: 0.55 },
              { label: '결과 없음', color: colors.inkSoft, opacity: 0.45 },
              { label: '오류', color: colors.danger },
            ]} />
          </View>
        ))}
    </OpsCard>
  );

  const reasons = (
    <OpsCard title="결과 사유" meta="최근 7일 · 많은 순"
      source={['갈피 추천 작업 기록', '갈피가 결과를 낸 방식이나 못 낸 이유']}>
      {quality.reasons.length === 0 ? <Text style={[styles.caption, muted]}>기록된 사유가 없어요</Text>
        : quality.reasons.map(reason => (
          <HBar key={reason.reason} label={reasonLabel(reason.reason)} value={reason.count} max={maxReason} shown={`${reason.count}건`} labelWidth={wide ? 230 : 150} />
        ))}
    </OpsCard>
  );

  const misses = (
    <OpsCard title="결과가 없었던 질문" meta={`최근 7일 · ${quality.misses.length}건`} testID="operations-quality-misses"
      source={['갈피 추천 작업 기록(회원)', '사람들이 찾았지만 고르지 못한 요청 · 검수 목록을 늘릴 때 우선순위로 써요 · 체험 질문은 남기지 않아요']}>
      {quality.misses.length === 0 ? <Text style={[styles.caption, muted]}>최근 7일 동안 없어요</Text>
        : quality.misses.map(miss => (
          <View key={`${miss.createdAt}-${miss.query}`} style={[styles.divider, { borderColor: colors.line, gap: 4 }]}>
            <Text selectable style={[styles.body, text]}>“{miss.query}”</Text>
            <View style={styles.rowStart}>
              <Badge>{sourceLabel(miss.source)}</Badge>
              {miss.reason ? <Badge>{reasonLabel(miss.reason)}</Badge> : null}
              <Text style={[styles.caption, muted]}>{new Date(miss.createdAt).toLocaleString('ko-KR')}</Text>
            </View>
          </View>
        ))}
    </OpsCard>
  );

  return (
    <View style={styles.stack}>
      <StatRow>
        <Stat label="완료 · 7일" value={completed} unit="건" sub={`하루 평균 ${(completed / 7).toFixed(1)}건`} />
        <Stat label="결과 제공률" value={completed ? percent(withResults, completed) : '—'} sub={`${withResults}/${completed}건`} />
        <Stat label="결과 없음" value={noMatch} unit="건" sub={completed ? `전체의 ${percent(noMatch, completed)}` : undefined} />
        <Stat label="오류" value={errors} unit="건" tone={errors ? 'danger' : 'default'}
          sub={errorHot ? `기준 ${THRESHOLDS.errorRateWarning * 100}% 넘음` : completed ? `오류율 ${percent(errors, completed)}` : undefined}
          subTone={errorHot ? 'danger' : 'muted'} />
        <Stat label="가장 느린 날 P95" value={seconds(p95)} tone={slow ? 'danger' : 'default'}
          sub={`기준 ${THRESHOLDS.p95WarningMs / 1000}초`} subTone={slow ? 'danger' : 'muted'} />
      </StatRow>
      {wide ? <Columns>{[days, sources]}</Columns> : <>{days}{sources}</>}
      {wide ? <Columns>{[misses, reasons]}</Columns> : <>{misses}{reasons}</>}
    </View>
  );
}
