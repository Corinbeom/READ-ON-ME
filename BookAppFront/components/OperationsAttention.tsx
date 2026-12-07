import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react-native';
import { Text, View } from 'react-native';
import AppButton from '@/components/ui/AppButton';
import { insightStyles as styles } from '@/components/styles/OperationsInsights.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import type { AttentionItem } from '@/src/utils/operationsInsights';

type Props = { items: AttentionItem[] | null; failed: boolean; onRetry: () => void };

/** Top-of-dashboard list of what needs a look today; the server decides it with the same rules as the 09:00 operator push. */
export default function OperationsAttention({ items, failed, onRetry }: Props) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const text = { color: colors.text };
  const muted = { color: colors.inkSoft };
  return (
    <View testID="operations-attention" style={[styles.card, { borderColor: colors.line, backgroundColor: colors.card }]}>
      <Text accessibilityRole="header" style={[styles.title, text]}>오늘 확인할 것</Text>
      {failed ? (
        <View style={styles.alertRow}>
          <TriangleAlert size={18} color={colors.danger} aria-hidden />
          <View style={styles.alertText}>
            <Text style={[styles.label, { color: colors.danger }]}>점검 항목을 불러오지 못했어요</Text>
            <AppButton title="다시 시도" compact variant="secondary" onPress={onRetry} style={styles.inlineAction} />
          </View>
        </View>
      ) : items === null ? <Text style={[styles.caption, muted]}>점검 항목을 모으고 있어요</Text>
        : items.length === 0 ? (
          <View style={styles.alertRow}>
            <CircleCheck size={18} color={colors.success} aria-hidden />
            <Text style={[styles.label, text]}>지금 확인할 문제가 없어요</Text>
          </View>
        ) : items.map(item => {
          const critical = item.level === 'critical';
          const tone = critical ? colors.danger : colors.text;
          const Icon = critical ? CircleAlert : TriangleAlert;
          return (
            <View key={item.key} style={styles.alertRow} accessibilityRole={critical ? 'alert' : undefined}>
              <Icon size={18} color={tone} aria-hidden />
              <View style={styles.alertText}>
                <Text style={[styles.label, { color: tone }]}>{critical ? '위험' : '주의'} · {item.title}</Text>
                <Text style={[styles.caption, muted]}>{item.detail}</Text>
              </View>
            </View>
          );
        })}
    </View>
  );
}
