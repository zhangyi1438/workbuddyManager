import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { logApi, statsApi, tapApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { MiniBarChart } from '@/components/Charts';
import {
  Badge,
  Button,
  Card,
  EmptyBox,
  ProgressBar,
  SectionTitle,
  SegmentedControl,
  SheetModal,
  StatTile,
} from '@/components/ui';
import type {
  AccountUsageRow,
  CreditsFlow,
  RequestLog,
  StatsSummary,
  TapConfigResponse,
  TapDiff,
  TapSession,
  TapSessionDetail,
  TapTurn,
  UsageBreakdown,
  UsageHourPoint,
  UsagePoint,
} from '@/types/api';
import {
  formatBytes,
  formatCredits,
  formatDateTime,
  formatMoney,
  formatMs,
  formatNumber,
  formatShortTime,
  formatTokens,
} from '@/utils/format';

type MonitorTab = 'stats' | 'logs' | 'traces';
type RangeOpt = '1' | '7' | '30';
type BreakdownTab = 'model' | 'key' | 'account';

export default function MonitorScreen() {
  const { colors, realm, showToast } = useApp();
  const [tab, setTab] = useState<MonitorTab>('stats');
  const [refreshing, setRefreshing] = useState(false);

  // Stats state
  const [range, setRange] = useState<RangeOpt>('7');
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [daily, setDaily] = useState<UsagePoint[]>([]);
  const [hourly, setHourly] = useState<UsageHourPoint[]>([]);
  const [creditsFlow, setCreditsFlow] = useState<CreditsFlow | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<BreakdownTab>('model');
  const [byModel, setByModel] = useState<UsageBreakdown[]>([]);
  const [byKey, setByKey] = useState<UsageBreakdown[]>([]);
  const [byAccount, setByAccount] = useState<AccountUsageRow[]>([]);

  // Logs state
  const [logs, setLogs] = useState<RequestLog[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logSearch, setLogSearch] = useState('');
  const [logStatus, setLogStatus] = useState<'all' | '2xx' | '4xx' | '5xx'>('all');
  const [selectedLog, setSelectedLog] = useState<RequestLog | null>(null);

  // Traces state
  const [tapConfig, setTapConfig] = useState<TapConfigResponse | null>(null);
  const [sessions, setSessions] = useState<TapSession[]>([]);
  const [activeSession, setActiveSession] = useState<TapSessionDetail | null>(null);
  const [activeTurn, setActiveTurn] = useState<TapTurn | null>(null);
  const [turnView, setTurnView] = useState<'recon' | 'client' | 'gateway' | 'diff'>('recon');
  const [turnDiff, setTurnDiff] = useState<TapDiff | null>(null);
  const [loadingTrace, setLoadingTrace] = useState(false);

  const loadStats = useCallback(async () => {
    const days = Number(range);
    const [sum, dy, hr, cf, bm, bk, ba] = await Promise.all([
      statsApi.summary(realm).catch(() => null),
      days > 1 ? statsApi.daily(days, realm).catch(() => []) : Promise.resolve([]),
      days === 1 ? statsApi.hourly(undefined, realm).catch(() => []) : Promise.resolve([]),
      statsApi.creditsFlow(days, realm).catch(() => null),
      statsApi.byModel(days, realm).catch(() => []),
      statsApi.byKey(days, realm).catch(() => []),
      statsApi.byAccount(days, realm).catch(() => ({ items: [] })),
    ]);
    if (sum) setSummary(sum);
    setDaily(dy || []);
    setHourly(hr || []);
    if (cf) setCreditsFlow(cf);
    setByModel(bm || []);
    setByKey(bk || []);
    setByAccount(ba.items || []);
  }, [range, realm]);

  const loadLogs = useCallback(async () => {
    const res = await logApi.list({
      limit: 50,
      offset: 0,
      q: logSearch.trim() || undefined,
      status: logStatus === 'all' ? undefined : logStatus,
    });
    setLogs(res.items || []);
    setLogTotal(res.total || 0);
  }, [logSearch, logStatus]);

  const loadTraces = useCallback(async () => {
    const [cfg, sess] = await Promise.all([
      tapApi.config().catch(() => null),
      tapApi.sessions({ limit: 30, offset: 0 }).catch(() => ({ total: 0, items: [] })),
    ]);
    if (cfg) setTapConfig(cfg);
    setSessions(sess.items || []);
  }, []);

  const load = useCallback(async () => {
    try {
      if (tab === 'stats') await loadStats();
      else if (tab === 'logs') await loadLogs();
      else await loadTraces();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载监控数据失败', 'danger');
    }
  }, [tab, loadStats, loadLogs, loadTraces, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openSession = async (id: number) => {
    setLoadingTrace(true);
    setActiveTurn(null);
    setTurnDiff(null);
    try {
      const detail = await tapApi.session(id);
      setActiveSession(detail);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '读取会话详情失败', 'danger');
    } finally {
      setLoadingTrace(false);
    }
  };

  const openTurn = async (turnId: number, prevTurnId?: number) => {
    setLoadingTrace(true);
    setTurnView('recon');
    setTurnDiff(null);
    try {
      const t = await tapApi.turn(turnId);
      setActiveTurn(t);
      if (prevTurnId) {
        tapApi.diff(prevTurnId, turnId).then(setTurnDiff).catch(() => {});
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '读取该轮详情失败', 'danger');
    } finally {
      setLoadingTrace(false);
    }
  };

  const toggleTap = async (enabled: boolean) => {
    try {
      const next = await tapApi.saveConfig({ enabled });
      setTapConfig(next);
      showToast(enabled ? '已开启调用抓包' : '已关闭调用抓包', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '更新抓包配置失败', 'danger');
    }
  };

  const chartData =
    range === '1'
      ? hourly.map((h) => ({ label: `${h.hour}h`, value: h.requests, secondary: h.failed }))
      : daily.map((d) => ({ label: d.day.slice(5), value: d.requests, secondary: d.failed ?? 0 }));

  const breakdownList = breakdownTab === 'model' ? byModel : byKey;
  const maxBreakdownReq = Math.max(1, ...breakdownList.map((b) => b.requests));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.topBar, { backgroundColor: colors.bgElevated, borderBottomColor: colors.border }]}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'stats', label: '用量统计' },
            { value: 'logs', label: '调用日志' },
            { value: 'traces', label: '调用轨迹' },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* ── STATS TAB ── */}
        {tab === 'stats' && (
          <View>
            <SegmentedControl
              value={range}
              onChange={setRange}
              options={[
                { value: '1', label: '今日 (按小时)' },
                { value: '7', label: '近 7 天' },
                { value: '30', label: '近 30 天' },
              ]}
              style={{ marginBottom: 12 }}
            />

            <View style={styles.row2}>
              <StatTile
                label="区间请求"
                value={formatNumber(range === '1' ? summary?.today_requests : range === '7' ? summary?.week_requests : summary?.total_requests)}
                sub={`失败 ${(summary?.failures?.today_4xx ?? 0) + (summary?.failures?.today_5xx ?? 0)}`}
                tone="primary"
                icon="pulse-outline"
              />
              <StatTile
                label="区间 Token"
                value={formatTokens(range === '1' ? summary?.today_tokens : range === '7' ? summary?.week_tokens : summary?.total_tokens)}
                sub={`估算 ${formatMoney(range === '1' ? summary?.today_cost : range === '7' ? summary?.week_cost : summary?.total_cost)}`}
                tone="info"
                icon="layers-outline"
              />
            </View>

            <SectionTitle title={range === '1' ? '今日每小时请求趋势' : `近 ${range} 天请求趋势`} />
            <Card style={{ marginBottom: 14 }}>
              <MiniBarChart data={chartData} color={colors.primary} secondaryColor={colors.danger} />
            </Card>

            {creditsFlow && (
              <>
                <SectionTitle title="积分收支统计" />
                <Card style={{ marginBottom: 14 }}>
                  <View style={styles.creditFlowRow}>
                    <View style={styles.cfCol}>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>区间收入</Text>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.success, marginTop: 2 }}>
                        +{formatCredits(creditsFlow.total.income)}
                      </Text>
                    </View>
                    <View style={styles.cfCol}>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>区间扣费</Text>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.danger, marginTop: 2 }}>
                        -{formatCredits(creditsFlow.total.expense)}
                      </Text>
                    </View>
                    <View style={styles.cfCol}>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>净变动</Text>
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '800',
                          color: creditsFlow.total.net >= 0 ? colors.info : colors.warning,
                          marginTop: 2,
                        }}
                      >
                        {creditsFlow.total.net >= 0 ? '+' : ''}
                        {formatCredits(creditsFlow.total.net)}
                      </Text>
                    </View>
                  </View>
                  <MiniBarChart
                    data={creditsFlow.daily.slice(-10).map((d) => ({
                      label: d.day.slice(5),
                      value: d.income,
                      secondary: d.expense,
                    }))}
                    color={colors.success}
                    secondaryColor={colors.warning}
                    height={125}
                  />
                </Card>
              </>
            )}

            <SectionTitle title="维度明细排行" />
            <SegmentedControl
              value={breakdownTab}
              onChange={setBreakdownTab}
              options={[
                { value: 'model', label: '按模型' },
                { value: 'key', label: '按密钥' },
                { value: 'account', label: '按账号' },
              ]}
              style={{ marginBottom: 10 }}
            />

            <Card>
              {breakdownTab === 'account' ? (
                byAccount.length === 0 ? (
                  <EmptyBox title="暂无账号维度统计" />
                ) : (
                  byAccount.map((row, idx) => (
                    <View key={`${row.account}-${idx}`} style={[styles.rankRow, idx > 0 && { borderTopColor: colors.border, borderTopWidth: 1 }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{row.nickname || row.account}</Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                          {row.day} · {formatNumber(row.requests)} 次 · {formatTokens(row.tokens)} tok
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: colors.warning, fontWeight: '700', fontSize: 13 }}>
                          {formatCredits(row.credit)} 积分
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatMoney(row.cost)}</Text>
                      </View>
                    </View>
                  ))
                )
              ) : breakdownList.length === 0 ? (
                <EmptyBox title="暂无统计数据" />
              ) : (
                breakdownList.map((row, idx) => (
                  <View key={`${row.name}-${idx}`} style={[styles.rankRow, idx > 0 && { borderTopColor: colors.border, borderTopWidth: 1 }]}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, flex: 1 }} numberOfLines={1}>
                          {row.name}
                        </Text>
                        <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                          {formatNumber(row.requests)} 次
                        </Text>
                      </View>
                      <ProgressBar ratio={row.requests / maxBreakdownReq} tone="primary" height={5} />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          Token {formatTokens(row.prompt_tokens + row.completion_tokens)}
                          {row.tokens_per_sec ? ` · ${row.tokens_per_sec.toFixed(1)} tok/s` : ''}
                        </Text>
                        <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '600' }}>
                          {formatCredits(row.credit)} 积分 · {formatMoney(row.cost)}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </Card>
          </View>
        )}

        {/* ── LOGS TAB ── */}
        {tab === 'logs' && (
          <View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <View style={[styles.searchBox, { flex: 1, backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="search" size={16} color={colors.textMuted} />
                <TextInput
                  value={logSearch}
                  onChangeText={setLogSearch}
                  placeholder="搜索模型 / 密钥 / IP / 账号..."
                  placeholderTextColor={colors.textMuted}
                  style={{ flex: 1, color: colors.text, fontSize: 13 }}
                  onSubmitEditing={loadLogs}
                />
              </View>
              <Button
                title="清空"
                size="sm"
                tone="danger"
                variant="soft"
                onPress={() =>
                  Alert.alert('清空调用日志', '确定清空全部请求日志吗？用量统计汇总不受影响。', [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '清空',
                      style: 'destructive',
                      onPress: async () => {
                        await logApi.clear();
                        showToast('日志已清空', 'success');
                        loadLogs();
                      },
                    },
                  ])
                }
              />
            </View>

            <SegmentedControl
              value={logStatus}
              onChange={setLogStatus}
              options={[
                { value: 'all', label: `全部 (${logTotal})` },
                { value: '2xx', label: '2xx 成功' },
                { value: '4xx', label: '4xx 客户端' },
                { value: '5xx', label: '5xx 服务端' },
              ]}
              style={{ marginBottom: 12 }}
            />

            {logs.length === 0 ? (
              <EmptyBox icon="document-text-outline" title="暂无调用日志" />
            ) : (
              logs.map((item) => {
                const ok = item.status >= 200 && item.status < 300;
                const cacheDenom = (item.cache_hit_tokens ?? 0) + (item.cache_miss_tokens ?? 0);
                const cachePct = cacheDenom > 0 ? Math.round(((item.cache_hit_tokens ?? 0) / cacheDenom) * 100) : null;
                return (
                  <Card key={item.id} style={styles.logCard} onPress={() => setSelectedLog(item)}>
                    <View style={styles.logTop}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Badge small label={String(item.status)} tone={ok ? 'success' : item.status >= 500 ? 'danger' : 'warning'} />
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, flex: 1 }} numberOfLines={1}>
                          {item.mapped_model || item.model || 'unknown'}
                        </Text>
                      </View>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatShortTime(item.ts)}</Text>
                    </View>

                    <View style={styles.logMetaRow}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                        {item.key_name || '测试台'} · {item.ip}
                      </Text>
                      <Text style={{ color: colors.info, fontSize: 11, fontWeight: '600' }}>
                        {item.first_token_ms != null ? `首字 ${formatMs(item.first_token_ms)} / ` : ''}
                        {formatMs(item.latency_ms)}
                      </Text>
                    </View>

                    <View style={styles.tagRow}>
                      <Badge small label={`Tok ${formatTokens(item.prompt_tokens + item.completion_tokens)}`} tone="muted" />
                      {item.credit != null && <Badge small label={`扣费 ${formatCredits(item.credit)}`} tone="warning" />}
                      {cachePct != null && <Badge small label={`缓存 ${cachePct}%`} tone="success" />}
                      {!!item.effort && <Badge small label={`思考:${item.effort}`} tone="purple" />}
                      {!!item.account && <Badge small label={item.account} tone="info" />}
                    </View>

                    {!!item.error && (
                      <Text style={{ color: colors.danger, fontSize: 11, marginTop: 6 }} numberOfLines={2}>
                        {item.error}
                      </Text>
                    )}
                  </Card>
                );
              })
            )}
          </View>
        )}

        {/* ── TRACES TAB ── */}
        {tab === 'traces' && (
          <View>
            <Card style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>调用抓包 (Trace Tap)</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
                    共 {tapConfig?.stats.sessions ?? 0} 个会话 · {tapConfig?.stats.turns ?? 0} 轮 · 保留 {tapConfig?.config.retention_days ?? 7} 天
                  </Text>
                </View>
                <Switch
                  value={!!tapConfig?.config.enabled}
                  onValueChange={toggleTap}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                />
              </View>
            </Card>

            {sessions.length === 0 ? (
              <EmptyBox
                icon="git-network-outline"
                title="暂无抓包轨迹"
                subtitle="开启上方抓包开关后，可回放每次 Agent 调用的上下文、网关改写与轮次 Diff"
              />
            ) : (
              sessions.map((s) => (
                <Card key={s.id} style={styles.logCard} onPress={() => openSession(s.id)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge small label={s.protocol.toUpperCase()} tone="purple" />
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
                        {s.model || '未知模型'}
                      </Text>
                    </View>
                    <Badge small label={`${s.turns} 轮`} tone="info" />
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                    {s.key_name || '测试台'} · {s.client_ua || s.client || '未知客户端'}
                  </Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      In {formatTokens(s.prompt_tokens)} / Out {formatTokens(s.completion_tokens)}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatShortTime(s.updated_at)}</Text>
                  </View>
                </Card>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Log Detail Sheet */}
      <SheetModal visible={selectedLog !== null} onClose={() => setSelectedLog(null)} title={`日志详情 #${selectedLog?.id}`}>
        {selectedLog && (
          <View style={{ gap: 8 }}>
            {[
              ['时间', formatDateTime(selectedLog.ts)],
              ['状态码', String(selectedLog.status)],
              ['请求模型', selectedLog.model || '—'],
              ['映射模型', selectedLog.mapped_model || '—'],
              ['密钥', selectedLog.key_name || '测试台直连'],
              ['上游账号', selectedLog.account || '待回填 / 无'],
              ['来源 IP / 渠道', `${selectedLog.ip} (${selectedLog.channel || '—'})`],
              ['输入 / 输出 Token', `${formatNumber(selectedLog.prompt_tokens)} / ${formatNumber(selectedLog.completion_tokens)}`],
              ['缓存命中 / 未命中', `${formatNumber(selectedLog.cache_hit_tokens)} / ${formatNumber(selectedLog.cache_miss_tokens)}`],
              ['首帧 / 首字 / 总耗时', `${formatMs(selectedLog.first_frame_ms)} / ${formatMs(selectedLog.first_token_ms)} / ${formatMs(selectedLog.latency_ms)}`],
              ['扣费 / 估算费用', `${formatCredits(selectedLog.credit)} 积分 / ${formatMoney(selectedLog.cost)}`],
              ['User-Agent', selectedLog.ua || '—'],
            ].map(([k, v]) => (
              <View key={k} style={[styles.kvRow, { borderBottomColor: colors.border }]}>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{k}</Text>
                <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600', maxWidth: '62%', textAlign: 'right' }} selectable>
                  {v}
                </Text>
              </View>
            ))}
            {!!selectedLog.error && (
              <Card style={{ backgroundColor: colors.dangerSoft, borderColor: colors.danger, marginTop: 6 }}>
                <Text style={{ color: colors.danger, fontSize: 12 }} selectable>
                  {selectedLog.error}
                </Text>
              </Card>
            )}
          </View>
        )}
      </SheetModal>

      {/* Trace Session & Turn Inspector Sheet */}
      <SheetModal
        visible={activeSession !== null}
        onClose={() => {
          setActiveSession(null);
          setActiveTurn(null);
        }}
        title={activeTurn ? `第 ${activeTurn.seq} 轮详情` : `轨迹会话 #${activeSession?.id}`}
      >
        {loadingTrace ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 32 }} />
        ) : activeTurn ? (
          <View>
            <TouchableOpacity
              onPress={() => setActiveTurn(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 }}
            >
              <Ionicons name="arrow-back" size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>返回会话轮次列表</Text>
            </TouchableOpacity>

            <SegmentedControl
              value={turnView}
              onChange={setTurnView}
              options={[
                { value: 'recon', label: '重建回复' },
                { value: 'client', label: '客户端视角' },
                { value: 'gateway', label: '网关视角' },
                { value: 'diff', label: '上轮对比' },
              ]}
              style={{ marginBottom: 12 }}
            />

            {turnView === 'recon' && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  <Badge small label={`消息 ${activeTurn.summary.messages} 条`} tone="info" />
                  <Badge small label={`工具 ${activeTurn.summary.tools} 个`} tone="purple" />
                  <Badge small label={formatMs(activeTurn.latency_ms)} tone="success" />
                </View>
                {!!activeTurn.recon.reasoning && (
                  <Card style={{ backgroundColor: colors.cardAlt }}>
                    <Text style={{ color: colors.purple, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>思维链 (Reasoning)</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }} selectable>
                      {activeTurn.recon.reasoning}
                    </Text>
                  </Card>
                )}
                <Card>
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>模型回复正文</Text>
                  <Text style={{ color: colors.text, fontSize: 13, lineHeight: 20 }} selectable>
                    {activeTurn.recon.text || '(无文本输出)'}
                  </Text>
                </Card>
                {activeTurn.recon.tool_calls?.length > 0 && (
                  <Card style={{ backgroundColor: colors.cardAlt }}>
                    <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
                      工具调用 ({activeTurn.recon.tool_calls.length})
                    </Text>
                    {activeTurn.recon.tool_calls.map((tc) => (
                      <View key={tc.id} style={{ marginBottom: 6 }}>
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{tc.name}</Text>
                        <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11 }} selectable>
                          {tc.arguments}
                        </Text>
                      </View>
                    ))}
                  </Card>
                )}
              </View>
            )}

            {turnView === 'client' && (
              <Card style={{ backgroundColor: colors.inputBg }}>
                <Text style={{ color: colors.info, fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
                  客户端原样请求体 ({activeTurn.client_protocol})
                </Text>
                <Text style={{ color: colors.textSecondary, fontFamily: 'monospace', fontSize: 11 }} selectable>
                  {JSON.stringify(activeTurn.request?.body ?? activeTurn.request ?? {}, null, 2)}
                </Text>
              </Card>
            )}

            {turnView === 'gateway' && (
              <Card style={{ backgroundColor: colors.inputBg }}>
                <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
                  网关改写后上游请求 ({activeTurn.mapped_model || activeTurn.model})
                </Text>
                <Text style={{ color: colors.textSecondary, fontFamily: 'monospace', fontSize: 11 }} selectable>
                  {JSON.stringify(activeTurn.request?.upstream_body ?? activeTurn.request?.body ?? {}, null, 2)}
                </Text>
              </Card>
            )}

            {turnView === 'diff' && (
              turnDiff ? (
                <View style={{ gap: 10 }}>
                  <Card>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                      对比第 {turnDiff.before.seq} 轮 → 第 {turnDiff.after.seq} 轮
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
                      新增消息 {turnDiff.summary.added} · 改动参数 {turnDiff.summary.params} · System {turnDiff.system.changed ? '已变更' : '未变'}
                    </Text>
                  </Card>
                  {turnDiff.params.map((p) => (
                    <Card key={p.key} style={{ backgroundColor: colors.cardAlt }}>
                      <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700' }}>参数 {p.key}</Text>
                      <Text style={{ color: colors.danger, fontSize: 11 }}>- {p.before ?? 'null'}</Text>
                      <Text style={{ color: colors.success, fontSize: 11 }}>+ {p.after ?? 'null'}</Text>
                    </Card>
                  ))}
                  {turnDiff.messages.added.map((m) => (
                    <Card key={m.index} style={{ borderColor: colors.success }}>
                      <Badge small label={`+ [${m.role}] (${m.chars}字)`} tone="success" />
                      <Text style={{ color: colors.text, fontSize: 12, marginTop: 6 }}>{m.preview}</Text>
                    </Card>
                  ))}
                </View>
              ) : (
                <EmptyBox title="第一轮无上轮对比" subtitle="请选择第 2 轮及之后的调用查看逐轮 Diff" />
              )
            )}
          </View>
        ) : activeSession ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 4 }}>
              客户端：{activeSession.client_ua || activeSession.client || '—'} · 协议：{activeSession.protocol}
            </Text>
            {activeSession.items.map((turn, idx) => (
              <Card
                key={turn.id}
                onPress={() => openTurn(turn.id, idx > 0 ? activeSession.items[idx - 1].id : undefined)}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Badge small label={`#${turn.seq}`} tone="primary" />
                    <Badge small label={String(turn.status ?? '—')} tone={(turn.status ?? 200) < 400 ? 'success' : 'danger'} />
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>
                      {turn.mapped_model || turn.model}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
                  耗时 {formatMs(turn.latency_ms)} · 请求 {formatBytes(turn.request_bytes)} · 响应 {formatBytes(turn.response_bytes)}
                </Text>
              </Card>
            ))}
          </View>
        ) : null}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  content: { padding: 14, paddingBottom: 32 },
  row2: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  creditFlowRow: { flexDirection: 'row', marginBottom: 10 },
  cfCol: { flex: 1, alignItems: 'center' },
  rankRow: { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 36,
    gap: 8,
  },
  logCard: { marginBottom: 10 },
  logTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  logMetaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1 },
});
