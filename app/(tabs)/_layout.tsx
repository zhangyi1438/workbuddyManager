import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { RealmPill } from '@/components/ui';

export default function TabsLayout() {
  const { colors, activeProfile } = useApp();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgElevated },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        headerRightContainerStyle: { paddingRight: 14 },
        headerRight: () => <RealmPill />,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: 1,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '总览',
          headerTitle: activeProfile?.name || 'WorkBuddy Manager',
          tabBarIcon: ({ color, size }) => <Ionicons name="grid-outline" size={size - 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          title: '账号池',
          tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" size={size - 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="keys"
        options={{
          title: '密钥',
          tabBarIcon: ({ color, size }) => <Ionicons name="key-outline" size={size - 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="monitor"
        options={{
          title: '监控',
          tabBarIcon: ({ color, size }) => <Ionicons name="analytics-outline" size={size - 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: '工作台',
          tabBarIcon: ({ color, size }) => <Ionicons name="apps-outline" size={size - 2} color={color} />,
        }}
      />
    </Tabs>
  );
}
