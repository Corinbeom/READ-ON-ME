import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import AppButton from '@/components/ui/AppButton';
import { getLibraryAvailabilityStyles } from '@/components/styles/LibraryAvailability.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { libraryLookupApi } from '@/src/services/api';
import {
  asOfLabel, availabilityStatus, naruAttribution, shortLibraryName, type LibraryAvailability,
} from '@/src/utils/libraryAvailability';

/** 책 상세의 "내 도서관" 칸. 상태를 색 배지로 먼저 보여주고, 도서관을 고르지 않았으면 설정으로 안내한다. */
export default function LibraryAvailabilityLine({ isbn, libraryCode }: { isbn: string; libraryCode?: string | null }) {
  const scheme = useColorScheme() ?? 'light';
  const styles = getLibraryAvailabilityStyles(scheme);
  const [result, setResult] = useState<LibraryAvailability | null>(null);
  const [failed, setFailed] = useState(false);
  const validIsbn = /^97[89]\d{10}$/.test(isbn);

  useEffect(() => {
    if (!libraryCode || !validIsbn) return;
    const controller = new AbortController();
    setResult(null);
    setFailed(false);
    libraryLookupApi.availability(isbn, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [isbn, libraryCode, validIsbn]);

  if (!validIsbn) return null;
  const change = () => router.push('/settings/library');

  if (!libraryCode) {
    return (
      <View style={styles.section} testID="library-availability">
        <View style={styles.header}>
          <Text style={styles.heading}>내 도서관</Text>
          <AppButton title="도서관 고르기" compact variant="ghost" onPress={change} />
        </View>
        <Text style={styles.hint}>자주 가는 도서관을 고르면 이 책을 빌릴 수 있는지 보여드려요.</Text>
      </View>
    );
  }

  const status = result ? availabilityStatus(result) : null;
  const badge = status ? { available: styles.badgeAvailable, onLoan: styles.badgeOnLoan, notHeld: styles.badgeMuted, unknown: styles.badgeMuted }[status.tone] : null;
  const ink = status ? { available: styles.inkAvailable, onLoan: styles.inkOnLoan, notHeld: styles.inkMuted, unknown: styles.inkMuted }[status.tone] : null;
  return (
    <View style={styles.section} testID="library-availability">
      <View style={styles.header}>
        <Text style={styles.heading}>내 도서관</Text>
        <AppButton title="바꾸기" compact variant="ghost" onPress={change} />
      </View>
      {status && result ? (
        <>
          <View style={[styles.badge, badge]} role="status" accessibilityLabel={`${shortLibraryName(result.libName)}: ${status.label}`}>
            <View style={[styles.dot, status.tone === 'notHeld' || status.tone === 'unknown' ? styles.dotHollow : null, ink && { backgroundColor: ink.color, borderColor: ink.color }]} />
            <Text style={[styles.badgeText, ink]}>{status.label}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {shortLibraryName(result.libName)}{result.status === 'OK' ? ` · ${asOfLabel(result.asOf)}` : ''}
          </Text>
          {status.detail ? <Text style={styles.hint}>{status.detail}</Text> : null}
        </>
      ) : failed ? (
        <View style={[styles.badge, styles.badgeMuted]} role="status">
          <View style={[styles.dot, styles.dotHollow]} />
          <Text style={[styles.badgeText, styles.inkMuted]}>지금은 확인할 수 없어요</Text>
        </View>
      ) : (
        <View style={[styles.badge, styles.badgeMuted]}>
          <ActivityIndicator size="small" color={Colors[scheme].inkSoft} />
          <Text style={[styles.badgeText, styles.inkMuted]}>확인하고 있어요</Text>
        </View>
      )}
      <Text style={styles.attribution}>{naruAttribution} · 하루 전 대출 상태 기준</Text>
    </View>
  );
}
