import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { THRESHOLDS, barWidth, percent, type Attention } from '@/src/utils/operationsInsights';

const number = new Intl.NumberFormat('ko-KR');

export default function OperationsLimits({ attention, failed }: { attention: Attention | null; failed: boolean }) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  const card = [styles.card, { borderColor: colors.line, backgroundColor: colors.card }];
  if (failed) return <View style={card}><Text style={[styles.label, { color: colors.danger }]}>외부 한도와 알림 지표를 불러오지 못했어요</Text></View>;
  if (!attention) return <View style={card}><Text style={[styles.caption, muted]}>외부 한도를 불러오고 있어요</Text></View>;
  const calls = attention.naruCallsToday;
  const used = calls == null ? null : calls / Math.max(1, attention.naruDailyLimit);
  const hot = used != null && used >= THRESHOLDS.naruWarning;

  return (
    <>
      <View style={card} testID="operations-limits">
        <Text accessibilityRole="header" style={[styles.title, text]}>외부 한도 · 오늘</Text>
        <Text style={[styles.label, hot ? { color: colors.danger } : text]}>
          도서관 정보나루 {calls == null ? '사용량 확인 불가' : `${number.format(calls)} / ${number.format(attention.naruDailyLimit)}회 (${percent(calls, attention.naruDailyLimit)})`}
        </Text>
        <View style={[styles.barTrack, { flex: undefined, backgroundColor: colors.line }]}
          accessibilityLabel={`정보나루 하루 한도 ${calls == null ? '확인 불가' : percent(calls, attention.naruDailyLimit)} 사용`}>
          <View style={[styles.bar, { width: calls == null ? '0%' : barWidth(calls, attention.naruDailyLimit), backgroundColor: hot ? colors.danger : colors.text }]} />
        </View>
        <Text style={[styles.note, muted]}>한국 시간 자정에 다시 셉니다. 한도를 넘으면 그날은 소장·대출 표시와 대출 알림 점검이 멈춰요. Gemini 사용량은 서버가 따로 세지 않아 여기 없어요.</Text>
      </View>
      <View style={card} testID="operations-library-alerts">
        <Text accessibilityRole="header" style={[styles.title, text]}>대출 알림 · 최근 7일</Text>
        <View style={styles.metrics}>
          <View style={styles.metric}><Text style={[styles.caption, muted]}>기다리는 감시</Text><Text style={[styles.label, text]}>{number.format(attention.waitingWatches)}권</Text></View>
          <View style={styles.metric}><Text style={[styles.caption, muted]}>보낸 알림</Text><Text style={[styles.label, text]}>{number.format(attention.libraryAlertsLastWeek)}건</Text></View>
          <View style={styles.metric}><Text style={[styles.caption, muted]}>푸시로 연 알림</Text><Text style={[styles.label, text]}>{number.format(attention.libraryAlertsOpenedLastWeek)}건 · {percent(attention.libraryAlertsOpenedLastWeek, attention.libraryAlertsLastWeek)}</Text></View>
          <View style={styles.metric}><Text style={[styles.caption, muted]}>푸시 받는 회원</Text><Text style={[styles.label, text]}>{number.format(attention.pushUsers)}명</Text></View>
        </View>
      </View>
    </>
  );
}
