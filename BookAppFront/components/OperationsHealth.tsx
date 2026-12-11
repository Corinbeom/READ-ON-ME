import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import OperationsAlertDevice from '@/components/OperationsAlertDevice';
import { Columns, HBar, OpsCard, SplitBar, Stat, StatRow, useOps } from '@/components/operations/OpsKit';
import { opsStyles as styles } from '@/components/styles/OpsKit.styles';
import AppButton from '@/components/ui/AppButton';
import type { OperationsSummary } from '@/src/services/api';
import { THRESHOLDS, percent, type Attention } from '@/src/utils/operationsInsights';

const uptimeUrl = 'https://github.com/Corinbeom/READ-ON-ME/actions/workflows/public-uptime.yml';
const uptimeApi = 'https://api.github.com/repos/Corinbeom/READ-ON-ME/actions/workflows/public-uptime.yml/runs?branch=main&status=completed&per_page=15';
type UptimeRun = { display_title: string; conclusion: string; run_started_at: string; event: string };

const number = new Intl.NumberFormat('ko-KR');
// 한도 대비 아주 적게 쓴 날도 0%로 보이지 않게 한다.
const usage = (calls: number, limit: number) => calls > 0 && calls / limit < 0.01 ? '1% 미만' : percent(calls, limit);
const seconds = (value: number | null) => value == null ? '—' : `${(value / 1000).toFixed(1)}초`;

type Props = { revision: number; recommendation: OperationsSummary['recommendation']; attention: Attention | null; attentionFailed: boolean };

/** 운영 현황 탭: 서비스가 지금 돌아가는지(점검·응답·한도)와 대출 알림이 나가고 있는지. */
export default function OperationsHealth({ revision, recommendation: rec, attention, attentionFailed }: Props) {
  const { colors, wide, muted } = useOps();
  const [uptime, setUptime] = useState<UptimeRun | null>();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(uptimeApi, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Uptime is unavailable');
      const { workflow_runs }: { workflow_runs: UptimeRun[] } = await response.json();
      if (!controller.signal.aborted) setUptime(workflow_runs.find(run => run.display_title === 'Public uptime') ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setUptime(null);
    });
    return () => controller.abort();
  }, [revision]);

  const up = uptime ? uptime.conclusion === 'success' : null;
  const calls = attention?.naruCallsToday ?? null;
  const limit = attention?.naruDailyLimit ?? 1;
  const used = calls == null ? null : calls / Math.max(1, limit);
  const naruHot = used != null && used >= THRESHOLDS.naruWarning;
  const slow = (rec.p95TotalMs ?? 0) >= THRESHOLDS.p95WarningMs;

  const galpi = (
    <OpsCard title="갈피 추천 · 최근 24시간" meta={`${rec.completedJobs}건 완료`} testID="operations-health-galpi"
      source={['갈피 추천 작업 기록', '회원 추천 기준 · 날짜별 흐름은 갈피 품질 탭에']}>
      <SplitBar values={[rec.withResults - rec.fallbackResults, rec.fallbackResults, rec.noMatch, rec.errors]} parts={[
        { label: '추천', color: colors.text },
        { label: '대체', color: colors.text, opacity: 0.55 },
        { label: '결과 없음', color: colors.inkSoft, opacity: 0.45 },
        { label: '오류', color: colors.danger },
      ]} />
      <View style={[styles.row, { marginTop: 8 }]}>
        <Text style={[styles.caption, muted]}>응답 P50 {seconds(rec.p50TotalMs)}</Text>
        <Text style={[styles.caption, slow ? { color: colors.danger } : muted]}>P95 {seconds(rec.p95TotalMs)} · 기준 {THRESHOLDS.p95WarningMs / 1000}초</Text>
      </View>
    </OpsCard>
  );

  const limits = (
    <OpsCard title="외부 한도 · 오늘" testID="operations-limits"
      source={['정보나루 호출 수', '한국 시간 자정에 다시 셉니다 · 넘으면 그날 소장·대출 표시와 대출 알림 점검이 멈춰요 · Gemini는 서버가 따로 세지 않아요']}>
      {attentionFailed ? <Text style={[styles.label, { color: colors.danger }]}>외부 한도를 불러오지 못했어요</Text>
        : !attention ? <Text style={[styles.caption, muted]}>불러오고 있어요</Text> : (
          <HBar label="도서관 정보나루" value={calls ?? 0} max={limit} tone={naruHot ? 'danger' : 'default'}
            shown={calls == null ? '확인 불가' : `${number.format(calls)} / ${number.format(limit)}`} />
        )}
    </OpsCard>
  );

  const alerts = (
    <OpsCard title="대출 알림 · 최근 7일" testID="operations-library-alerts"
      source={['대출 알림 감시 · 보낸 알림 · 푸시 구독', '매일 아침 8시 점검 · 빌릴 수 있게 된 책만 보내요 · “푸시로 연 알림”은 알림을 눌러 들어온 경우']}>
      {attentionFailed ? <Text style={[styles.label, { color: colors.danger }]}>대출 알림 지표를 불러오지 못했어요</Text>
        : !attention ? <Text style={[styles.caption, muted]}>불러오고 있어요</Text> : (
          <>
            <HBar label="기다리는 감시" value={attention.waitingWatches} max={Math.max(attention.waitingWatches, 1)} shown={`${attention.waitingWatches}권`} valueWidth={76} />
            <HBar label="보낸 알림" value={attention.libraryAlertsLastWeek} max={Math.max(attention.waitingWatches, attention.libraryAlertsLastWeek, 1)}
              shown={`${attention.libraryAlertsLastWeek}건`} valueWidth={76} />
            <HBar label="푸시로 연 알림" value={attention.libraryAlertsOpenedLastWeek} max={Math.max(attention.libraryAlertsLastWeek, 1)}
              shown={`${attention.libraryAlertsOpenedLastWeek}건 · ${percent(attention.libraryAlertsOpenedLastWeek, attention.libraryAlertsLastWeek)}`} valueWidth={76} />
            <Text style={[styles.caption, muted, { marginTop: 4 }]}>푸시 받는 회원 {attention.pushUsers}명</Text>
          </>
        )}
    </OpsCard>
  );

  return (
    <View style={styles.stack}>
      <StatRow>
        <Stat label="외부 점검" value={up === null ? (uptime === undefined ? '확인 중' : '—') : up ? '정상' : '실패'}
          tone={up === false ? 'danger' : up ? 'ok' : 'muted'}
          sub={uptime ? `${uptime.event === 'schedule' ? '예약' : '수동'} · ${new Date(uptime.run_started_at).toLocaleString('ko-KR')}` : '최근 점검을 확인할 수 없어요'} />
        <Stat label="갈피 결과 제공 · 24시간" value={rec.completedJobs ? percent(rec.withResults, rec.completedJobs) : '—'}
          sub={`${rec.withResults}/${rec.completedJobs}건 · 오류 ${rec.errors}건`} subTone={rec.errors ? 'danger' : 'muted'} />
        <Stat label="갈피 응답 P95" value={seconds(rec.p95TotalMs)} tone={slow ? 'danger' : 'default'} sub={`P50 ${seconds(rec.p50TotalMs)}`} />
        <Stat label="정보나루 오늘" value={calls == null ? '—' : usage(calls, limit)} tone={naruHot ? 'danger' : 'default'}
          sub={calls == null ? '사용량 확인 불가' : `${number.format(calls)}회 사용`} subTone={naruHot ? 'danger' : 'muted'} />
      </StatRow>
      {wide ? <Columns>{[galpi, limits]}</Columns> : <>{galpi}{limits}</>}
      {wide ? <Columns>{[alerts, <OperationsAlertDevice key="device" />]}</Columns> : <>{alerts}<OperationsAlertDevice /></>}
      <Link href={uptimeUrl} asChild><AppButton title="GitHub 점검 기록 열기" compact variant="ghost" style={{ alignSelf: 'flex-start' }} /></Link>
    </View>
  );
}
