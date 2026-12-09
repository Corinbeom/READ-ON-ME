import { router } from 'expo-router';
import { isAxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Switch, Text, View } from 'react-native';
import AppButton from '@/components/ui/AppButton';
import { getLibraryAvailabilityStyles } from '@/components/styles/LibraryAvailability.styles';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { libraryLookupApi, libraryWatchApi } from '@/src/services/api';
import { enableWebPush } from '@/src/services/webPush';
import {
  asOfLabel, availabilityStatus, beforeVisitNote, naruAttribution, safeHomepage, shortLibraryName, telHref, visitHours,
  type LibraryAvailability, type LibraryDetail,
} from '@/src/utils/libraryAvailability';
import { watchNoticeText } from '@/src/utils/webPushSupport';

/** 책 상세의 "내 도서관" 칸. 상태를 색 배지로 먼저 보여주고, 도서관을 고르지 않았으면 설정으로 안내한다. */
// 상세 화면을 오갈 때마다 같은 도서관 정보를 다시 묻지 않는다.
const detailCache = new Map<string, LibraryDetail>();

export default function LibraryAvailabilityLine({ isbn, libraryCode, bookId, title }: {
  isbn: string; libraryCode?: string | null; bookId?: number | null; title?: string | null;
}) {
  const scheme = useColorScheme() ?? 'light';
  const styles = getLibraryAvailabilityStyles(scheme);
  const [result, setResult] = useState<LibraryAvailability | null>(null);
  const [failed, setFailed] = useState(false);
  const validIsbn = /^97[89]\d{10}$/.test(isbn);
  const [watching, setWatching] = useState<boolean | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);
  const [watchNote, setWatchNote] = useState('');
  const [detail, setDetail] = useState<LibraryDetail | null>(null);
  const [copyNote, setCopyNote] = useState('');

  useEffect(() => {
    if (!libraryCode) return;
    const cached = detailCache.get(libraryCode);
    setDetail(cached ?? null);
    if (cached) return;
    const controller = new AbortController();
    libraryLookupApi.mine(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted || data.data.libCode !== libraryCode) return;
        detailCache.set(libraryCode, data.data);
        setDetail(data.data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [libraryCode]);

  useEffect(() => {
    if (!libraryCode || !bookId) return;
    const controller = new AbortController();
    setWatching(null);
    libraryWatchApi.list(controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setWatching(data.data.some(watch => watch.bookId === bookId)); })
      .catch(() => { if (!controller.signal.aborted) setWatching(false); });
    return () => controller.abort();
  }, [bookId, libraryCode]);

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

  const toggleWatch = async (on: boolean) => {
    if (!bookId || watchBusy) return;
    setWatchBusy(true);
    setWatchNote('');
    try {
      if (on) {
        const notice = await enableWebPush();
        await libraryWatchApi.add(bookId);
        setWatching(true);
        setWatchNote(notice === 'push' ? '대출 가능해지면 알림을 보내드릴게요.' : watchNoticeText[notice]);
      } else {
        await libraryWatchApi.remove(bookId);
        setWatching(false);
      }
    } catch (failure) {
      const code = isAxiosError(failure) ? failure.response?.data?.code : undefined;
      setWatchNote(code === 'BOOK_NOT_IN_LIBRARY' ? '먼저 위에서 서재에 담아주세요. 서재에 있는 책만 알림을 받을 수 있어요.'
        : code === 'WATCH_LIMIT' ? '대출 알림은 20권까지 받을 수 있어요. 다른 책의 알림을 끄고 다시 시도해주세요.'
        : '알림 설정을 저장하지 못했어요. 다시 시도해주세요.');
    } finally {
      setWatchBusy(false);
    }
  };

  const openHomepage = async (url: string) => {
    setCopyNote('');
    if (Platform.OS === 'web' && title && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(title);
        setCopyNote(`책 제목을 복사했어요. 도서관 홈페이지 검색창에 붙여 넣어 보세요.`);
      } catch {
        // 복사를 못 해도 홈페이지는 연다.
      }
    }
    void Linking.openURL(url);
  };

  const status = result ? availabilityStatus(result) : null;
  const homepage = safeHomepage(detail?.homepage);
  const tel = telHref(detail?.tel);
  const hours = visitHours(detail);
  const visitNote = result && result.status === 'OK' ? beforeVisitNote(result) : null;
  const showWatch = !!bookId && watching !== null && (watching || status?.tone === 'onLoan');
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
            <View style={[styles.dot, { borderColor: ink?.color }, status.tone === 'notHeld' || status.tone === 'unknown' ? styles.dotHollow : { backgroundColor: ink?.color }]} />
            <Text style={[styles.badgeText, ink]}>{status.label}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {shortLibraryName(result.libName)}{result.status === 'OK' ? ` · ${asOfLabel(result.asOf)}` : ''}
          </Text>
          {status.detail ? <Text style={styles.hint}>{status.detail}</Text> : null}
          {visitNote ? (
            <View style={styles.visit} testID="library-before-visit">
              <Text style={styles.visitTitle}>가기 전에 확인해 보세요</Text>
              <Text style={styles.hint}>{visitNote}</Text>
              {homepage || tel ? (
                <View style={styles.visitActions}>
                  {homepage ? <AppButton title="홈페이지에서 확인" compact variant="secondary"
                    accessibilityHint="도서관 홈페이지를 열고 책 제목을 복사해요" onPress={() => void openHomepage(homepage)} /> : null}
                  {tel ? <AppButton title={`전화 ${detail?.tel}`} compact variant="ghost" onPress={() => void Linking.openURL(tel)} /> : null}
                </View>
              ) : null}
              {copyNote ? <Text role="status" style={styles.hint}>{copyNote}</Text> : null}
              {hours ? <Text style={styles.hours}>{hours}</Text> : null}
            </View>
          ) : null}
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
      {showWatch ? (
        <View style={styles.watchRow}>
          <View style={styles.watchText}>
            <Text style={styles.watchLabel}>대출 가능하면 알려줘</Text>
            <Text style={styles.hint}>매일 아침 8시에 확인해서, 빌릴 수 있게 되면 알려드려요.</Text>
          </View>
          <Switch value={!!watching} disabled={watchBusy} onValueChange={value => void toggleWatch(value)}
            accessibilityLabel="대출 가능하면 알려줘" trackColor={{ true: Colors[scheme].success, false: Colors[scheme].line }} />
        </View>
      ) : null}
      {watchNote ? <Text role="status" style={styles.hint}>{watchNote}</Text> : null}
      <Text style={styles.attribution}>{naruAttribution} · 하루 전 대출 상태 기준</Text>
    </View>
  );
}
