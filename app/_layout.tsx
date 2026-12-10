import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/context/AppContext';
import { ToastBanner } from '@/components/ui';

function RootNavigator() {
  const { ready, authenticated, colors } = useApp();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const inLogin = segments[0] === 'login';
    if (!authenticated && !inLogin) {
      router.replace('/login');
    } else if (authenticated && inLogin) {
      router.replace('/(tabs)');
    }
  }, [ready, authenticated, segments, router]);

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
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="models" options={{ title: '模型中心' }} />
        <Stack.Screen name="playground" options={{ title: '对话演练场' }} />
        <Stack.Screen name="red-packets" options={{ title: '红包中心' }} />
        <Stack.Screen name="tasks" options={{ title: '任务与签到记录' }} />
        <Stack.Screen name="security" options={{ title: '安全与 IP 管控' }} />
        <Stack.Screen name="settings/index" options={{ title: '系统设置' }} />
        <Stack.Screen name="settings/upstreams" options={{ title: '多上游与分组' }} />
        <Stack.Screen name="settings/upstream-config" options={{ title: '上游核心配置' }} />
        <Stack.Screen name="settings/models-map" options={{ title: '模型映射与路由' }} />
        <Stack.Screen name="settings/proxies" options={{ title: '出口代理与线路池' }} />
        <Stack.Screen name="settings/tokens" options={{ title: '管理面 API 令牌' }} />
        <Stack.Screen name="settings/users" options={{ title: '管理用户与会话' }} />
        <Stack.Screen name="settings/backup" options={{ title: '数据备份与维护' }} />
        <Stack.Screen name="settings/watchdog" options={{ title: '页面改版监控' }} />
        <Stack.Screen name="settings/system" options={{ title: '系统更新与日志' }} />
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
