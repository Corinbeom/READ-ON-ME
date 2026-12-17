import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Columns, DayBars, HBar, OpsCard, Stat, StatRow, useOps } from '@/components/operations/OpsKit';
import { opsStyles as styles } from '@/components/styles/OpsKit.styles';
import ScreenState from '@/components/ui/ScreenState';
import { operationsApi } from '@/src/services/api';
import {
  latestCompleteCohort, percent, rate, refLabel, THRESHOLDS, trialEventSummary, trialEventTime, weekLabel,
  type Growth, type GuestTrialInsights,
} from '@/src/utils/operationsInsights';

type Props = { growth: Growth | null; failed: boolean; onRetry: () => void; revision: number };

/** 성장 탭: 가입 주차별 퍼널, 유입 경로, 가입 없이 해 보기. 위에 큰 숫자, 아래에 근거 표. */
export default function OperationsGrowth({ growth, failed, onRetry, revision }: Props) {
  const { colors, wide, text, muted } = useOps();
  const [trial, setTrial] = useState<GuestTrialInsights | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void operationsApi.guestTrial(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setTrial(data.data);
    }).catch(() => {});
    return () => controller.abort();
  }, [revision]);

  if (failed) return <ScreenState title="성장 지표를 불러오지 못했어요" action="다시 시도" onAction={onRetry} />;
  if (!growth) return <ScreenState title="성장 지표를 불러오고 있어요" loading />;

  const recent = growth.cohorts.slice(-4);
  const signups = recent.reduce((sum, cohort) => sum + cohort.signups, 0);
  const activated = recent.reduce((sum, cohort) => sum + cohort.activated, 0);
  const last = latestCompleteCohort(growth.cohorts);
  const lowActivation = signups >= THRESHOLDS.minCohortSignups && (rate(activated, signups) ?? 1) < THRESHOLDS.activationRate;
  const lowReturn = !!last && last.signups >= THRESHOLDS.minCohortSignups
    && (rate(last.returned, last.signups) ?? 1) < THRESHOLDS.returnRate;
  const maxWeek = Math.max(1, ...growth.cohorts.map(cohort => cohort.signups));
  const maxSource = Math.max(1, ...growth.sources.map(source => source.signups));
  const trialTotal = trial?.days.reduce((sum, day) => ({ b: sum.b + day.borrowable, p: sum.p + day.pick }), { b: 0, p: 0 });

  const cohorts = (
    <OpsCard title="가입 주차별 퍼널" meta="최근 8주 · 최신 주가 위" testID="operations-growth-cohorts"
      source={['회원 · 서재 · 갈피 추천 · 로그인 유지 기록', `활성화 = 서재 5권 이상 + 갈피 1회 이상 · 재방문 = 가입 다음 날부터 7일 안에 다시 사용 · 기준 활성화 ${THRESHOLDS.activationRate * 100}%, 재방문 ${THRESHOLDS.returnRate * 100}%`]}>
      <View style={[styles.rowStart, { marginTop: 4 }]}>
        <Text style={[styles.caption, muted, { width: 64 }]}>가입 주</Text>
        <Text style={[styles.caption, muted, { flex: 1.2 }]}>가입</Text>
        <Text style={[styles.caption, muted, { flex: wide ? 1 : 0.7, textAlign: wide ? 'left' : 'right' }]}>활성화</Text>
        <Text style={[styles.caption, muted, { flex: wide ? 1 : 0.7, textAlign: wide ? 'left' : 'right' }]}>7일 재방문</Text>
      </View>
      {[...growth.cohorts].reverse().map(cohort => {
        const enough = cohort.signups >= THRESHOLDS.minCohortSignups;
        const act = rate(cohort.activated, cohort.signups);
        const ret = rate(cohort.returned, cohort.signups);
        const actLow = enough && (act ?? 1) < THRESHOLDS.activationRate;
        const retLow = cohort.complete && enough && (ret ?? 1) < THRESHOLDS.returnRate;
        const bar = (value: number | null, low: boolean, pending = false) => (
          <View style={{ flex: wide ? 1 : 0.7, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
            {wide ? <View style={[styles.hbarTrack, { backgroundColor: colors.line }]}>
              {value ? <View style={[styles.hbarFill, { width: `${Math.round(value * 100)}%`, borderRadius: 4,
                backgroundColor: low ? colors.danger : colors.text, opacity: pending ? 0.4 : 1 }]} /> : null}
            </View> : null}
            <Text style={[styles.caption, { minWidth: 52, textAlign: 'right', color: low ? colors.danger : value ? colors.text : colors.inkSoft }]}>
              {pending ? '집계 중' : `${low ? '▼ ' : ''}${value === null ? '—' : `${Math.round(value * 100)}%`}`}
            </Text>
          </View>
        );
        return (
          <View key={cohort.weekStart} style={[styles.rowStart, { flexWrap: 'nowrap', minHeight: 28 }]}
            accessibilityLabel={`${weekLabel(cohort.weekStart)} 가입 ${cohort.signups}명, 활성화 ${percent(cohort.activated, cohort.signups)}, 재방문 ${cohort.complete ? percent(cohort.returned, cohort.signups) : '집계 중'}`}>
            <Text style={[styles.label, text, { width: 64 }]}>{weekLabel(cohort.weekStart)}</Text>
            <View style={{ flex: 1.2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.hbarTrack, { backgroundColor: colors.line }]}>
                {cohort.signups ? <View style={[styles.hbarFill, { width: `${(cohort.signups / maxWeek) * 100}%`, borderRadius: 4, backgroundColor: colors.text }]} /> : null}
              </View>
              <Text style={[styles.label, { minWidth: 32, textAlign: 'right', color: cohort.signups ? colors.text : colors.inkSoft }]}>{cohort.signups}명</Text>
            </View>
            {bar(cohort.signups ? act : null, actLow)}
            {bar(cohort.signups ? ret : null, retLow, !cohort.complete && cohort.signups > 0)}
          </View>
        );
      })}
    </OpsCard>
  );

  const sources = (
    <OpsCard title="어디서 왔나" meta="최근 30일 가입 · 활성 비율" testID="operations-growth-sources"
      source={['가입 경로(?ref=)', '가입한 사람만 · 꼬리표 없이 들어온 가입은 “경로 없음” · 체험만 하고 떠난 사람은 몰라요']}>
      {growth.sources.length === 0 ? <Text style={[styles.caption, muted]}>최근 30일 가입이 없어요</Text>
        : growth.sources.map(source => (
          <HBar key={source.ref} label={refLabel(source.ref)} value={source.signups} max={maxSource}
            shown={`${source.signups}명 · 활성 ${percent(source.activated, source.signups)}`} valueWidth={110} />
        ))}
    </OpsCard>
  );

  const trialSources = trial?.sources ?? [];
  const untaggedTrials = Math.max(0, (trialTotal?.b ?? 0) - trialSources.reduce((sum, source) => sum + source.borrowable, 0));
  const maxTrialSource = Math.max(1, untaggedTrials, ...trialSources.map(source => source.borrowable));
  const trialCard = (
    <OpsCard title="가입 없이 해 보기" meta="최근 14일" testID="operations-guest-trial"
      source={['가입 없이 해 보기 횟수 · 체험 목록 옮김 기록', '하루 단위 · 12/10부터 · 링크별은 ?ref= 꼬리표로 온 체험만 · 그 집계를 시작하기 전 체험은 꼬리표 없음에 들어가요 · 도서관·목록·상황 문장은 안 남겨요']}>
      {!trial || !trialTotal ? <Text style={[styles.caption, muted]}>불러오고 있어요</Text> : (
        <>
          <Text style={[styles.caption, muted]}>대출 확인 {trialTotal.b}회 · 갈피 고르기 {trialTotal.p}회</Text>
          <DayBars height={110} parts={[
            { label: '갈피까지 해 봄', color: colors.text },
            { label: '대출 확인만', color: colors.inkSoft, opacity: 0.45 },
          ]} days={trial.days.map(day => ({ date: day.date, values: [Math.min(day.pick, day.borrowable), Math.max(0, day.borrowable - day.pick)] }))} />
          <Text style={[styles.caption, muted]}>링크별 대출 확인</Text>
          {trialSources.map(source => (
            <HBar key={source.ref} label={source.ref} value={source.borrowable} max={maxTrialSource}
              shown={`${source.borrowable}회 · 갈피 ${source.pick}회`} />
          ))}
          <HBar label="꼬리표 없음" value={untaggedTrials} max={maxTrialSource} shown={`${untaggedTrials}회`} />
        </>
      )}
    </OpsCard>
  );

  const events = trial?.events ?? [];
  const recentTrials = (
    <OpsCard title="최근 체험" meta="최근 것부터 · 최대 50건" testID="operations-guest-trial-events"
      source={['체험 한 번마다 남긴 단계별 숫자', '12/17부터 · 30일 지나면 지워요 · 도서관·목록·책 제목·상황 문장·IP는 안 남겨요 · 운영자가 직접 해 본 체험도 섞여 있어요']}>
      {!trial ? <Text style={[styles.caption, muted]}>불러오고 있어요</Text>
        : events.length === 0 ? <Text style={[styles.caption, muted]}>아직 기록된 체험이 없어요</Text>
          : events.map((event, index) => (
            <View key={`${event.createdAt}-${index}`} style={[styles.rowStart, wide
              ? { flexWrap: 'nowrap', minHeight: 28, gap: 8 }
              : { flexWrap: 'wrap', columnGap: 8, rowGap: 2, paddingVertical: 8,
                borderTopWidth: index ? 1 : 0, borderColor: colors.line }]}
              accessibilityLabel={`${trialEventTime(event.createdAt)} ${event.ref ?? '꼬리표 없음'} ${trialEventSummary(event)}`}>
              <Text style={[styles.label, text, { width: 84 }]}>{trialEventTime(event.createdAt)}</Text>
              <Text style={[styles.caption, event.ref ? text : muted, { width: 84 }]} numberOfLines={1}>{event.ref ?? '꼬리표 없음'}</Text>
              <Text style={[styles.caption, { flex: 1, minWidth: 200,
                color: event.step === 'pick' && !event.picked ? colors.danger : colors.text }]}>{trialEventSummary(event)}</Text>
            </View>
          ))}
    </OpsCard>
  );

  return (
    <View style={styles.stack}>
      <StatRow>
        <Stat label="가입 · 최근 4주" value={signups} unit="명" sub={`이번 주 ${growth.cohorts.at(-1)?.signups ?? 0}명`} />
        <Stat label="활성화 · 최근 4주" value={signups ? percent(activated, signups) : '—'} tone={lowActivation ? 'danger' : 'default'}
          sub={`${activated}/${signups}명 · 기준 ${THRESHOLDS.activationRate * 100}%`} subTone={lowActivation ? 'danger' : 'muted'} />
        <Stat label="7일 재방문 · 지난 주차" value={last && last.signups ? percent(last.returned, last.signups) : '—'}
          tone={lowReturn ? 'danger' : 'default'} sub={last ? `${weekLabel(last.weekStart)} ${last.returned}/${last.signups}명` : '아직 다 지난 주차가 없어요'}
          subTone={lowReturn ? 'danger' : 'muted'} />
        <Stat label="체험 뒤 가입 · 30일" value={trial ? trial.newSignups : null} unit="명"
          sub={trial ? `기존 계정으로 옮김 ${trial.existingMembers}명` : undefined} />
      </StatRow>
      {cohorts}
      {wide ? <Columns>{[sources, trialCard]}</Columns> : <>{sources}{trialCard}</>}
      {recentTrials}
    </View>
  );
}
