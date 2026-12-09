import { useHeaderHeight } from '@react-navigation/elements';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { SCREEN_LAYOUT } from '@/src/styles/screenLayout';
import { Spacing, Typography } from '@/src/styles/designTokens';

export default function AuthScreen({ title, description, children, compact = false }: {
  title: string;
  description: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const theme = useColorScheme() ?? 'light';
  const c = Colors[theme];
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: c.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, compact && styles.compactScroll, { paddingBottom: Spacing.xl + insets.bottom }]}>
        <View style={[styles.content, compact && styles.compactContent]}>
          <Text style={[styles.wordmark, compact && styles.compactWordmark, { color: c.text }]}>Read On Me</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={[styles.description, compact && styles.compactDescription, { color: c.inkSoft }]}>{description}</Text>
          <View style={[styles.form, compact && styles.compactForm]}>{children}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: SCREEN_LAYOUT.gutter, paddingTop: Spacing.lg },
  content: { width: '100%', maxWidth: SCREEN_LAYOUT.formMaxWidth, alignSelf: 'center', flexGrow: 1, justifyContent: 'center', paddingVertical: Spacing.lg },
  wordmark: { ...Typography.display, fontStyle: Platform.OS === 'android' ? 'normal' : 'italic', letterSpacing: -0.5, textAlign: 'center', marginBottom: Spacing.xl },
  title: { ...Typography.display, textAlign: 'center', marginBottom: Spacing.xs },
  description: { ...Typography.body, textAlign: 'center', marginBottom: Spacing.xl },
  form: { gap: Spacing.md },
  compactScroll: { paddingTop: Spacing.sm },
  compactContent: { paddingVertical: Spacing.sm },
  compactWordmark: { marginBottom: Spacing.md },
  compactDescription: { marginBottom: Spacing.lg },
  compactForm: { gap: Spacing.sm },
});
