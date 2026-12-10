import { useEffect, useMemo, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useSelector } from 'react-redux';

import BookmarkMascot from '@/components/BookmarkMascot';
import AppButton from '@/components/ui/AppButton';
import { useColorScheme } from '@/hooks/useColorScheme';
import { getHomeScreenStyles } from '@/src/styles/HomeScreen.styles';
import type { RootState } from '@/src/store';
import { aiSearchHref } from '@/src/utils/aiSearchEntry';

const PROMPTS = [
  '퇴근길 30분, 가볍게 읽을 책',
  '잠 못 드는 밤에 읽을 책',
  '나 요즘 좀 지쳐있어. 위로가 되는 책',
  '주말에 단숨에 읽을 스릴러',
  '짧은 에세이 하나',
  '성장하는 주인공 나오는 소설',
];

export default function HomeAiPrompt({ wide = false }: { wide?: boolean }) {
  const colorScheme = useColorScheme() ?? 'light';
  const styles = useMemo(() => getHomeScreenStyles(colorScheme), [colorScheme]);
  const focused = useIsFocused();
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const [typedText, setTypedText] = useState('');
  const [promptIdx, setPromptIdx] = useState(0);
  const [isTyping, setIsTyping] = useState(true);
  const [cursorOn, setCursorOn] = useState(true);

  // Keep animation updates inside this component, away from the book lists.
  useEffect(() => {
    if (!focused) return;
    const current = PROMPTS[promptIdx];
    const timer = setTimeout(() => {
      if (isTyping && typedText.length < current.length) {
        setTypedText(current.slice(0, typedText.length + 1));
      } else if (isTyping) {
        setIsTyping(false);
      } else if (typedText.length > 0) {
        setTypedText((text) => text.slice(0, -1));
      } else {
        setPromptIdx((index) => (index + 1) % PROMPTS.length);
        setIsTyping(true);
      }
    }, isTyping ? (typedText.length < current.length ? 75 : 2000) : 35);
    return () => clearTimeout(timer);
  }, [focused, typedText, isTyping, promptIdx]);

  useEffect(() => {
    if (!focused) return;
    const timer = setInterval(() => setCursorOn((value) => !value), 530);
    return () => clearInterval(timer);
  }, [focused]);

  return (
    <View style={[styles.aiSection, wide && styles.aiSectionWide]} testID="home-ai-discovery">
      <View style={styles.aiContent}>
        {isAuthenticated ? (
          <View style={styles.aiCopy}>
            <Text style={styles.aiLabel}>AI 사서 갈피</Text>
            <Text accessibilityRole="header" style={styles.aiTitle}>읽고 싶은 책은 쌓였는데,{`\n`}오늘 뭐 읽지?</Text>
            <Text style={styles.aiSubtitle}>목록을 붙여넣고 오늘 상황을 말하면, 갈피가 그중 두 권을 골라 비교해 드려요.</Text>
          </View>
        ) : (
          <View style={styles.aiCopy}>
            <Text style={styles.aiLabel}>내 목록 × 동네 도서관 × AI 사서 갈피</Text>
            <Text accessibilityRole="header" style={[styles.aiTitle, wide && styles.aiTitleWide]}>읽고 싶은 책 중에서,{`\n`}오늘 빌릴 수 있는 책으로{`\n`}골라 드려요</Text>
            <Text style={[styles.aiSubtitle, styles.aiSubtitleGuest]}>도서관을 고르고 목록을 붙여넣으면, 지금 대출 가능한 책을 찾아 갈피가 오늘 상황에 맞는 책을 두 권까지 골라요. 가입 없이 해 볼 수 있어요.</Text>
          </View>
        )}
        <BookmarkMascot state="idle" size={wide ? 84 : 60} compact />
      </View>
      <Text testID="home-typing-prompt" aria-hidden style={styles.aiPromptText} numberOfLines={1}>
        예: {typedText}<Text style={{ opacity: cursorOn ? 1 : 0 }}>|</Text>
      </Text>
      <View style={[styles.aiActions, wide && styles.aiActionsWide]}>
        {isAuthenticated ? (
          <>
            <AppButton title="오늘 읽을 책 골라 받기" onPress={() => router.push(aiSearchHref())} />
            <AppButton title="읽고 싶은 책 목록 붙여넣기" variant="secondary" onPress={() => router.push('/library-import')} />
          </>
        ) : (
          <AppButton title="가입 없이 해 보기" style={wide ? styles.wideAction : undefined} onPress={() => router.push('/try')} accessibilityHint="도서관을 고르고 목록을 붙여넣는 화면으로 이동해요." />
        )}
      </View>
    </View>
  );
}
