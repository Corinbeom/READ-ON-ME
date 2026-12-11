import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import OperationsUserDetail from '@/components/OperationsUserDetail';
import OperationsUserList from '@/components/OperationsUserList';
import AppButton from '@/components/ui/AppButton';
import ScreenState from '@/components/ui/ScreenState';
import { Columns, HBar, OpsCard, SplitBar, Stat, StatRow, useOps } from '@/components/operations/OpsKit';
import { opsStyles } from '@/components/styles/OpsKit.styles';
import { operationsApi, type OperationsSummary, type OperationsUserOverview as UserOverview } from '@/src/services/api';

const numberFormat = new Intl.NumberFormat('ko-KR');
const count = (value: number, unit: '명' | '권' | '건') => numberFormat.format(value) + unit;
const accounts = (value: number, total: number) =>
  total === 0 ? count(value, '명') : `${count(value, '명')} · ${Math.round(value / total * 100)}%`;

type Props = { revision: number; recommendation: OperationsSummary['recommendation'] };

export default function OperationsUserOverview({ revision, recommendation }: Props) {
  const [overview, setOverview] = useState<UserOverview>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showList, setShowList] = useState(false);
  const [selected, setSelected] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void operationsApi.users(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setOverview(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, revision]);

  return (
    <>
      <AppButton title={selected ? '유저 목록으로' : showList ? '유저 현황으로' : '유저 목록 보기'} variant="secondary" compact
        style={styles.listAction} onPress={() => selected ? setSelected(undefined) : setShowList(value => !value)} />
      {selected ? <OperationsUserDetail id={selected} revision={revision} />
        : showList ? <OperationsUserList revision={revision} onSelect={setSelected} /> : failed
        ? <ScreenState title="유저 현황을 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />
        : overview ? <OverviewMetrics overview={overview} recommendation={recommendation} />
        : <ScreenState title="유저 현황을 불러오고 있어요" loading />}
    </>
  );
}

function OverviewMetrics({ overview, recommendation }: { overview: UserOverview; recommendation: Props['recommendation'] }) {
  const { colors, wide } = useOps();
  const total = overview.totalUsers;
  const shelfBooks = overview.toReadBooks + overview.readingBooks + overview.completedBooks;
  const activity = (
    <OpsCard title="활동 회원" meta={`전체 ${count(total, '명')} 중`}
      source={['로그인 유지 기록', '로그인·세션 갱신 때 하루 한 번 마지막 접속을 남겨요 · 한국 날짜 기준']}>
      <HBar label="오늘" value={overview.activeToday} max={total} shown={accounts(overview.activeToday, total)} valueWidth={84} />
      <HBar label="최근 7일" value={overview.activeLastSevenDays} max={total} shown={accounts(overview.activeLastSevenDays, total)} valueWidth={84} />
      <HBar label="최근 30일" value={overview.activeLastThirtyDays} max={total} shown={accounts(overview.activeLastThirtyDays, total)} valueWidth={84} />
    </OpsCard>
  );
  const signups = (
    <OpsCard title="가입 방식" meta={`오늘 ${count(overview.joinedToday, '명')} · 최근 7일 ${count(overview.joinedLastSevenDays, '명')}`}
      source={['회원 테이블', '가입할 때 한 줄 · 운영자 계정 포함']}>
      <SplitBar values={[overview.emailAccounts, overview.kakaoAccounts]} parts={[
        { label: '이메일', color: colors.text },
        { label: '카카오', color: colors.caution },
      ]} />
    </OpsCard>
  );
  const shelf = (
    <OpsCard title="서재에 담긴 책" meta={`${count(overview.shelfUsers, '명')}이 ${count(shelfBooks, '권')}`}
      source={['서재 상태', '책을 담거나 상태를 바꿀 때 한 줄']}>
      <SplitBar values={[overview.toReadBooks, overview.readingBooks, overview.completedBooks]} parts={[
        { label: '읽을 책', color: colors.text, opacity: 0.35 },
        { label: '읽는 중', color: colors.text, opacity: 0.65 },
        { label: '완독', color: colors.text },
      ]} />
    </OpsCard>
  );
  const galpi = (
    <OpsCard title="갈피 이용 · 최근 24시간" meta={`${count(overview.galpiUsersLastDay, '명')}이 요청`}
      source={['갈피 추천 작업 기록', '회원 추천만 · 체험 고르기는 성장 탭에']}>
      <SplitBar values={[recommendation.withResults, recommendation.noMatch, recommendation.errors]} parts={[
        { label: '결과 제공', color: colors.text },
        { label: '결과 없음', color: colors.inkSoft, opacity: 0.45 },
        { label: '오류', color: colors.danger },
      ]} />
    </OpsCard>
  );
  return (
    <View style={opsStyles.stack}>
      <StatRow>
        <Stat label="전체 가입자" value={total} unit="명" sub={`최근 7일 +${overview.joinedLastSevenDays}명`} />
        <Stat label="최근 7일 활동" value={overview.activeLastSevenDays} unit="명" sub={total ? `전체의 ${Math.round(overview.activeLastSevenDays / total * 100)}%` : undefined} />
        <Stat label="책을 담은 회원" value={overview.shelfUsers} unit="명" sub={total ? `전체의 ${Math.round(overview.shelfUsers / total * 100)}%` : undefined} />
        <Stat label="갈피 요청 · 24시간" value={overview.galpiUsersLastDay} unit="명" />
      </StatRow>
      {wide ? <Columns>{[activity, signups]}</Columns> : <>{activity}{signups}</>}
      {wide ? <Columns>{[shelf, galpi]}</Columns> : <>{shelf}{galpi}</>}
    </View>
  );
}

const styles = StyleSheet.create({
  listAction: { alignSelf: 'flex-end' },
});
