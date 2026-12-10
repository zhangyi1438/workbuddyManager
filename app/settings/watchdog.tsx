import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { watchdogApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import type { WatchdogStatus } from '@/types/api';
import { formatDateTime } from '@/utils/format';

export default function WatchdogSettingsScreen() {
  const { colors, showToast } = useApp();
  const [data, setData] = useState<WatchdogStatus | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await watchdogApi.status();
      setData(res);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载页面监控状态失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (enabled: boolean) => {
    try {
      await watchdogApi.saveConfig({ enabled });
      showToast(enabled ? '已启用页面监控' : '已关闭页面监控', 'success');
      load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    }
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
            await load();
            setRefreshing(false);
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Card style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>上游网页改版监控 (Watchdog)</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>
              每 {data?.config.interval_minutes ?? 30} 分钟巡检 · 上次 {formatDateTime(data?.state.last_run_at)}
            </Text>
          </View>
          <Switch
            value={!!data?.config.enabled}
            onValueChange={toggle}
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          <Badge small label={`通知时机: ${data?.config.notify_on || 'claimable'}`} tone="info" />
          <Badge small label={`LLM 判读: ${data?.config.llm.enabled ? '开' : '关'}`} tone={data?.config.llm.enabled ? 'purple' : 'muted'} />
          <Badge small label={`邮件通知: ${data?.config.mail.enabled ? '开' : '关'}`} tone={data?.config.mail.enabled ? 'success' : 'muted'} />
          <Badge small label={`QQ 通知: ${data?.config.qq.enabled ? '开' : '关'}`} tone={data?.config.qq.enabled ? 'success' : 'muted'} />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Button
            title={running ? '检测中...' : '立即检测一次'}
            size="sm"
            icon="play-outline"
            loading={running}
            style={{ flex: 1 }}
            onPress={async () => {
              setRunning(true);
              try {
                const r = await watchdogApi.run();
                showToast(
                  r.changed?.length ? `检测到 ${r.changed.length} 个页面变化` : '检测完成，目标页面均无变化',
                  r.changed?.length ? 'warning' : 'success',
                );
                await load();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '检测失败', 'danger');
              } finally {
                setRunning(false);
              }
            }}
          />
          <Button
            title="重置基线"
            size="sm"
            variant="soft"
            tone="warning"
            onPress={async () => {
              const r = await watchdogApi.resetBaseline();
              showToast(r.message || '基线已重置', 'success');
              load();
            }}
          />
        </View>
      </Card>

      <SectionTitle title={`监控目标 (${data?.config.targets.length ?? 0})`} />
      {(data?.config.targets || []).map((t) => {
        const res = data?.state.last_result?.targets?.find((x) => x.name === t.name);
        return (
          <Card key={t.name} style={{ marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{t.name}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Badge small label={t.kind} tone="info" />
                {res && (
                  <Badge
                    small
                    label={res.status}
                    tone={res.status === 'changed' ? 'warning' : res.status === 'error' ? 'danger' : 'success'}
                  />
                )}
              </View>
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, marginTop: 4 }} numberOfLines={1}>
              {t.url}
            </Text>
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
});
