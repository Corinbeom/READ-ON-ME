import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { operationsApi, type OperationsUserDetail as Detail } from '@/src/services/api';
import {
  lastSeenLabel, outcomeLabel, reasonLabel, refLabel, shelfStatusLabel, sourceLabel,
} from '@/src/utils/operationsInsights';

const dateTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' });

/** One member's use at a glance for support questions; contact details stay out of the dashboard. */
export default function OperationsUserDetail({ id, revision }: { id: number; revision: number }) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const [detail, setDetail] = useState<Detail>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setDetail(undefined);
    void operationsApi.userDetail(id, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setDetail(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, id, revision]);

  if (failed) return <ScreenState title="회원 정보를 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />;
  if (!detail) return <ScreenState title="회원 정보를 불러오고 있어요" loading />;

  const { profile } = detail;
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const card = [styles.card, { borderColor: colors.line, backgroundColor: colors.card }];
  const metric = (label: string, value: string) => (
    <View key={label} style={styles.metric}>
      <Text style={[styles.caption, muted]}>{label}</Text>
      <Text style={[styles.label, text]}>{value}</Text>
    </View>
  );

  return (
    <>
      <View style={card} testID="operations-user-detail">
        <Text accessibilityRole="header" style={[styles.title, text]}>{profile.nickname}</Text>
        <Text style={[styles.caption, muted]}>
          #{profile.id} · {profile.provider === 'KAKAO' ? '카카오' : '이메일'} 가입 {date.format(new Date(profile.joinedAt))} · {lastSeenLabel(profile.lastSeenAt, new Date())}
        </Text>
        <View style={styles.metrics}>
          {metric('가입 경로', profile.ref ? refLabel(profile.ref) : '경로 없음')}
          {metric('내 도서관', profile.libraryName ?? '설정 안 함')}
          {metric('알림 받는 기기', `${profile.pushDevices}대`)}
          {metric('갈피 요청', `${profile.galpiRequests}건`)}
        </View>
      </View>

      <View style={card}>
        <Text accessibilityRole="header" style={[styles.title, text]}>서재 · 최근 바꾼 책</Text>
        <View style={styles.metrics}>
          {metric('읽을 책', `${profile.shelf.toRead}권`)}
          {metric('읽는 중', `${profile.shelf.reading}권`)}
          {metric('완독', `${profile.shelf.completed}권`)}
          {metric('대출 알림 대기', `${profile.library.watching}권`)}
          {metric('받은 대출 알림', `${profile.library.alerts}건 · 연 알림 ${profile.library.alertsOpened}건`)}
        </View>
        {detail.recentBooks.length === 0 ? <Text style={[styles.caption, muted]}>아직 담은 책이 없어요</Text>
          : detail.recentBooks.map(book => (
            <View key={`${book.title}-${book.updatedAt}`} style={[styles.listItem, { borderColor: colors.line }]}>
              <Text style={[styles.body, text]}>{book.title}</Text>
              <Text style={[styles.caption, muted]}>
                {shelfStatusLabel(book.status)}{book.updatedAt ? ` · ${dateTime.format(new Date(book.updatedAt))}` : ''}
              </Text>
            </View>
          ))}
      </View>

      <View style={card} testID="operations-user-requests">
        <Text accessibilityRole="header" style={[styles.title, text]}>최근 갈피 요청</Text>
        {detail.galpiRequests.length === 0 ? <Text style={[styles.caption, muted]}>아직 갈피에게 묻지 않았어요</Text>
          : detail.galpiRequests.map(request => {
            const bad = request.outcome === 'error' || request.outcome === 'no_match';
            return (
              <View key={request.createdAt} style={[styles.listItem, { borderColor: colors.line }]}>
                <Text style={[styles.body, text]}>“{request.query}”</Text>
                <Text style={[styles.caption, bad ? { color: colors.danger } : muted]}>
                  {dateTime.format(new Date(request.createdAt))} · {outcomeLabel(request.outcome)}
                  {request.source ? ` · ${sourceLabel(request.source)}` : ''}
                  {request.reason ? ` · ${reasonLabel(request.reason)}` : ''}
                  {request.rating ? ` · 평가 ${request.rating}점` : ''}
                </Text>
              </View>
            );
          })}
      </View>
    </>
  );
}
