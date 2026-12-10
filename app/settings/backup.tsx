import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { maintenanceApi, pgSyncApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, InputField, SectionTitle, StatTile } from '@/components/ui';
import type { DatabaseStatus, PgSyncConfig, PgSyncStatus } from '@/types/api';
import { formatBytes, formatDateTime, formatNumber } from '@/utils/format';

export default function BackupSettingsScreen() {
  const { colors, showToast } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [pgCfg, setPgCfg] = useState<PgSyncConfig | null>(null);
  const [pgStatus, setPgStatus] = useState<PgSyncStatus | null>(null);
  const [dbStatus, setDbStatus] = useState<DatabaseStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState('5432');
  const [dbname, setDbname] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState('60');

  const load = useCallback(async () => {
    try {
      const [pg, db] = await Promise.all([
        pgSyncApi.config().catch(() => null),
        maintenanceApi.database().catch(() => null),
      ]);
      if (pg) {
        setPgCfg(pg.config);
        setPgStatus(pg.status);
        setEnabled(pg.config.enabled);
        setHost(pg.config.host || '');
        setPort(String(pg.config.port || 5432));
        setDbname(pg.config.dbname || '');
        setUser(pg.config.user || '');
        setPassword(pg.config.password || '');
        setIntervalMinutes(String(pg.config.interval_minutes || 60));
      }
      if (db) setDbStatus(db);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载备份与库信息失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const formPayload = (): Partial<PgSyncConfig> => ({
    enabled,
    host: host.trim(),
    port: Number(port) || 5432,
    dbname: dbname.trim(),
    user: user.trim(),
    password,
    interval_minutes: Number(intervalMinutes) || 0,
  });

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
      <SectionTitle title="本地 SQLite 数据库维护" />
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
        <StatTile label="主库大小" value={formatBytes(dbStatus?.db_bytes)} sub={`WAL ${formatBytes(dbStatus?.wal_bytes)}`} tone="info" />
        <StatTile label="请求日志行数" value={formatNumber(dbStatus?.tables.request_logs)} sub={`抓包 ${formatNumber(dbStatus?.tables.tap_turns)} 轮`} tone="primary" />
      </View>
      <Card style={{ marginBottom: 16 }}>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10 }}>
          上次维护：{dbStatus?.last ? `${dbStatus.last.kind} · 节省 ${formatBytes(dbStatus.last.saved_bytes)} (${formatDateTime(dbStatus.last.at)})` : '暂无记录'}
        </Text>
        <Button
          title={busy ? '压缩中...' : '立即执行数据库在线压缩 (VACUUM)'}
          variant="soft"
          tone="info"
          icon="contract-outline"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              const r = await maintenanceApi.compact();
              showToast(`压缩完成，节省 ${formatBytes(r.saved_bytes)}`, 'success');
              await load();
            } catch (e: unknown) {
              showToast(e instanceof Error ? e.message : '压缩失败', 'danger');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Card>

      <SectionTitle title="PostgreSQL 异地备份" />
      <Card style={{ marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <View>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>启用定时自动备份</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              上次导出：{formatDateTime(pgCfg?.last_export_at)}
            </Text>
          </View>
          <Switch value={enabled} onValueChange={setEnabled} trackColor={{ false: colors.borderStrong, true: colors.primary }} />
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 2 }}>
            <InputField label="PG 主机" value={host} onChangeText={setHost} autoCapitalize="none" placeholder="pg.example.com" />
          </View>
          <View style={{ flex: 1 }}>
            <InputField label="端口" value={port} onChangeText={setPort} keyboardType="number-pad" />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <InputField label="数据库名" value={dbname} onChangeText={setDbname} autoCapitalize="none" />
          </View>
          <View style={{ flex: 1 }}>
            <InputField label="用户名" value={user} onChangeText={setUser} autoCapitalize="none" />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 2 }}>
            <InputField label="密码" value={password} onChangeText={setPassword} secureTextEntry placeholder="留掩码则不修改" />
          </View>
          <View style={{ flex: 1 }}>
            <InputField label="间隔(分)" value={intervalMinutes} onChangeText={setIntervalMinutes} keyboardType="number-pad" />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title="测试连接"
            size="sm"
            variant="soft"
            tone="info"
            style={{ flex: 1 }}
            onPress={async () => {
              try {
                const r = await pgSyncApi.test(formPayload());
                showToast(r.ok ? `${r.message} (${r.server_version || ''})` : r.message, r.ok ? 'success' : 'danger');
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '连接测试失败', 'danger');
              }
            }}
          />
          <Button
            title="保存配置"
            size="sm"
            style={{ flex: 1 }}
            onPress={async () => {
              try {
                await pgSyncApi.save(formPayload());
                showToast('备份配置已保存', 'success');
                load();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '保存失败', 'danger');
              }
            }}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Button
            title="立即推送备份"
            size="sm"
            variant="soft"
            tone="success"
            icon="cloud-upload-outline"
            style={{ flex: 1 }}
            onPress={async () => {
              try {
                const r = await pgSyncApi.exportData();
                showToast(r.message, 'success');
                load();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '导出失败', 'danger');
              }
            }}
          />
          <Button
            title="从 PG 恢复"
            size="sm"
            variant="soft"
            tone="danger"
            icon="cloud-download-outline"
            style={{ flex: 1 }}
            onPress={() =>
              Alert.alert('危险操作：从 PG 恢复', '恢复会覆盖当前本地数据库，确定继续吗？', [
                { text: '取消', style: 'cancel' },
                {
                  text: '确认恢复',
                  style: 'destructive',
                  onPress: async () => {
                    const r = await pgSyncApi.importData();
                    showToast(r.message, 'success');
                    load();
                  },
                },
              ])
            }
          />
        </View>
      </Card>

      {pgStatus && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>最近同步状态</Text>
            <Badge small label={pgStatus.running ? '同步中' : pgStatus.ok ? '成功' : '空闲'} tone={pgStatus.ok ? 'success' : 'muted'} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 6 }}>
            {pgStatus.step} · 表 {pgStatus.tables_done}/{pgStatus.tables_total} · {formatNumber(pgStatus.rows)} 行
          </Text>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 36 },
});
