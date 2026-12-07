import { EyeOff } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import AppButton from '@/components/ui/AppButton';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import {
  operationsApi, type OperationsRevealReason, type OperationsUserDetail as Detail, type OperationsUserRevealed as Revealed,
} from '@/src/services/api';
import {
  lastSeenLabel, outcomeLabel, reasonLabel, refLabel, shelfStatusLabel, sourceLabel,
} from '@/src/utils/operationsInsights';

const dateTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' });
const revealReasons: { value: OperationsRevealReason; label: string }[] = [
  { value: 'SUPPORT', label: '회원 문의 대응' },
  { value: 'BUG', label: '오류 조사' },
  { value: 'QUALITY', label: '추천 품질 점검' },
];

/** One member's use at a glance; contact details never leave the server, and questions and book titles open only with a logged reason. */
export default function OperationsUserDetail({ id, revision }: { id: number; revision: number }) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const [detail, setDetail] = useState<Detail>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [revealed, setRevealed] = useState<Revealed>();
  const [choosing, setChoosing] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [revealFailed, setRevealFailed] = useState(false);
  const revealRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setDetail(undefined);
    setRevealed(undefined);
    setChoosing(false);
    void operationsApi.userDetail(id, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setDetail(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, id, revision]);

  useEffect(() => () => revealRequest.current?.abort(), []);

  const reveal = (reason: OperationsRevealReason) => {
    revealRequest.current?.abort();
    const controller = new AbortController();
    revealRequest.current = controller;
    setRevealing(true);
    setRevealFailed(false);
    void operationsApi.revealUser(id, reason, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return;
      setRevealed(data.data);
      setChoosing(false);
    }).catch(() => {
      if (!controller.signal.aborted) setRevealFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setRevealing(false);
    });
  };

  if (failed) return <ScreenState title="회원 정보를 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />;
  if (!detail) return <ScreenState title="회원 정보를 불러오고 있어요" loading />;

  const { profile } = detail;
  const requests = revealed?.galpiRequests ?? detail.galpiRequests;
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
          {metric('읽을 책', `${profile.shelf.toRead}권`)}
          {metric('읽는 중', `${profile.shelf.reading}권`)}
          {metric('완독', `${profile.shelf.completed}권`)}
          {metric('대출 알림', `대기 ${profile.library.watching}권 · 받음 ${profile.library.alerts}건 · 열어봄 ${profile.library.alertsOpened}건`)}
        </View>
      </View>

      <View style={card} testID="operations-user-private">
        {revealed ? (
          <>
            <Text accessibilityRole="header" style={[styles.title, text]}>최근 바꾼 책</Text>
            <Text style={[styles.caption, muted]}>열람 기록이 남았어요. 필요한 확인이 끝나면 화면을 닫아주세요.</Text>
            {revealed.recentBooks.length === 0 ? <Text style={[styles.caption, muted]}>아직 담은 책이 없어요</Text>
              : revealed.recentBooks.map(book => (
                <View key={`${book.title}-${book.updatedAt}`} style={[styles.listItem, { borderColor: colors.line }]}>
                  <Text style={[styles.body, text]}>{book.title}</Text>
                  <Text style={[styles.caption, muted]}>
                    {shelfStatusLabel(book.status)}{book.updatedAt ? ` · ${dateTime.format(new Date(book.updatedAt))}` : ''}
                  </Text>
                </View>
              ))}
          </>
        ) : (
          <>
            <View style={styles.alertRow}>
              <EyeOff size={18} color={colors.inkSoft} aria-hidden />
              <View style={styles.alertText}>
                <Text accessibilityRole="header" style={[styles.label, text]}>질문 내용과 책 제목은 가려져 있어요</Text>
                <Text style={[styles.caption, muted]}>
                  갈피 질문과 서재 책은 건강·신념·가족 사정을 드러낼 수 있어요. 필요한 이유를 고르면 열리고, 누가 언제 왜 봤는지 기록돼요.
                </Text>
              </View>
            </View>
            {choosing ? (
              <View style={styles.metrics}>
                {revealReasons.map(item => (
                  <AppButton key={item.value} title={item.label} compact variant="secondary" disabled={revealing}
                    onPress={() => reveal(item.value)} />
                ))}
                <AppButton title="취소" compact variant="ghost" disabled={revealing} onPress={() => setChoosing(false)} />
              </View>
            ) : (
              <AppButton title="열람 이유를 고르고 보기" compact variant="secondary" style={styles.inlineAction}
                onPress={() => setChoosing(true)} />
            )}
            {revealFailed ? <Text accessibilityRole="alert" style={[styles.caption, { color: colors.danger }]}>열지 못했어요. 다시 시도해주세요.</Text> : null}
          </>
        )}
      </View>

      <View style={card} testID="operations-user-requests">
        <Text accessibilityRole="header" style={[styles.title, text]}>최근 갈피 요청</Text>
        {requests.length === 0 ? <Text style={[styles.caption, muted]}>아직 갈피에게 묻지 않았어요</Text>
          : requests.map(request => {
            const bad = request.outcome === 'error' || request.outcome === 'no_match';
            return (
              <View key={request.createdAt} style={[styles.listItem, { borderColor: colors.line }]}>
                {request.query ? <Text style={[styles.body, text]}>“{request.query}”</Text>
                  : <Text style={[styles.body, muted]}>질문 내용 가려짐</Text>}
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
