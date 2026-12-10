import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { Card } from '@/components/ui';

const SETTINGS_MENU = [
  { title: '多上游与账号池分组', sub: '配置多个 workbuddy2api 实例与联通性探测', icon: 'git-branch-outline', route: '/settings/upstreams' },
  { title: '上游核心配置', sub: '签到/保活定时、并发上限、熔断与管理端点开关', icon: 'options-outline', route: '/settings/upstream-config' },
  { title: '模型别名映射', sub: '将下游模型名无感路由到实际可用模型', icon: 'swap-horizontal-outline', route: '/settings/models-map' },
  { title: '出口代理与线路池', sub: '管理命名 HTTP/SOCKS5 代理线路与全局代理探测', icon: 'globe-outline', route: '/settings/proxies' },
  { title: '管理面 API 令牌', sub: '创建只读或管理员 Token 供脚本与看板调用', icon: 'code-working-outline', route: '/settings/tokens' },
  { title: '管理用户与会话安全', sub: '增删管理员/只读用户、一键吊销全部会话', icon: 'person-circle-outline', route: '/settings/users' },
  { title: '数据备份与库维护', sub: 'PostgreSQL 异地同步备份、SQLite 在线压缩', icon: 'cloud-upload-outline', route: '/settings/backup' },
  { title: '页面改版监控 (Watchdog)', sub: '监控上游活动页变更、LLM 判读与 QQ/邮件通知', icon: 'eye-outline', route: '/settings/watchdog' },
  { title: '系统更新与更新日志', sub: '检查管理端/上游版本、触发一键更新与查看 Changelog', icon: 'rocket-outline', route: '/settings/system' },
] as const;

export default function SettingsHubScreen() {
  const { colors } = useApp();
  const router = useRouter();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.content}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {SETTINGS_MENU.map((item, idx) => (
          <TouchableOpacity
            key={item.route}
            activeOpacity={0.75}
            onPress={() => router.push(item.route as never)}
            style={[
              styles.row,
              idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name={item.icon} size={19} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{item.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {item.sub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
          </TouchableOpacity>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
