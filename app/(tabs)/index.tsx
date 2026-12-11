import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { accountApi, accountRiskApi, statsApi, upstreamApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { MiniBarChart, Sparkline } from '@/components/Charts';
import { Badge, Button, Card, ProgressBar, SectionTitle, StatTile } from '@/components/ui';
import type { Account, AccountRiskEvent, StatsRealtime, StatsSummary, UpstreamStatus, UsagePoint } from '@/types/api';
import { formatCredits, formatDuration, formatMoney, formatNumber, formatTokens } from '@/utils/format';
import {
  DEFAULT_GATEWAY_PORT,
  detectDeviceLocalIp,
  getSavedGatewayPort,
  resolveEndpointInfo,
} from '@/utils/network';

export default function DashboardScreen() {
  const { colors, realm, activeProfile, enterDemoMode, showToast, gateway, refreshGatewayStatus } = useApp();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<UpstreamStatus | null>(null);
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [realtime, setRealtime] = useState<StatsRealtime | null>(null);
  const [daily, setDaily] = useState<UsagePoint[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [risks, setRisks] = useState<AccountRiskEvent[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [localIp, setLocalIp] = useState('获取中...');
  const [localPort, setLocalPort] = useState<number>(DEFAULT_GATEWAY_PORT);

  const load = useCallback(async () => {
    try {
      const [st, sum, rt, dy, accs, rsk] = await Promise.all([
        upstreamApi.status().catch(() => null),
        statsApi.summary(realm).catch(() => null),
        statsApi.realtime(1).catch(() => null),
        statsApi.daily(7, realm).catch(() => []),
        accountApi.list().catch(() => null),
        accountRiskApi.list(realm).catch(() => ({ items: [], total: 0 })),
      ]);
      if (st) setStatus(st);
      if (sum) setSummary(sum);
      if (rt) setRealtime(rt);
      setDaily(dy || []);
      if (accs) setAccounts(accs.accounts.filter((a) => (a.realm ?? 'cn') === realm));
      setRisks(rsk.items || []);
      const [ip, port] = await Promise.all([detectDeviceLocalIp(), getSavedGatewayPort(), refreshGatewayStatus()]);
      setLocalIp(ip);
      setLocalPort(port);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载仪表盘失败', 'danger');
    }
  }, [realm, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  // Lightweight realtime refresh every 8 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      statsApi.realtime(1).then(setRealtime).catch(() => {});
    }, 8000);
    return () => clearInterval(timer);
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const pool = status?.realm_totals?.[realm] ?? {
    total: status?.total ?? accounts.length,
    healthy: status?.healthy ?? 0,
    cooling: status?.cooling ?? 0,
    disabled: status?.disabled ?? 0,
    in_flight_full: status?.in_flight_full ?? 0,
  };

  const totalCredits = accounts.reduce((sum, a) => sum + (a.credits ?? 0), 0);
  const soonExpiring = accounts.filter((a) => !a.is_expired && a.remain_seconds > 0 && a.remain_seconds < 86400 * 5);
  const needRelogin = accounts.filter((a) => a.needs_relogin || a.is_expired);

  const runQuickAction = async (kind: 'checkin' | 'credits' | 'restart') => {
    setBusyAction(kind);
    try {
      if (kind === 'checkin') {
        const res = await accountApi.checkinAll();
        showToast(`批量签到完成：新签 ${res.succeeded}，今日已签 ${res.already}`, 'success');
      } else if (kind === 'credits') {
        const res = await accountApi.refreshCredits(true);
        showToast(`积分已刷新：${res.succeeded}/${res.total} 成功`, 'success');
      } else {
        const res = await accountApi.restart();
        showToast(res.message || '已触发上游重载', 'success');
      }
      await load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAckRisk = async (id: string) => {
    try {
      await accountRiskApi.acknowledge(id);
      setRisks((prev) => prev.filter((r) => r.id !== id));
      showToast('已确认该风险提醒', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {/* Connection & Live Telemetry Hero */}
      <Card style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              style={[
                styles.pulseDot,
                { backgroundColor: status?.connected ? colors.success : colors.danger },
              ]}
            />
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              {activeProfile?.authMode === 'local'
                ? '本机独立引擎就绪（脱离电脑）'
                : status?.connected
                  ? '上游网关运行正常'
                  : '上游网关未连接'}
            </Text>
          </View>
          <Badge
            label={
              activeProfile?.authMode === 'local'
                ? '本机直连'
                : activeProfile?.authMode === 'demo'
                  ? '示例数据'
                  : `黏性会话 ${status?.sticky_sessions ?? 0}`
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

        <View style={styles.liveRow}>
          <View style={styles.liveCol}>
            <Text style={[styles.liveNum, { color: colors.primary }]}>{realtime?.rpm_60 ?? 0}</Text>
            <Text style={[styles.liveLbl, { color: colors.textMuted }]}>实时 RPM</Text>
          </View>
          <View style={[styles.liveDiv, { backgroundColor: colors.border }]} />
          <View style={styles.liveCol}>
            <Text style={[styles.liveNum, { color: colors.info }]}>
              {realtime?.inflight ?? 0}
              {realtime?.capacity ? `/${realtime.capacity}` : ''}
            </Text>
            <Text style={[styles.liveLbl, { color: colors.textMuted }]}>并发在途</Text>
          </View>
          <View style={[styles.liveDiv, { backgroundColor: colors.border }]} />
          <View style={styles.liveCol}>
            <Text style={[styles.liveNum, { color: colors.success }]}>
              {pool.healthy}/{pool.total}
            </Text>
            <Text style={[styles.liveLbl, { color: colors.textMuted }]}>健康账号</Text>
          </View>
        </View>

        {!!realtime?.series?.rpm?.length && (
          <View style={{ marginTop: 10 }}>
            <Sparkline values={realtime.series.rpm} color={colors.primary} height={38} />
          </View>
        )}

        <View style={{ marginTop: 10 }}>
          <View style={styles.poolMetaRow}>
            <Text style={[styles.poolMetaText, { color: colors.textSecondary }]}>
              池健康度 {pool.total > 0 ? Math.round((pool.healthy / pool.total) * 100) : 0}%
            </Text>
            <Text style={[styles.poolMetaText, { color: colors.textMuted }]}>
              冷却 {pool.cooling} · 停用 {pool.disabled}
            </Text>
          </View>
          <ProgressBar
            ratio={pool.total > 0 ? pool.healthy / pool.total : 0}
            tone={pool.healthy === 0 ? 'danger' : pool.cooling > 0 ? 'warning' : 'success'}
          />
        </View>

        <View style={[styles.netFooter, { borderTopColor: colors.border }]}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor:
                activeProfile?.authMode === 'local'
                  ? gateway.running
                    ? colors.success
                    : colors.warning
                  : colors.info,
            }}
          />
          <Text style={{ color: colors.textSecondary, fontSize: 11, fontFamily: 'monospace', flex: 1 }} numberOfLines={1}>
            {activeProfile?.authMode === 'local'
              ? `${gateway.running ? '网关监听中' : '网关未启动'} · ${resolveEndpointInfo(localIp, localPort, activeProfile).localIp}:${gateway.running ? gateway.port : resolveEndpointInfo(localIp, localPort, activeProfile).port}`
              : `远程网关 · ${resolveEndpointInfo(localIp, localPort, activeProfile).gatewayHost}:${resolveEndpointInfo(localIp, localPort, activeProfile).port}`}
          </Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/keys')}>
            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '600' }}>网关/密钥 →</Text>
          </TouchableOpacity>
        </View>
      </Card>

      {/* Standalone Onboarding Banner when no local accounts yet */}
      {activeProfile?.authMode === 'local' && accounts.length === 0 && (
        <Card style={{ marginBottom: 14, borderColor: colors.primary, backgroundColor: colors.primarySoft }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>欢迎使用手机独立版 WorkBuddy</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
            所有扫码登录、签到、查积分、Token 续期、模型拉取与 AI 对话引擎已全部内置于本 App 中，完全脱离电脑运行。
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button
              title="去扫码 / 导入账号"
              size="sm"
              icon="qr-code-outline"
              style={{ flex: 1 }}
              onPress={() => router.push('/(tabs)/accounts')}
            />
            <Button
              title="切换示例数据预览"
              size="sm"
              variant="soft"
              tone="purple"
              icon="sparkles-outline"
              style={{ flex: 1 }}
              onPress={enterDemoMode}
            />
          </View>
        </Card>
      )}

      {/* Risk Alerts */}
      {risks.length > 0 && (
        <Card style={[styles.riskCard, { borderColor: colors.danger }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Ionicons name="warning" size={18} color={colors.danger} />
            <Text style={[styles.riskTitle, { color: colors.danger }]}>账号风险预警 ({risks.length})</Text>
          </View>
          {risks.slice(0, 3).map((r) => (
            <View key={r.id} style={[styles.riskRow, { borderTopColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.riskName, { color: colors.text }]}>
                  {r.nickname} · HTTP {r.http_status}
                </Text>
                <Text style={[styles.riskDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                  {r.detail_cn || r.detail || `${r.operation} 连续失败 ${r.failures} 次`}
                </Text>
              </View>
              <Button title="知道了" size="sm" variant="soft" tone="danger" onPress={() => handleAckRisk(r.id)} />
            </View>
          ))}
        </Card>
      )}

      {/* Quick Actions */}
      <SectionTitle title="快捷运维" />
      <View style={styles.quickGrid}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => runQuickAction('checkin')}
          disabled={busyAction !== null}
          style={[styles.quickBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="calendar-outline" size={18} color={colors.success} />
          </View>
          <Text style={[styles.quickText, { color: colors.text }]}>
            {busyAction === 'checkin' ? '签到中...' : '一键签到'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => runQuickAction('credits')}
          disabled={busyAction !== null}
          style={[styles.quickBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.warningSoft }]}>
            <Ionicons name="sparkles-outline" size={18} color={colors.warning} />
          </View>
          <Text style={[styles.quickText, { color: colors.text }]}>
            {busyAction === 'credits' ? '刷新中...' : '刷新积分'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.push('/playground')}
          style={[styles.quickBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="chatbubbles-outline" size={18} color={colors.primary} />
          </View>
          <Text style={[styles.quickText, { color: colors.text }]}>对话测试</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => runQuickAction('restart')}
          disabled={busyAction !== null}
          style={[styles.quickBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.infoSoft }]}>
            <Ionicons name="refresh-outline" size={18} color={colors.info} />
          </View>
          <Text style={[styles.quickText, { color: colors.text }]}>
            {busyAction === 'restart' ? '重载中...' : '重载上游'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* KPI Tiles */}
      <SectionTitle title="今日运营概览" />
      <View style={styles.kpiGrid}>
        <StatTile
          label="今日请求"
          value={formatNumber(summary?.today_requests)}
          sub={`7天 ${formatNumber(summary?.week_requests)} · 失败 ${(summary?.failures?.today_4xx ?? 0) + (summary?.failures?.today_5xx ?? 0)}`}
          icon="flash-outline"
          tone="primary"
        />
        <StatTile
          label="今日 Token"
          value={formatTokens(summary?.today_tokens)}
          sub={`估算 ${formatMoney(summary?.today_cost)}`}
          icon="layers-outline"
          tone="info"
        />
      </View>
      <View style={[styles.kpiGrid, { marginTop: 10 }]}>
        <StatTile
          label="池总积分余额"
          value={formatCredits(totalCredits)}
          sub={`今日扣费 ${formatCredits(summary?.today_credit)}`}
          icon="diamond-outline"
          tone="warning"
        />
        <StatTile
          label="活跃密钥"
          value={String(summary?.active_keys ?? 0)}
          sub={`热门: ${summary?.top_model || '—'}`}
          icon="key-outline"
          tone="success"
        />
      </View>

      {/* Expiry / Attention Card */}
      {(soonExpiring.length > 0 || needRelogin.length > 0) && (
        <Card style={{ marginTop: 12 }} onPress={() => router.push('/(tabs)/accounts')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="time-outline" size={18} color={colors.warning} />
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>账号效期提醒</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {needRelogin.length > 0 && (
              <Badge label={`${needRelogin.length} 个账号需重登/已过期`} tone="danger" />
            )}
            {soonExpiring.length > 0 && (
              <Badge
                label={`${soonExpiring.length} 个临期（最近 ${formatDuration(Math.min(...soonExpiring.map((a) => a.remain_seconds)))}）`}
                tone="warning"
              />
            )}
          </View>
        </Card>
      )}

      {/* 7-day Trend Chart */}
      <SectionTitle
        title="近 7 天调用趋势"
        right={
          <TouchableOpacity onPress={() => router.push('/(tabs)/monitor')}>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '600' }}>详细统计 →</Text>
          </TouchableOpacity>
        }
      />
      <Card>
        <MiniBarChart
          data={daily.map((d) => ({
            label: d.day.slice(5),
            value: d.requests,
            secondary: d.failed ?? 0,
          }))}
          color={colors.primary}
          secondaryColor={colors.danger}
        />
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
            <Text style={[styles.legendText, { color: colors.textMuted }]}>成功请求</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
            <Text style={[styles.legendText, { color: colors.textMuted }]}>失败请求</Text>
          </View>
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32 },
  heroCard: { marginBottom: 14 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  pulseDot: { width: 10, height: 10, borderRadius: 5 },
  heroTitle: { fontSize: 15, fontWeight: '700' },
  liveRow: { flexDirection: 'row', alignItems: 'center' },
  liveCol: { flex: 1, alignItems: 'center' },
  liveNum: { fontSize: 22, fontWeight: '800' },
  liveLbl: { fontSize: 11, marginTop: 2 },
  liveDiv: { width: 1, height: 28 },
  poolMetaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  poolMetaText: { fontSize: 11, fontWeight: '500' },
  netFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  riskCard: { marginBottom: 14 },
  riskTitle: { fontSize: 14, fontWeight: '700' },
  riskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, marginTop: 8, borderTopWidth: 1 },
  riskName: { fontSize: 13, fontWeight: '600' },
  riskDesc: { fontSize: 11, marginTop: 2 },
  quickGrid: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  quickBtn: { flex: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 12, alignItems: 'center', gap: 6 },
  quickIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  quickText: { fontSize: 11, fontWeight: '600' },
  kpiGrid: { flexDirection: 'row', gap: 10 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11 },
});
