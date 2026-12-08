import { BellRing } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import AppButton from '@/components/ui/AppButton';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { operationsApi } from '@/src/services/api';
import { setUpWebPush, type PushFailure } from '@/src/services/webPush';

type Outcome = { tone: 'ok' | 'problem'; message: string };

const FAILURE_TEXT: Record<PushFailure, string> = {
  unsupported: '이 브라우저는 웹 푸시를 지원하지 않아요. Chrome·Edge·Safari(홈 화면 앱)에서 열어주세요.',
  permission: '알림 권한이 허용되지 않았어요. 주소창의 사이트 설정에서 알림을 허용해주세요.',
  'no-key': '서버에 푸시 키가 설정되지 않았어요(VAPID). 서버 설정을 확인해야 해요.',
  'service-worker': '알림용 서비스워커를 등록하지 못했어요. 새로고침 후 다시 시도해주세요.',
  subscribe: '브라우저가 푸시 구독을 거절했어요. 사이트 데이터를 지우거나 다른 브라우저로 시도해주세요.',
  save: '구독 정보를 서버에 저장하지 못했어요. 다시 로그인한 뒤 시도해주세요.',
};

/** Registers this browser for the operator's 09:00 alert push and sends a test so the operator sees it arrive. */
export default function OperationsAlertDevice() {
  const colors = Colors[useColorScheme() ?? 'light'];
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();

  const enable = async () => {
    setBusy(true);
    setOutcome(undefined);
    try {
      const result = await setUpWebPush();
      if (result.notice === 'ios-home-screen') {
        setOutcome({ tone: 'problem', message: 'iPhone에서는 Safari 공유 → 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요.' });
        return;
      }
      if (result.notice !== 'push') {
        const reason = result.failure ? FAILURE_TEXT[result.failure] : '알림을 켜지 못했어요.';
        setOutcome({ tone: 'problem', message: result.error ? `${reason}\n(${result.error})` : reason });
        return;
      }
      const { data } = await operationsApi.testAlertPush();
      setOutcome(data.data.ok > 0
        ? { tone: 'ok', message: `테스트 알림을 보냈어요 (${data.data.ok}대). 이 기기에 알림이 왔는지 확인해주세요.` }
        : { tone: 'problem', message: '구독은 됐지만 보내지 못했어요. 서버의 VAPID 키 설정을 확인해주세요.' });
    } catch {
      setOutcome({ tone: 'problem', message: '테스트 알림을 보내지 못했어요. 잠시 후 다시 시도해주세요.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="operations-alert-device" style={[styles.card, { borderColor: colors.line, backgroundColor: colors.card }]}>
      <View style={styles.alertRow}>
        <BellRing size={18} color={colors.text} aria-hidden />
        <View style={styles.alertText}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>운영 알림</Text>
          <Text style={[styles.note, { color: colors.inkSoft }]}>
            &apos;오늘 확인할 것&apos;에 항목이 생긴 날만 아침 9시에 한 번 알려드려요. 문제가 없는 날은 보내지 않아요.
          </Text>
        </View>
      </View>
      <AppButton title="이 기기에서 운영 알림 받기" compact variant="secondary" loading={busy} disabled={busy}
        onPress={() => void enable()} style={styles.inlineAction} />
      {outcome ? (
        <Text accessibilityRole="alert" style={[styles.label, { color: outcome.tone === 'ok' ? colors.success : colors.danger }]}>
          {outcome.message}
        </Text>
      ) : null}
    </View>
  );
}
