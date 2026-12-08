import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_POLICY } from '@/src/constants/privacyPolicy';
import { Spacing, Typography } from '@/src/styles/designTokens';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';

export default function PrivacyScreen() {
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const text = { color: c.text };

  return (
    <ScrollView style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.xl) }]}>
      <Text style={[Typography.body, text]}>
        Read On Me는 서비스를 운영하는 데 꼭 필요한 정보만 처리해요. 어떤 정보를 왜, 얼마나 보관하는지 아래에 적어 두었어요.
      </Text>
      <Text style={[Typography.caption, { color: c.inkSoft }]}>시행일: {PRIVACY_EFFECTIVE_DATE}</Text>
      {PRIVACY_POLICY.map(section => (
        <View key={section.title} style={styles.section}>
          <Text accessibilityRole="header" style={[Typography.section, text]}>{section.title}</Text>
          {section.body.map((block, index) => typeof block === 'string'
            ? <Text key={index} style={[Typography.body, text]}>{block}</Text>
            : (
              <View key={index} style={styles.list}>
                {block.map(item => (
                  <View key={item} style={styles.item}>
                    <Text style={[Typography.body, text]} aria-hidden>·</Text>
                    <Text style={[Typography.body, text, styles.itemText]}>{item}</Text>
                  </View>
                ))}
              </View>
            ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg, gap: Spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  section: { gap: Spacing.xs },
  list: { gap: Spacing.xxs },
  item: { flexDirection: 'row', gap: Spacing.xs },
  itemText: { flex: 1 },
});
