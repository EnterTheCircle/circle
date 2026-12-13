import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Default true. Pass false when the screen already owns a FlatList/ScrollView. */
  scroll?: boolean;
  keyboardVerticalOffset?: number;
};

/** Keeps focused inputs above the keyboard on iOS/Android. */
export function KeyboardScreen({
  children,
  style,
  contentContainerStyle,
  scroll = true,
  keyboardVerticalOffset,
}: Props) {
  const insets = useSafeAreaInsets();
  const offset =
    keyboardVerticalOffset ?? (Platform.OS === 'ios' ? Math.max(insets.top, 8) : 0);

  return (
    <KeyboardAvoidingView
      style={[styles.flex, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={offset}
    >
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={contentContainerStyle}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, contentContainerStyle]}>{children}</View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
