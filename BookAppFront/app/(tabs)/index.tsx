import React, { useState } from 'react';
import {
  Platform,
  TouchableOpacity,
  ScrollView,
  Modal,
  View,
  Text,
} from 'react-native';
import { Bell } from 'lucide-react-native';
import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useSelector } from 'react-redux';
import { RootState } from '@/src/store';
import { useHomeBooks, calcAgeGroup } from '@/hooks/useHomeBooks';
import { getHomeScreenStyles } from '@/src/styles/HomeScreen.styles';
import { recommendationCriteria } from '@/src/types/homeRecommendations';
import BookCarousel from '@/components/BookCarousel';
import AppButton from '@/components/ui/AppButton';
import HomeAiPrompt from '@/components/HomeAiPrompt';
import GalpiAvailability from '@/components/GalpiAvailability';
import HomeBookCollection from '@/components/HomeBookCollection';
import HomeGalpiExample from '@/components/HomeGalpiExample';
import HomeRecentBooks from '@/components/HomeRecentBooks';
import TabScreen, { TabHeader } from '@/components/TabScreen';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useWideLayout } from '@/hooks/useWideLayout';
import { Colors } from '@/constants/Colors';

const homeUrl = 'https://read-on-me-beta.pages.dev/';
const shareTitle = 'Read On Me · 읽고 싶은 책 중 오늘 빌릴 수 있는 책에서 골라 드려요';
const shareDescription = '동네 도서관을 고르고 읽고 싶은 책 목록을 붙여넣으세요. 지금 대출 가능한 책 가운데 AI 사서 갈피가 오늘 상황에 맞는 책을 두 권까지 골라 드려요. 가입 없이 해 볼 수 있어요.';

export default function HomeScreen() {
  const [modalVisible, setModalVisible] = useState(false);

  const { user, isAuthenticated } = useSelector((state: RootState) => state.auth);
  const { unreadCount } = useSelector((state: RootState) => state.notifications);
  const birthYear = user?.birth_year;
  const { popular, recommendations } = useHomeBooks(isAuthenticated ? user?.id : undefined, isAuthenticated ? birthYear : undefined);

  const colorScheme = useColorScheme() ?? 'dark';
  const styles = getHomeScreenStyles(colorScheme);
  const c = Colors[colorScheme];
  const hasUnreadNotifications = unreadCount > 0;
  const wide = useWideLayout();
  const wideGuest = wide && !isAuthenticated;
  const wideMember = wide && isAuthenticated;

  const now = new Date();
  const issueLabel = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;

  const feed = (
    <>
      {/* ── 개인 추천 ── */}
      {isAuthenticated && (
        <View testID="home-recommendations">
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>다음엔 이런 책 어때요?</Text>
            <AppButton title="추천 기준" variant="ghost" compact onPress={() => setModalVisible(true)} />
          </View>
          <View style={styles.sectionDivider} />
          <BookCarousel
            title=""
            books={recommendations.books}
            loading={recommendations.loading}
            error={recommendations.error} onRetry={recommendations.retry} loadingLabel="추천 책 목록을 불러오고 있어요"
            lookupCovers
            emptyMessage="아직 추천할 책을 찾지 못했어요"
          />
          {!recommendations.loading && !recommendations.error && recommendations.books.length === 0 && (
            <AppButton title="내 서재 보기" variant="ghost" compact onPress={() => router.push('/my-library')} />
          )}
        </View>
      )}

      <HomeRecentBooks />

      {/* ── 인기 책 (도서관 정보나루) ── */}
      <View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {isAuthenticated && user?.birth_year
              ? `${calcAgeGroup(user.birth_year)}대에게 인기인 책`
              : '이달의 인기 책'}
          </Text>
          {popular.books.length > 0 && (
            <Text style={styles.sectionCount}>{popular.books.length}권</Text>
          )}
        </View>
        {popular.books[0]?.loanRanking && (
          <Text style={styles.birthYearHint}>
            {[
              popular.books[0].loanRanking.source,
              popular.books[0].loanRanking.date && `${popular.books[0].loanRanking.date} 기준`,
              popular.books[0].loanRanking.ageGroup ? `${popular.books[0].loanRanking.ageGroup}대` : '전체 연령',
            ].filter(Boolean).join(' · ')}
          </Text>
        )}
        {isAuthenticated && !user?.birth_year && (
          <Text style={styles.birthYearHint}>
            출생연도를 설정하면 나이대에 맞는 인기 책을 볼 수 있어요
          </Text>
        )}
        <View style={styles.sectionDivider} />
        <BookCarousel
          title=""
          books={popular.books}
          loading={popular.loading}
          error={popular.error} onRetry={popular.retry} loadingLabel="인기 책 목록을 불러오고 있어요"
        />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        <AppButton title="의견 보내기" compact variant="ghost" onPress={() => router.push('/feedback')} />
        <AppButton title="개인정보처리방침" compact variant="ghost" onPress={() => router.push('/privacy')} />
      </View>
    </>
  );

  return (
    <TabScreen testID="home-tab-screen">
    {Platform.OS === 'web' ? (
      <Head>
        <title>{shareTitle}</title>
        <meta name="description" content={shareDescription} />
        <link rel="canonical" href={homeUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Read On Me" />
        <meta property="og:locale" content="ko_KR" />
        <meta property="og:title" content={shareTitle} />
        <meta property="og:description" content={shareDescription} />
        <meta property="og:url" content={homeUrl} />
        <meta property="og:image" content={`${homeUrl}galpi-share-card.png`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="Read On Me. 다음에 읽을 한 권, 갈피와 함께." />
        <meta name="twitter:card" content="summary_large_image" />
      </Head>
    ) : null}
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

      {/* ── Masthead ── */}
      <TabHeader title="Read On Me">
        <View style={styles.mastheadRight}>
          {isAuthenticated ? (
            <TouchableOpacity
              onPress={() => router.push('/notifications')}
              style={styles.notificationBellButton}
              accessibilityLabel="알림 확인"
            >
              <Bell size={22} color={c.text} aria-hidden />
              {hasUnreadNotifications && <View style={styles.notificationDot} />}
            </TouchableOpacity>
          ) : (
            <View style={styles.authButtons}>
              {/* 360px 폭 휴대폰에서도 로고와 한 줄에 들어가도록 좌우 여백을 줄인다. */}
              <AppButton title="로그인" variant="secondary" compact style={styles.authButton} onPress={() => router.push('/auth/login')} />
              {/* 첫 화면의 검정 주 버튼은 소개의 체험 버튼 하나만 둔다. */}
              <AppButton title="회원가입" compact style={styles.authButton} variant="secondary" onPress={() => router.push('/auth/register')} />
            </View>
          )}
        </View>
      </TabHeader>

      {/* ── Issue Bar ── */}
      <View style={styles.issueBar}>
        <Text style={styles.issueBarText}>{issueLabel} · Read On Me</Text>
        <Text style={styles.issueBarText}>다음에 읽을 한 권</Text>
      </View>

      {/* 가입 전 체험의 대출 확인은 갈피 없이도 되므로, 비로그인 첫 화면은 갈피 상태와 상관없이 보인다. */}
      {wideGuest ? (
        <>
          <View style={styles.wideHero}>
            <View style={styles.wideHeroColumn}><HomeAiPrompt wide /></View>
            {/* 예시는 미리 정한 내용이라 갈피 상태와 상관없이 오른쪽 칸을 채운다. */}
            <View style={styles.wideColumn}><HomeGalpiExample wide /></View>
          </View>
        </>
      ) : wideMember ? null : (
        <>
          {!isAuthenticated && <HomeAiPrompt />}
          <GalpiAvailability>
            {isAuthenticated && <HomeAiPrompt />}
            {!isAuthenticated && <HomeGalpiExample />}
            {/* 가입 전에는 로그인이 필요한 갈피 검색으로 이어지므로, 체험 하나만 남긴다. */}
            {isAuthenticated && <HomeBookCollection />}
          </GalpiAvailability>
        </>
      )}
      {wideMember ? (
        // 데스크탑: 갈피 묻기를 왼쪽에 붙여 두고, 추천·최근 본 책·인기 책은 오른쪽에 이어 둔다.
        <View style={styles.wideHero}>
          <View style={styles.wideHeroColumn}>
            <GalpiAvailability>
              <HomeAiPrompt />
              <HomeBookCollection />
            </GalpiAvailability>
          </View>
          <View style={styles.wideColumn}>{feed}</View>
        </View>
      ) : feed}

      {/* ── Modal ── */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={isAuthenticated && modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.centeredView}>
          <View style={styles.modalView}>
            <Text style={styles.modalTitle}>추천 기준</Text>
            <Text style={styles.modalText}>
              {recommendationCriteria[recommendations.basis]}
            </Text>
            <AppButton title="닫기" onPress={() => setModalVisible(false)} />
          </View>
        </View>
      </Modal>

    </ScrollView>
    </TabScreen>
  );
}
