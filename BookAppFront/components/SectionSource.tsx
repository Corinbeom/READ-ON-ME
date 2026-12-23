import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { CalendarDays } from 'lucide-react-native';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { getSectionSourceStyles } from './styles/SectionSource.styles';

interface Props {
  source: string;
  /** "12월 23일"처럼 화면에 보일 날짜. 없으면 날짜를 뺀다. */
  date?: string;
  note?: string;
  children?: ReactNode;
}

/** 홈 목록 제목 아래의 출처와 기준일. */
export default function SectionSource({ source, date, note, children }: Props) {
  const theme = useColorScheme() ?? 'dark';
  const styles = getSectionSourceStyles(theme);
  return (
    <View style={styles.row}>
      <Text style={styles.chip}>{source}</Text>
      {date ? (
        <View style={styles.date}>
          <CalendarDays size={14} color={Colors[theme].inkSoft} aria-hidden />
          <Text style={styles.text}>{date} 기준</Text>
        </View>
      ) : null}
      {note ? <Text style={styles.text}>{note}</Text> : null}
      {children}
    </View>
  );
}
