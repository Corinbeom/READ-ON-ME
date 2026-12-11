import type { ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { opsStyles as styles } from '@/components/styles/OpsKit.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useWideLayout } from '@/hooks/useWideLayout';
import { barWidth } from '@/src/utils/operationsInsights';

export type Tone = 'default' | 'danger' | 'ok' | 'muted';

export function useOps() {
  const colors = Colors[useColorScheme() ?? 'light'];
  const wide = useWideLayout();
  const toneColor = (tone: Tone = 'default') =>
    tone === 'danger' ? colors.danger : tone === 'ok' ? colors.success : tone === 'muted' ? colors.inkSoft : colors.text;
  return { colors, wide, toneColor, text: { color: colors.text }, muted: { color: colors.inkSoft } };
}

/** 카드: 제목과 범위, 내용, 그 숫자가 어디에 쌓이는지(source), 자세히 가기(more). */
export function OpsCard({ title, meta, children, source, more, testID, style }: {
  title: string; meta?: string; children?: ReactNode; source?: [string, string];
  more?: { label: string; onPress: () => void }; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const { colors, text, muted } = useOps();
  return (
    <View testID={testID} style={[styles.card, { borderColor: colors.line, backgroundColor: colors.card }, style]}>
      <View style={styles.cardHead}>
        <Text accessibilityRole="header" style={[styles.cardTitle, text]}>{title}</Text>
        {meta ? <Text style={[styles.meta, muted]}>{meta}</Text> : null}
      </View>
      {children}
      {source ? (
        <View style={[styles.source, { borderColor: colors.line }]}>
          <Text style={[styles.sourceTitle, muted]}>{source[0]}</Text>
          <Text style={[styles.sourceText, { color: colors.inkSoft, opacity: 0.8 }]}>{source[1]}</Text>
        </View>
      ) : null}
      {more ? (
        <Pressable accessibilityRole="link" onPress={more.onPress} style={styles.more}>
          <Text style={[styles.moreText, muted]}>{more.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** 큰 숫자 한 칸. value가 0이거나 없으면 흐리게. */
export function Stat({ label, value, unit, sub, tone = 'default', subTone = 'muted' }: {
  label: string; value: number | string | null; unit?: string; sub?: string; tone?: Tone; subTone?: Tone;
}) {
  const { colors, wide, toneColor, muted } = useOps();
  const empty = value === null || value === 0 || value === '—';
  return (
    <View style={[styles.stat, wide && styles.statWide, { borderColor: colors.line, backgroundColor: colors.card }]}
      accessibilityLabel={`${label} ${value ?? '없음'}${unit ?? ''}${sub ? `, ${sub}` : ''}`}>
      <Text style={[styles.statLabel, muted]}>{label}</Text>
      <View style={styles.numberRow}>
        <Text style={[styles.number, { color: empty ? colors.inkSoft : toneColor(tone) }]}>{value ?? '—'}</Text>
        {unit && !empty ? <Text style={[styles.unit, muted]}>{unit}</Text> : null}
      </View>
      {sub ? <Text style={[styles.statSub, { color: toneColor(subTone) }]}>{sub}</Text> : null}
    </View>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.stats}>{children}</View>;
}

/** 넓은 화면에서는 가로로, 휴대폰에서는 세로로 카드를 놓는다. */
export function Columns({ children }: { children: ReactNode[] }) {
  const { wide } = useOps();
  return (
    <View style={wide ? styles.gridWide : styles.gridNarrow}>
      {children.filter(Boolean).map((child, index) => <View key={index} style={wide ? styles.cell : undefined}>{child}</View>)}
    </View>
  );
}

export function HBar({ label, value, max, shown, tone = 'default', labelWidth, valueWidth }: {
  label: string; value: number; max: number; shown?: string; tone?: Tone; labelWidth?: number; valueWidth?: number;
}) {
  const { colors, toneColor, muted } = useOps();
  return (
    <View style={styles.hbar} accessibilityLabel={`${label} ${shown ?? value}`}>
      <Text style={[styles.hbarLabel, labelWidth ? { width: labelWidth } : null, value ? { color: colors.text } : muted]} numberOfLines={1}>{label}</Text>
      <View style={[styles.hbarTrack, { backgroundColor: colors.line }]}>
        <View style={[styles.hbarFill, { width: barWidth(value, max), backgroundColor: toneColor(tone), borderRadius: 4 }]} />
      </View>
      <Text style={[styles.hbarValue, valueWidth ? { width: valueWidth } : null, value ? { color: colors.text } : muted]}>{shown ?? value}</Text>
    </View>
  );
}

export type Part = { label: string; color: string; opacity?: number };

/** 전체를 나눠 보여 주는 한 줄 막대(예: 이메일/카카오). */
export function SplitBar({ parts, values }: { parts: Part[]; values: number[] }) {
  const { colors, muted } = useOps();
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <View style={{ gap: 6, marginTop: 6 }}>
      <View style={[styles.hbarTrack, { height: 12, backgroundColor: colors.line, gap: 2 }]}>
        {total ? parts.map((part, index) => values[index] ? (
          <View key={part.label} style={{ flex: values[index], height: 12, backgroundColor: part.color, opacity: part.opacity ?? 1 }} />
        ) : null) : null}
      </View>
      <View style={styles.legend}>
        {parts.map((part, index) => (
          <View key={part.label} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: part.color, opacity: part.opacity ?? 1 }]} />
            <Text style={[styles.caption, muted]}>{part.label} {values[index]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 날짜별 쌓은 막대. parts 순서대로 아래에서 위로 쌓는다. */
export function DayBars({ days, parts, height = 120, top }: {
  days: { date: string; values: number[]; flag?: boolean }[]; parts: Part[]; height?: number; top?: (index: number) => string | null;
}) {
  const { colors, wide, muted } = useOps();
  const max = Math.max(1, ...days.map(day => day.values.reduce((sum, value) => sum + value, 0)));
  // 좁은 화면에서 날짜가 겹치지 않게, 오늘부터 거꾸로 세어 몇 칸마다 하나씩만 적는다.
  const step = wide || days.length <= 7 ? 1 : 3;
  return (
    <>
      <View style={[styles.bars, { height }]}>
        {days.map((day, index) => {
          const total = day.values.reduce((sum, value) => sum + value, 0);
          const [, month, date] = day.date.split('-').map(Number);
          return (
            <View key={day.date} style={styles.barCol}
              accessibilityLabel={`${month}/${date} ${parts.map((part, i) => `${part.label} ${day.values[i]}`).join(', ')}`}>
              {top?.(index) ? <Text style={[styles.barTop, day.flag ? { color: colors.danger } : muted]}>{top(index)}</Text> : null}
              <View style={styles.barStack}>
                {parts.map((part, i) => day.values[i] ? (
                  <View key={part.label} style={[styles.barPart, {
                    height: `${(day.values[i] / max) * 100}%`, backgroundColor: part.color, opacity: part.opacity ?? 1,
                  }]} />
                ) : null)}
                {total === 0 ? <View style={[styles.barPart, { height: 2, backgroundColor: colors.line }]} /> : null}
              </View>
              {(days.length - 1 - index) % step === 0 ? <Text style={[styles.barDate, total ? muted : { color: colors.inkSoft, opacity: 0.5 }]}>{month}/{date}</Text> : <Text style={styles.barDate}> </Text>}
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        {parts.map(part => (
          <View key={part.label} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: part.color, opacity: part.opacity ?? 1 }]} />
            <Text style={[styles.caption, muted]}>{part.label}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

export function Chips<T extends string | number>({ options, value, onChange, label, disabled }: {
  options: { value: T; label: string; count?: number }[]; value: T; onChange: (value: T) => void; label: string; disabled?: boolean;
}) {
  const { colors, muted } = useOps();
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(option => {
        const on = option.value === value;
        return (
          <Pressable key={String(option.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.chip, { borderColor: on ? colors.text : colors.line, backgroundColor: on ? colors.text : colors.card }]}>
            <Text style={[styles.chipText, on ? { color: colors.background } : muted]}>
              {option.label}{option.count === undefined ? '' : ` ${option.count}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Badge({ children, tone = 'muted' }: { children: string; tone?: Tone }) {
  const { colors, toneColor } = useOps();
  const background = tone === 'danger' ? colors.cautionSoft : tone === 'ok' ? colors.successSoft : colors.surface2;
  return <Text style={[styles.badge, { color: toneColor(tone), backgroundColor: background }]}>{children}</Text>;
}
