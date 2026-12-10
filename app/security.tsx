import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { securityApi, settingsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import {
  Badge,
  Button,
  Card,
  EmptyBox,
  InputField,
  SegmentedControl,
  SheetModal,
} from '@/components/ui';
import type { AuditLog, IpAccessLog, IpRule, SecurityConfig } from '@/types/api';
import { formatShortTime } from '@/utils/format';

export default function SecurityScreen() {
  const { colors, showToast } = useApp();
  const [tab, setTab] = useState<'rules' | 'access' | 'audit'>('rules');
  const [refreshing, setRefreshing] = useState(false);
  const [config, setConfig] = useState<SecurityConfig>({ enabled: false, mode: 'blacklist' });
  const [rules, setRules] = useState<IpRule[]>([]);
  const [accessLogs, setAccessLogs] = useState<IpAccessLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [addOpen, setAddOpen] = useState(false);
  const [kind, setKind] = useState<'allow' | 'deny'>('deny');
  const [cidr, setCidr] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const [cfg, rls, logs, audits] = await Promise.all([
        securityApi.config().catch(() => null),
        securityApi.rules().catch(() => []),
        securityApi.logs(100).catch(() => []),
        settingsApi.auditLogs(100).catch(() => ({ items: [] })),
      ]);
      if (cfg) setConfig(cfg);
      setRules(rls || []);
      setAccessLogs(logs || []);
      setAuditLogs(audits.items || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载安全配置失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const saveConfig = async (next: SecurityConfig) => {
    try {
      const saved = await securityApi.saveConfig(next);
      setConfig(saved);
      showToast('入站防护策略已保存', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    }
  };

  const handleAddRule = async () => {
    if (!cidr.trim()) {
      showToast('请输入 IP 或 CIDR 网段', 'warning');
      return;
    }
    try {
      await securityApi.addRule({ kind, cidr: cidr.trim(), note: note.trim() });
      setAddOpen(false);
      setCidr('');
      setNote('');
      showToast('规则已添加', 'success');
      load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '添加失败', 'danger');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.topBar, { backgroundColor: colors.bgElevated, borderBottomColor: colors.border }]}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'rules', label: 'IP 规则' },
            { value: 'access', label: '拦截日志' },
            { value: 'audit', label: '操作审计' },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {tab === 'rules' && (
          <View>
            <Card style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>启用入站 IP 防护</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                    在网关入口按白/黑名单过滤非法来源 IP
                  </Text>
                </View>
                <Switch
                  value={config.enabled}
                  onValueChange={(enabled) => saveConfig({ ...config, enabled })}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                />
              </View>
              <SegmentedControl
                value={config.mode}
                onChange={(mode) => saveConfig({ ...config, mode })}
                options={[
                  { value: 'blacklist', label: '黑名单模式（拦截命中）' },
                  { value: 'whitelist', label: '白名单模式（仅放行）' },
                ]}
              />
            </Card>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>规则清单 ({rules.length})</Text>
              <Button title="添加规则" size="sm" icon="add" onPress={() => setAddOpen(true)} />
            </View>

            {rules.length === 0 ? (
              <EmptyBox icon="shield-outline" title="暂无 IP 规则" />
            ) : (
              rules.map((r) => (
                <Card key={r.id} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Badge small label={r.kind === 'allow' ? '放行' : '拦截'} tone={r.kind === 'allow' ? 'success' : 'danger'} />
                        <Text style={{ color: colors.text, fontFamily: 'monospace', fontWeight: '700', fontSize: 14 }}>
                          {r.cidr}
                        </Text>
                      </View>
                      {!!r.note && <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>{r.note}</Text>}
                    </View>
                    <TouchableOpacity
                      onPress={async () => {
                        await securityApi.removeRule(r.id);
                        showToast('规则已删除', 'success');
                        load();
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                </Card>
              ))
            )}
          </View>
        )}

        {tab === 'access' && (
          <View>
            {accessLogs.length === 0 ? (
              <EmptyBox title="暂无访问/拦截记录" />
            ) : (
              accessLogs.map((l) => (
                <Card key={l.id} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge small label={l.blocked ? '已拦截' : '放行'} tone={l.blocked ? 'danger' : 'success'} />
                      <Text style={{ color: colors.text, fontFamily: 'monospace', fontWeight: '700', fontSize: 13 }}>
                        {l.ip}
                      </Text>
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatShortTime(l.ts)}</Text>
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 5 }}>
                    {l.path} {l.reason ? `· 原因: ${l.reason}` : ''}
                  </Text>
                </Card>
              ))
            )}
          </View>
        )}

        {tab === 'audit' && (
          <View>
            {auditLogs.length === 0 ? (
              <EmptyBox title="暂无审计日志" />
            ) : (
              auditLogs.map((a) => (
                <Card key={a.id} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge small label={a.action} tone="purple" />
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{a.actor}</Text>
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatShortTime(a.ts)}</Text>
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 5 }}>
                    目标：{a.target} · {a.detail}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>IP: {a.ip}</Text>
                </Card>
              ))
            )}
          </View>
        )}
      </ScrollView>

      <SheetModal visible={addOpen} onClose={() => setAddOpen(false)} title="新增 IP 规则">
        <SegmentedControl
          value={kind}
          onChange={setKind}
          options={[
            { value: 'deny', label: '黑名单拦截 (Deny)' },
            { value: 'allow', label: '白名单放行 (Allow)' },
          ]}
          style={{ marginBottom: 12 }}
        />
        <InputField
          label="IP 或 CIDR 网段"
          value={cidr}
          onChangeText={setCidr}
          placeholder="例如 192.168.1.0/24 或 1.2.3.4"
          autoCapitalize="none"
        />
        <InputField label="备注" value={note} onChangeText={setNote} placeholder="可选说明" />
        <Button title="保存规则" onPress={handleAddRule} icon="checkmark" />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  content: { padding: 14, paddingBottom: 32 },
});
