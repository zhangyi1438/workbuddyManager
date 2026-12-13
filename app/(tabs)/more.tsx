import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { Badge, Card, SectionTitle, SegmentedControl } from '@/components/ui';

interface MenuItem {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
  colorKey: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple';
}

const WORKBENCH_ITEMS: MenuItem[] = [
  { title: '模型中心', subtitle: '可用模型目录、上下文、思考档位与倍率', icon: 'hardware-chip-outline', route: '/models', colorKey: 'info' },
  { title: '对话演练场', subtitle: '内置 AI 对话测试台，直连上游校验效果与扣费', icon: 'chatbubbles-outline', route: '/playground', colorKey: 'primary' },
  { title: '红包中心', subtitle: '批量生成拼手气 / 均分额度密钥与抽奖分享码', icon: 'gift-outline', route: '/red-packets', colorKey: 'danger' },
  { title: '任务与签到记录', subtitle: '猫猫旅行、活跃补偿、成长任务执行与每日计划', icon: 'checkmark-done-circle-outline', route: '/tasks', colorKey: 'success' },
  { title: '安全与 IP 管控', subtitle: '入站白/黑名单 CIDR、拦截日志与操作审计', icon: 'shield-checkmark-outline', route: '/security', colorKey: 'warning' },
  { title: '系统设置中心', subtitle: '多上游、核心配置、代理、备份、监控与更新', icon: 'settings-outline', route: '/settings', colorKey: 'purple' },
];

export default function MoreScreen() {
  const { colors, activeProfile, profiles, me, themeMode, setThemeMode, enterLocalMode, enterDemoMode, switchProfile, logout } = useApp();
  const router = useRouter();

  const resolveColor = (k: MenuItem['colorKey']) => {
    switch (k) {
      case 'success': return { fg: colors.success, bg: colors.successSoft };
      case 'warning': return { fg: colors.warning, bg: colors.warningSoft };
      case 'danger': return { fg: colors.danger, bg: colors.dangerSoft };
      case 'info': return { fg: colors.info, bg: colors.infoSoft };
      case 'purple': return { fg: colors.purple, bg: colors.purpleSoft };
      default: return { fg: colors.primary, bg: colors.primarySoft };
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.content}>
      {/* Active Server Card */}
      <Card style={styles.profileBanner}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="server-outline" size={24} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                {activeProfile?.name || 'WorkBuddy Manager'}
              </Text>
              <Badge
                small
                label={
                  activeProfile?.authMode === 'local'
                    ? '本机独立'
                    : activeProfile?.authMode === 'demo'
                      ? '示例数据'
                      : me?.role === 'admin'
                        ? '远程管理员'
                        : '远程只读'
                }
                tone={
                  activeProfile?.authMode === 'local'
                    ? 'success'
                    : activeProfile?.authMode === 'demo'
                      ? 'purple'
                      : 'info'
                }
              />
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 3 }} numberOfLines={1}>
              {activeProfile?.authMode === 'local'
                ? '手机端直连腾讯接口 · 无需电脑或服务器'
                : `${activeProfile?.baseUrl} · 用户 ${me?.username || '—'}`}
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 12 }}>
          <SegmentedControl
            value={activeProfile?.authMode === 'demo' ? 'demo' : activeProfile?.authMode === 'local' ? 'local' : 'remote'}
            onChange={(v) => {
              if (v === 'local') enterLocalMode();
              else if (v === 'demo') enterDemoMode();
              else logout();
            }}
            options={[
              { value: 'local', label: '本机独立运行' },
              { value: 'demo', label: '示例数据' },
              { value: 'remote', label: '连远程服务器' },
            ]}
          />
        </View>
      </Card>

      <SectionTitle title="全部功能模块" />
      <Card style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
        {WORKBENCH_ITEMS.map((item, idx) => {
          const tc = resolveColor(item.colorKey);
          return (
            <TouchableOpacity
              key={item.route}
              activeOpacity={0.72}
              onPress={() => router.push(item.route as never)}
              style={[
                styles.menuRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              ]}
            >
              <View style={[styles.menuIcon, { backgroundColor: tc.bg }]}>
                <Ionicons name={item.icon} size={20} color={tc.fg} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuTitle, { color: colors.text }]}>{item.title}</Text>
                <Text style={[styles.menuSub, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          );
        })}
      </Card>

      <SectionTitle title="外观主题" />
      <Card style={{ marginBottom: 16 }}>
        <SegmentedControl
          value={themeMode}
          onChange={setThemeMode}
          options={[
            { value: 'dark', label: '深色模式' },
            { value: 'light', label: '浅色模式' },
            { value: 'system', label: '跟随系统' },
          ]}
        />
      </Card>

      {profiles.length > 1 && (
        <>
          <SectionTitle title="快速切换服务器" />
          <Card style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
            {profiles.map((p, idx) => {
              const isCurrent = p.id === activeProfile?.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => !isCurrent && switchProfile(p)}
                  style={[
                    styles.menuRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <Ionicons
                    name={isCurrent ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={isCurrent ? colors.success : colors.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14 }}>{p.name}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{p.baseUrl}</Text>
                  </View>
                  <Badge small label={p.authMode === 'demo' ? '演示' : p.authMode} tone="muted" />
                </TouchableOpacity>
              );
            })}
          </Card>
        </>
      )}

      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() =>
          Alert.alert('退出登录', '确定断开当前服务器并返回登录页吗？', [
            { text: '取消', style: 'cancel' },
            { text: '退出', style: 'destructive', onPress: logout },
          ])
        }
        style={[styles.logoutBtn, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}
      >
        <Ionicons name="log-out-outline" size={18} color={colors.danger} />
        <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 14 }}>切换服务器 / 退出登录</Text>
      </TouchableOpacity>
      <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 14 }}>
        WorkBuddy Mobile v1.2.0 · 支持 OpenAI / Anthropic 双协议与工具调用
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 36 },
  profileBanner: { marginBottom: 16 },
  avatar: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  profileName: { fontSize: 16, fontWeight: '700' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  menuIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuTitle: { fontSize: 14, fontWeight: '700' },
  menuSub: { fontSize: 12, marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
  },
});
