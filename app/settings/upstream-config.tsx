import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { settingsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, InputField, SectionTitle } from '@/components/ui';
import type { UpstreamConfig } from '@/types/api';

export default function UpstreamConfigScreen() {
  const { colors, showToast } = useApp();
  const [cfg, setCfg] = useState<UpstreamConfig | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Editable core fields
  const [checkinEnabled, setCheckinEnabled] = useState(true);
  const [keepaliveEnabled, setKeepaliveEnabled] = useState(true);
  const [travelEnabled, setTravelEnabled] = useState(true);
  const [activityEnabled, setActivityEnabled] = useState(true);
  const [maxInFlight, setMaxInFlight] = useState('4');
  const [maxInFlightGlobal, setMaxInFlightGlobal] = useState('3');
  const [softRateMax, setSoftRateMax] = useState('600');
  const [adminEnabled, setAdminEnabled] = useState(true);
  const [globalEnabled, setGlobalEnabled] = useState(true);
  const [reasoningAsContent, setReasoningAsContent] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await settingsApi.upstream();
      setCfg(res);
      setCheckinEnabled(Boolean(res.schedule?.checkin_enabled));
      setKeepaliveEnabled(Boolean(res.schedule?.keepalive_enabled));
      setTravelEnabled(Boolean(res.schedule?.travel_enabled));
      setActivityEnabled(Boolean(res.schedule?.activity_enabled));
      setMaxInFlight(String(res.pool?.max_in_flight ?? 4));
      setMaxInFlightGlobal(String(res.pool?.max_in_flight_global ?? 3));
      setSoftRateMax(String(res.cooldown?.soft_rate_max ?? 600));
      setAdminEnabled(Boolean(res.admin?.enabled));
      setGlobalEnabled(Boolean(res.global?.enabled));
      setReasoningAsContent(res.reasoning_as_content ?? true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载上游配置失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await settingsApi.saveUpstream({
        reasoning_as_content: reasoningAsContent,
        schedule: {
          ...(cfg?.schedule || {}),
          checkin_enabled: checkinEnabled,
          keepalive_enabled: keepaliveEnabled,
          travel_enabled: travelEnabled,
          activity_enabled: activityEnabled,
        },
        pool: {
          ...(cfg?.pool || {}),
          max_in_flight: Number(maxInFlight) || 0,
          max_in_flight_global: Number(maxInFlightGlobal) || 0,
        },
        cooldown: {
          ...(cfg?.cooldown || {}),
          soft_rate_max: Number(softRateMax) || 600,
        },
        admin: { ...(cfg?.admin || {}), enabled: adminEnabled },
        global: { ...(cfg?.global || {}), enabled: globalEnabled },
      });
      setCfg(saved);
      showToast(saved.reload_hint || '上游配置已保存并触发重载', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    } finally {
      setSaving(false);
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
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>上游配置文件</Text>
          <Badge small label={cfg?.available ? '可读写' : '只读/不可用'} tone={cfg?.available ? 'success' : 'warning'} />
        </View>
        <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, marginTop: 6 }}>
          {cfg?.config_path || '—'} · 监听 {cfg?.listen || '—'}
        </Text>
      </Card>

      <SectionTitle title="上游自动任务开关" />
      <Card style={{ marginBottom: 14 }}>
        {[
          ['自动签到 (checkin)', checkinEnabled, setCheckinEnabled],
          ['凭据保活 (keepalive)', keepaliveEnabled, setKeepaliveEnabled],
          ['猫猫旅行 (travel)', travelEnabled, setTravelEnabled],
          ['活跃与补偿 (activity)', activityEnabled, setActivityEnabled],
        ].map(([label, val, setter], idx) => (
          <View
            key={label as string}
            style={[styles.switchRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
          >
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{label as string}</Text>
            <Switch
              value={val as boolean}
              onValueChange={setter as (v: boolean) => void}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
            />
          </View>
        ))}
      </Card>

      <SectionTitle title="并发与冷却参数" />
      <Card style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <InputField label="国内单号并发上限" value={maxInFlight} onChangeText={setMaxInFlight} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <InputField label="国际单号并发上限" value={maxInFlightGlobal} onChangeText={setMaxInFlightGlobal} keyboardType="number-pad" />
          </View>
        </View>
        <InputField label="软限流最大冷却秒数 (soft_rate_max)" value={softRateMax} onChangeText={setSoftRateMax} keyboardType="number-pad" />
      </Card>

      <SectionTitle title="高级特性" />
      <Card style={{ marginBottom: 16 }}>
        {[
          ['启用上游账号管理接口 (admin.enabled)', adminEnabled, setAdminEnabled],
          ['启用国际版路由 (global.enabled)', globalEnabled, setGlobalEnabled],
          ['正文为空时思考兜底输出 (reasoning_as_content)', reasoningAsContent, setReasoningAsContent],
        ].map(([label, val, setter], idx) => (
          <View
            key={label as string}
            style={[styles.switchRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
          >
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600', flex: 1, marginRight: 10 }}>
              {label as string}
            </Text>
            <Switch
              value={val as boolean}
              onValueChange={setter as (v: boolean) => void}
              trackColor={{ false: colors.borderStrong, true: colors.success }}
            />
          </View>
        ))}
      </Card>

      <Button title="保存上游配置" loading={saving} onPress={handleSave} icon="save-outline" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 36 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11 },
});
