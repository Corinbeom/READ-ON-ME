import { ArrowDown, ArrowRight } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import OperationsAttention from '@/components/OperationsAttention';
import { overviewStyles as styles } from '@/components/styles/OperationsOverview.styles';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useWideLayout } from '@/hooks/useWideLayout';
import { operationsApi, type OperationsUserOverview } from '@/src/services/api';
import {
  barWidth, delta, latestCompleteCohort, percent, periodLabel, refLabel,
  type Attention, type AttentionItem, type Growth, type Overview, type OverviewDays,
} from '@/src/utils/operationsInsights';

export type OverviewSection = 'growth' | 'galpi-quality' | 'feedback' | 'users' | 'health';

type Props = {
  revision: number;
  days: OverviewDays;
  onDays: (days: OverviewDays) => void;
  alerts: AttentionItem[] | null;
  alertsFailed: boolean;
  attention: Attention | null;
  growth: Growth | null;
  onOpen: (section: OverviewSection) => void;
  onRetry: () => void;
};

const PERIODS: OverviewDays[] = [1, 7, 30];
const dayLabel = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day}`;
};

/** 운영 첫 화면: 체험 → 가입 → 활성화 → 재방문 흐름과, 숫자마다 어디에 쌓인 데이터인지. */
export default function OperationsOverview(props: Props) {
  const { revision, days, onDays, alerts, alertsFailed, attention, growth, onOpen, onRetry } = props;
  const colors = Colors[useColorScheme() ?? 'light'];
  const wide = useWideLayout();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<OperationsUserOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setOverview(null);
    void operationsApi.overview(days, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setOverview(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, days, revision]);

  useEffect(() => {
    const controller = new AbortController();
    void operationsApi.users(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setUsers(data.data);
    }).catch(() => {});
    return () => controller.abort();
  }, [revision]);

  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const cardStyle = { borderColor: colors.line, backgroundColor: colors.card };
  const toneColor = { up: colors.success, down: colors.danger, flat: colors.inkSoft } as const;

  const periods = (
    <View style={styles.periods} accessibilityRole="radiogroup" accessibilityLabel="기간">
      {PERIODS.map(value => {
        const on = value === days;
        return (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onDays(value)}
            style={[styles.period, { borderColor: on ? colors.text : colors.line, backgroundColor: colors.card }]}>
            <Text style={[styles.periodText, on ? text : muted]}>{periodLabel[value]}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const source = (title: string, detail: string) => (
    <View style={[styles.source, { borderColor: colors.line }]}>
      <Text style={[styles.sourceTitle, muted]}>{title}</Text>
      <Text style={[styles.sourceText, { color: colors.inkSoft, opacity: 0.8 }]}>{detail}</Text>
    </View>
  );

  const more = (label: string, section: OverviewSection) => (
    <Pressable accessibilityRole="link" onPress={() => onOpen(section)} style={styles.more}>
      <Text style={[styles.moreText, muted]}>{label}</Text>
    </Pressable>
  );

  const hbar = (label: string, value: number, max: number, shown = String(value)) => (
    <View style={styles.hbar} key={label} accessibilityLabel={`${label} ${shown}`}>
      <Text style={[styles.hbarLabel, value ? text : muted]} numberOfLines={1}>{label}</Text>
      <View style={[styles.hbarTrack, { backgroundColor: colors.line }]}>
        <View style={[styles.hbarFill, { width: barWidth(value, max), backgroundColor: colors.text }]} />
      </View>
      <Text style={[styles.hbarValue, value ? text : muted]}>{shown}</Text>
    </View>
  );

  if (failed) return <ScreenState title="한눈에 보기를 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />;

  const header = (
    <View style={styles.headRow}>
      <View style={styles.headText}>
        <Text accessibilityRole="header" style={[styles.heading, text]}>사람이 지나간 길 · {periodLabel[days]}</Text>
        <Text style={[styles.lead, muted]}>
          사람이 단계를 따라 흘러가요. 화살표의 숫자는 앞 단계에서 다음 단계로 넘어간 비율이고, 카드 점선 아래는 그 숫자가 쌓이는 곳이에요.
        </Text>
      </View>
      {periods}
    </View>
  );
  if (!overview) return <View style={styles.root}>{header}<ScreenState title="숫자를 모으고 있어요" loading /></View>;

  const o = overview;
  const stage = (step: string, label: string, value: number | null, unit: string, body: ReactNode, sourceNode: ReactNode,
    spark?: number[]) => (
    <View style={[styles.card, cardStyle, wide && styles.stageWide]} accessibilityLabel={`${label} ${value ?? '집계 중'}${value === null ? '' : unit}`}>
      <View style={wide ? undefined : styles.stageTop}>
        <View style={styles.stageNames}>
          <Text style={[styles.step, muted]}>{step}</Text>
          <Text style={[styles.label, text]}>{label}</Text>
        </View>
        <View style={styles.numberRow}>
          <Text style={[styles.number, !wide && styles.numberNarrow, value ? text : muted]}>{value ?? '—'}</Text>
          {value === null ? null : <Text style={[styles.unit, muted]}>{unit}</Text>}
        </View>
      </View>
      {body}
      {wide && spark && spark.length > 1 ? (
        <View style={styles.spark} aria-hidden>
          {spark.map((count, index) => (
            <View key={index} style={[styles.sparkBar, { height: barWidth(count, Math.max(...spark)), backgroundColor: count ? colors.text : colors.line }]} />
          ))}
        </View>
      ) : null}
      {sourceNode}
    </View>
  );
  const arrow = (rate: string, caption: string) => (
    <View style={wide ? styles.arrowWide : styles.arrowNarrow} aria-hidden>
      <Text style={[styles.arrowRate, text]}>{rate}</Text>
      {wide ? <ArrowRight size={18} color={colors.inkSoft} /> : <ArrowDown size={18} color={colors.inkSoft} />}
      <Text style={[styles.arrowText, muted]}>{caption}</Text>
    </View>
  );
  const deltaLine = (pair: Overview['signups'], unit: string) => {
    const change = delta(pair, days, unit);
    return <Text style={[styles.delta, { color: toneColor[change.tone] }]}>{change.text}</Text>;
  };

  const lastCohort = growth ? latestCompleteCohort(growth.cohorts) : null;
  const returnReady = o.returnEligible > 0;
  const flow = (
    <View style={wide ? styles.flowWide : styles.flowNarrow} testID="operations-overview-flow">
      {stage('1 · 체험', '대출 확인', o.trialBorrowable.now, '회', deltaLine(o.trialBorrowable, '회'),
        source('가입 없이 해 보기 횟수', '하루 단위 · 12/10부터 · 목록·도서관은 안 남겨요'),
        o.trialDays.map(day => day.borrowable))}
      {arrow(percent(o.trialPick.now, o.trialBorrowable.now), '골라 받음')}
      {stage('2 · 체험', '갈피 고르기', o.trialPick.now, '회', deltaLine(o.trialPick, '회'),
        source('가입 없이 해 보기 횟수', '하루 단위 · 상황 문장과 결과는 안 남겨요'),
        o.trialDays.map(day => day.pick))}
      {arrow(`${o.signupsViaTrial}명`, '체험 거쳐')}
      {stage('3', '가입', o.signups.now, '명', <>
        {deltaLine(o.signups, '명')}
        <Text style={[styles.extra, muted]}>체험 거쳐 {o.signupsViaTrial} · 바로 가입 {o.signups.now - o.signupsViaTrial}</Text>
      </>, source('회원 · 체험 목록 옮김 기록', '체험 거쳐 = 가입 하루 안에 체험 목록을 서재로 옮김 · 운영자 제외'))}
      {arrow(percent(o.activated, o.signups.now), '활성화')}
      {stage('4', '활성화', o.activated, '명',
        <Text style={[styles.extra, muted]}>서재 5권 이상 + 갈피 1회 이상</Text>,
        source('서재 · 갈피 추천 기록', '이 기간에 가입한 사람 중에서 셈'))}
      {arrow(returnReady ? percent(o.returned, o.returnEligible) : '—', returnReady ? '재방문' : '집계 중')}
      {stage('5', '7일 재방문', returnReady ? o.returned : null, '명', returnReady
        ? <Text style={[styles.extra, muted]}>7일이 지난 {o.returnEligible}명 중</Text>
        : <>
          <Text style={[styles.extra, muted]}>가입 다음 날부터 7일이 지나야 셀 수 있어요</Text>
          {lastCohort ? <Text style={[styles.extra, muted]}>지난 주차: {lastCohort.returned}/{lastCohort.signups}명</Text> : null}
        </>,
        source('로그인 유지 · 갈피 요청 기록', '가입 다음 날부터 7일 안에 다시 쓰면 재방문'))}
    </View>
  );

  const maxGalpi = Math.max(1, ...o.galpiDays.map(day => day.completed));
  const galpi = (
    <View style={[styles.card, cardStyle]} testID="operations-overview-galpi">
      <View style={styles.cardHead}>
        <Text style={[styles.label, text]}>갈피 추천</Text>
        <Text style={[styles.lead, muted]}>{periodLabel[days]} · 회원 요청</Text>
      </View>
      <View style={styles.numberRow}>
        <Text style={[styles.number, !wide && styles.numberNarrow, o.galpiCompleted.now ? text : muted]}>
          {percent(o.galpiWithResults.now, o.galpiCompleted.now)}
        </Text>
        <Text style={[styles.unit, muted]}> 결과 제공</Text>
      </View>
      <Text style={[styles.extra, muted]}>
        {o.galpiCompleted.now}건 중 {o.galpiWithResults.now}건 · 결과 없음 {o.galpiNoMatch} · 오류 {o.galpiErrors}
        {o.galpiP95Ms === null ? '' : ` · P95 ${(o.galpiP95Ms / 1000).toFixed(1)}초`}
      </Text>
      {deltaLine(o.galpiCompleted, '건')}
      {o.galpiDays.length > 1 ? (
        <>
          <View style={styles.bars} accessibilityLabel={`${periodLabel[days]} 날짜별 갈피 추천`}>
            {o.galpiDays.map(day => {
              const scale = (count: number) => `${(count / maxGalpi) * 82}%` as const;
              return (
                <View key={day.date} style={[styles.barCol, { height: '100%', justifyContent: 'flex-end' }]}
                  accessibilityLabel={`${dayLabel(day.date)} 결과 제공 ${day.withResults}, 결과 없음 ${day.noMatch}, 오류 ${day.errors}`}>
                  <View style={[styles.stack, { flex: 1, justifyContent: 'flex-start' }]}>
                    {day.withResults ? <View style={[styles.stackPart, { height: scale(day.withResults), backgroundColor: colors.text }]} /> : null}
                    {day.noMatch ? <View style={[styles.stackPart, { height: scale(day.noMatch), backgroundColor: colors.inkSoft, opacity: 0.45 }]} /> : null}
                    {day.errors ? <View style={[styles.stackPart, { height: scale(day.errors), backgroundColor: colors.danger }]} /> : null}
                  </View>
                  {o.galpiDays.length <= 14 ? <Text style={[styles.barDate, day.completed ? muted : { color: colors.line }]}>{dayLabel(day.date)}</Text> : null}
                </View>
              );
            })}
          </View>
          <View style={styles.legend}>
            {[['결과 제공', colors.text, 1], ['결과 없음', colors.inkSoft, 0.45], ['오류', colors.danger, 1]].map(([label, color, opacity]) => (
              <View key={label as string} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: color as string, opacity: opacity as number }]} />
                <Text style={[styles.lead, muted]}>{label as string}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      {source('갈피 추천 기록', '요청마다 한 줄(질문·결과·응답 시간) · 체험 고르기는 여기 안 들어가요')}
      {more('결과 없던 질문 보기', 'galpi-quality')}
    </View>
  );

  const alertsCard = (
    <View style={[styles.card, cardStyle]} testID="operations-overview-alerts">
      <View style={styles.cardHead}>
        <Text style={[styles.label, text]}>대출 알림</Text>
        <Text style={[styles.lead, muted]}>최근 7일 · 다시 찾게 하는 고리</Text>
      </View>
      {attention ? (
        <>
          <View style={styles.trio}>
            {[['지켜보는 책', attention.waitingWatches, '권'], ['보낸 알림', attention.libraryAlertsLastWeek, '건'],
              ['열어 봄', attention.libraryAlertsOpenedLastWeek, '건']].map(([label, value, unit]) => (
              <View key={label as string} style={styles.trioItem}>
                <Text style={[styles.lead, muted]}>{label as string}</Text>
                <View style={styles.numberRow}>
                  <Text style={[styles.number, styles.numberNarrow, value ? text : muted]}>{value as number}</Text>
                  <Text style={[styles.unit, muted]}>{unit as string}</Text>
                </View>
              </View>
            ))}
          </View>
          {hbar('푸시 켠 회원', attention.pushUsers, users?.totalUsers ?? attention.pushUsers, `${attention.pushUsers}명`)}
          {attention.naruCallsToday === null ? null
            : hbar('정보나루 한도', attention.naruCallsToday, attention.naruDailyLimit, percent(attention.naruCallsToday, attention.naruDailyLimit))}
        </>
      ) : <Text style={[styles.lead, muted]}>불러오고 있어요</Text>}
      {source('대출 감시 · 알림 발송 기록', '매일 아침 전날 기준 대출 여부로 확인 · 정보나루는 하루 25,000회')}
      {more('운영 현황 보기', 'health')}
    </View>
  );

  const maxSource = Math.max(0, ...(growth?.sources ?? []).map(item => item.signups));
  const sourcesCard = (
    <View style={[styles.card, cardStyle]} testID="operations-overview-sources">
      <View style={styles.cardHead}>
        <Text style={[styles.label, text]}>어디서 왔나</Text>
        <Text style={[styles.lead, muted]}>최근 30일 가입</Text>
      </View>
      {!growth ? <Text style={[styles.lead, muted]}>불러오고 있어요</Text>
        : growth.sources.length === 0 ? <Text style={[styles.lead, muted]}>최근 30일 가입이 없어요</Text>
        : growth.sources.slice(0, 6).map(item => hbar(refLabel(item.ref), item.signups, maxSource))}
      {source('가입 경로(?ref=)', '가입한 사람만 · 체험만 하고 떠난 사람은 경로를 몰라요')}
      {more('성장 탭 보기', 'growth')}
    </View>
  );

  const usersCard = (
    <View style={[styles.card, cardStyle]} testID="operations-overview-users">
      <Text style={[styles.label, text]}>회원</Text>
      {users ? (
        <>
          <View style={styles.numberRow}>
            <Text style={[styles.number, !wide && styles.numberNarrow, text]}>{users.totalUsers}</Text>
            <Text style={[styles.unit, muted]}>명</Text>
          </View>
          {hbar('오늘 접속', users.activeToday, users.totalUsers)}
          {hbar('7일 접속', users.activeLastSevenDays, users.totalUsers)}
          {hbar('30일 접속', users.activeLastThirtyDays, users.totalUsers)}
        </>
      ) : <Text style={[styles.lead, muted]}>불러오고 있어요</Text>}
      {source('마지막 접속 기록', '하루 한 번 · 한국 날짜 기준')}
      {more('유저 현황 보기', 'users')}
    </View>
  );

  return (
    <View style={styles.root}>
      {header}
      {flow}
      <View style={wide ? styles.gridWide : styles.gridNarrow}>
        <View style={wide ? styles.cell : undefined}>{galpi}</View>
        <View style={wide ? styles.cell : undefined}>{alertsCard}</View>
      </View>
      <View style={wide ? styles.gridWide : styles.gridNarrow}>
        <View style={wide ? styles.cellWider : undefined}>
          <OperationsAttention items={alerts} failed={alertsFailed} onRetry={onRetry} />
        </View>
        <View style={wide ? styles.cell : undefined}>{sourcesCard}</View>
        <View style={wide ? styles.cell : undefined}>{usersCard}</View>
      </View>
    </View>
  );
}
