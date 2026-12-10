import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import ScreenState from '@/components/ui/ScreenState';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { operationsApi } from '@/src/services/api';
import { barWidth, type GuestTrialInsights } from '@/src/utils/operationsInsights';

const dayLabel = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day}`;
};

/** 가입 없이 해 보기: 날짜별 대출 확인·갈피 고르기 횟수와, 체험을 거쳐 서재로 옮긴 계정 수. */
export default function OperationsGuestTrial({ revision }: { revision: number }) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const [trial, setTrial] = useState<GuestTrialInsights | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void operationsApi.guestTrial(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setTrial(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, revision]);

  if (failed) return <ScreenState title="체험 지표를 불러오지 못했어요" action="다시 시도" onAction={() => setAttempt(value => value + 1)} />;
  if (!trial) return <ScreenState title="체험 지표를 불러오고 있어요" loading />;
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const card = [styles.card, { borderColor: colors.line, backgroundColor: colors.card }];
  const maxDay = Math.max(0, ...trial.days.map(day => day.borrowable));
  const total = trial.days.reduce((sum, day) => ({ borrowable: sum.borrowable + day.borrowable, pick: sum.pick + day.pick }),
    { borrowable: 0, pick: 0 });

  return (
    <View style={card} testID="operations-guest-trial">
      <Text accessibilityRole="header" style={[styles.title, text]}>가입 없이 해 보기 · 최근 14일</Text>
      <Text style={[styles.note, muted]}>
        대출 확인 {total.borrowable}회 · 갈피 고르기 {total.pick}회. 체험 내용은 남기지 않고 횟수만 세요.
      </Text>
      <View style={styles.metrics}>
        <View style={styles.metric}>
          <Text style={[styles.caption, muted]}>체험 뒤 가입 · 최근 30일</Text>
          <Text style={[styles.label, text]}>{trial.newSignups}명</Text>
          <Text style={[styles.caption, muted]}>가입하고 하루 안에 체험 목록을 서재로 옮긴 계정</Text>
        </View>
        <View style={styles.metric}>
          <Text style={[styles.caption, muted]}>기존 계정으로 옮김 · 최근 30일</Text>
          <Text style={[styles.label, text]}>{trial.existingMembers}명</Text>
          <Text style={[styles.caption, muted]}>원래 있던 계정으로 로그인해 옮긴 계정</Text>
        </View>
      </View>
      <View style={[styles.tableRow, styles.tableHead, { borderColor: colors.line }]}>
        <Text style={[styles.caption, muted, { width: 44 }]}>날짜</Text>
        <Text style={[styles.caption, muted, styles.colWide]}>대출 확인</Text>
        <Text style={[styles.caption, muted, styles.colNumber]}>갈피 고르기</Text>
      </View>
      {[...trial.days].reverse().map(day => (
        <View key={day.date} style={styles.tableRow} accessibilityLabel={`${dayLabel(day.date)} 대출 확인 ${day.borrowable}회, 갈피 고르기 ${day.pick}회`}>
          <Text style={[styles.label, text, { width: 44 }]}>{dayLabel(day.date)}</Text>
          <View style={[styles.colWide, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
            <View style={[styles.barTrack, { backgroundColor: colors.line }]}>
              <View style={[styles.bar, { width: barWidth(day.borrowable, maxDay), backgroundColor: colors.text }]} />
            </View>
            <Text style={[styles.label, text, { width: 36, textAlign: 'right' }]}>{day.borrowable}</Text>
          </View>
          <Text style={[styles.label, text, styles.colNumber]}>{day.pick}</Text>
        </View>
      ))}
    </View>
  );
}
