import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { systemApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import type { Changelog, UpdateCheck, UpdateStatus, Versions } from '@/types/api';

export default function SystemSettingsScreen() {
  const { colors, showToast } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [versions, setVersions] = useState<Versions | null>(null);
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [changelog, setChangelog] = useState<Changelog | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async (forceCheck = false) => {
    try {
      const [v, c, s, ch] = await Promise.all([
        systemApi.versions().catch(() => null),
        systemApi.checkUpdate(forceCheck).catch(() => null),
        systemApi.updateStatus().catch(() => null),
        systemApi.changelog().catch(() => null),
      ]);
      if (v) setVersions(v);
      if (c) setCheck(c);
      if (s) setStatus(s);
      if (ch) setChangelog(ch);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载系统版本失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load(false);
  }, [load]);

  const handleUpdate = (target: 'manager' | 'upstream' | 'both') => {
    Alert.alert('确认触发一键更新', `服务端将下载官方 Release 包、核验 SHA-256 摘要并自动重启。确定更新 (${target}) 吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '立即更新',
        onPress: async () => {
          try {
            const r = await systemApi.startUpdate(target);
            showToast(r.message, 'success');
            load(false);
          } catch (e: unknown) {
            showToast(e instanceof Error ? e.message : '触发更新失败', 'danger');
          }
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load(true);
            setRefreshing(false);
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Card style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <View>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>
              WorkBuddy Manager {versions?.manager || status?.version || '—'}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
              上游状态：{versions?.upstream_connected ? `已连接 (${versions.upstream_accounts ?? 0} 账号)` : '未连接'}
            </Text>
          </View>
          <Badge
            label={check?.has_any ? '有新版本' : '已是最新'}
            tone={check?.has_any ? 'warning' : 'success'}
          />
        </View>

        {check && (
          <View style={[styles.verBox, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              管理端：{check.manager.current} → 最新 {check.manager.latest}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
              上游网关：{check.upstream.current} → 最新 {check.upstream.latest}
            </Text>
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button
            title={checking ? '检查中...' : '检查更新'}
            size="sm"
            variant="soft"
            tone="info"
            icon="refresh-outline"
            loading={checking}
            style={{ flex: 1 }}
            onPress={async () => {
              setChecking(true);
              await load(true);
              setChecking(false);
              showToast('已完成版本检测', 'success');
            }}
          />
          <Button
            title="更新管理端"
            size="sm"
            tone="primary"
            icon="rocket-outline"
            style={{ flex: 1 }}
            onPress={() => handleUpdate('manager')}
          />
        </View>
      </Card>

      <SectionTitle title="更新日志 (Changelog)" />
      {(changelog?.versions || []).slice(0, 6).map((ver) => (
        <Card key={ver.version} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>{ver.version}</Text>
              {ver.version === changelog?.current && <Badge small label="当前版本" tone="primary" />}
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{ver.date}</Text>
          </View>
          {ver.sections.map((sec) => (
            <View key={sec.title} style={{ marginBottom: 6 }}>
              <Badge small label={sec.title} tone={sec.title === '新增' ? 'success' : sec.title === '修复' ? 'warning' : 'info'} />
              {sec.items.map((it, idx) => (
                <Text key={idx} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
                  • {it.text}
                </Text>
              ))}
            </View>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  verBox: { borderRadius: 10, borderWidth: 1, padding: 10 },
});
