import React from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/context/AppContext';
import { RealmPill, ToastBanner } from '@/components/ui';

function HeaderRightControls() {
  const { colors, setThemeMode } = useApp();
  const isDark = colors.mode === 'dark';

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <RealmPill />
      <TouchableOpacity
        hitSlop={8}
        activeOpacity={0.75}
        onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          backgroundColor: colors.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={17} color={colors.text} />
      </TouchableOpacity>
    </View>
  );
}

function RootNavigator() {
  const { ready, colors } = useApp();

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={colors.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bgElevated },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: 'WorkBuddy 精简版',
            headerRight: () => <HeaderRightControls />,
          }}
        />
      </Stack>
      <ToastBanner />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
