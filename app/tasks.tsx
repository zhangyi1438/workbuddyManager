import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { accountApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, SectionTitle, SegmentedControl, StatTile } from '@/components/ui';
import type { CheckinLogPage, DailyPlan, DailyTask, RefreshPlan, TaskLogResponse, TaskRunStatus } from '@/types/api';
import { formatDateTime, formatShortTime } from '@/utils/format';

type Tab = 'tasks' | 'checkin' | 'runner' | 'plans';

const DAILY_TASK_LABELS: Record<DailyTask, { title: string; desc: string; risky?: boolean }> = {
  checkin: { title: '每日签到', desc: '每天定时为国内版账号自动签到' },
  compensation: { title: '活动补偿领取', desc: '自动检查并领取官方活动补偿积分' },
  claim: { title: '成长任务领奖', desc: '幂等认领已完成成长任务的积分奖励' },
  full: { title: '全量做任务（慎用）', desc: '包含活跃上报点亮 + 领奖，存在一定风控风险', risky: true },
};

export default function TasksScreen() {
  const { colors, realm, showToast } = useApp();
  const [tab, setTab] = useState<Tab>('tasks');
  const [refreshing, setRefreshing] = useState(false);
  const [taskLogs, setTaskLogs] = useState<TaskLogResponse | null>(null);
  const [checkinLogs, setCheckinLogs] = useState<CheckinLogPage | null>(null);
  const [runner, setRunner] = useState<TaskRunStatus | null>(null);
  const [dailyPlan, setDailyPlan] = useState<DailyPlan | null>(null);
  const [refreshPlan, setRefreshPlan] = useState<RefreshPlan | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tl, cl, rn, dp, rp] = await Promise.all([
        accountApi.taskLogs(40, 0, undefined, realm).catch(() => null),
        accountApi.checkinLogs(40, 0, realm).catch(() => null),
        accountApi.taskRunStatus().catch(() => null),
        accountApi.dailyPlan().catch(() => null),
        accountApi.refreshPlan().catch(() => null),
      ]);
      if (tl) setTaskLogs(tl);
      if (cl) setCheckinLogs(cl);
      if (rn) setRunner(rn);
      if (dp) setDailyPlan(dp);
      if (rp) setRefreshPlan(rp);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载任务记录失败', 'danger');
    }
  }, [realm, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const runTaskRunner = async (mode: 'preview' | 'claim' | 'full') => {
    const exec = async () => {
      setBusy(true);
      try {
        const res = await accountApi.taskRunStart(mode, 'ALL', mode === 'full');
        showToast(res.message || '任务已启动', 'success');
        await load();
      } catch (e: unknown) {
        showToast(e instanceof Error ? e.message : '启动失败', 'danger');
      } finally {
        setBusy(false);
      }
    };
    if (mode === 'full') {
      Alert.alert('确认执行点亮模式', 'full 模式会模拟活跃上报并存在风控风险，确定继续吗？', [
        { text: '取消', style: 'cancel' },
        { text: '确认执行', style: 'destructive', onPress: exec },
      ]);
    } else {
      exec();
    }
  };

  const toggleDailyTask = async (key: DailyTask, enabled: boolean) => {
    if (!dailyPlan) return;
    const next: DailyPlan = { ...dailyPlan, [key]: { ...dailyPlan[key], enabled } };
    try {
      const saved = await accountApi.saveDailyPlan(next);
      setDailyPlan(saved);
      showToast('每日计划已更新', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    }
  };

  const toggleRefreshPlan = async (enabled: boolean) => {
    if (!refreshPlan) return;
    try {
      const saved = await accountApi.saveRefreshPlan(enabled, refreshPlan.interval_days, refreshPlan.hour);
      setRefreshPlan(saved);
      showToast('令牌续期计划已更新', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.topBar, { backgroundColor: colors.bgElevated, borderBottomColor: colors.border }]}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'tasks', label: '自动任务' },
            { value: 'checkin', label: '签到流水' },
            { value: 'runner', label: '成长执行' },
            { value: 'plans', label: '定时计划' },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {tab === 'tasks' && (
          <View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
              <StatTile label="累计任务记录" value={String(taskLogs?.stats.total ?? 0)} tone="info" />
              <StatTile label="任务获赠积分" value={`+${taskLogs?.stats.total_credits ?? 0}`} tone="success" />
            </View>
            <Button
              title="立即采集上游任务日志"
              variant="soft"
              icon="sync-outline"
              style={{ marginBottom: 12 }}
              onPress={async () => {
                try {
                  const r = await accountApi.collectTaskLogs();
                  showToast(`采集完成：解析 ${r.parsed} 行，新增 ${r.added} 条`, 'success');
                  load();
                } catch (e: unknown) {
                  showToast(e instanceof Error ? e.message : '采集失败', 'danger');
                }
              }}
            />
            {!taskLogs?.logs?.length ? (
              <EmptyBox title="暂无自动任务记录" />
            ) : (
              taskLogs.logs.map((log) => (
                <Card key={log.id} style={styles.itemCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge
                        small
                        label={taskLogs.kinds[log.kind] || log.kind}
                        tone={log.level === 'error' ? 'danger' : log.credits > 0 ? 'success' : 'info'}
                      />
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                        {log.nickname || log.uid}
                      </Text>
                    </View>
                    {log.credits > 0 && <Badge small label={`+${log.credits} 积分`} tone="warning" />}
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                    {log.message_cn || log.message}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>{formatShortTime(log.ts)}</Text>
                </Card>
              ))
            )}
          </View>
        )}

        {tab === 'checkin' && (
          <View>
            {!checkinLogs?.items?.length ? (
              <EmptyBox title="暂无签到记录" />
            ) : (
              checkinLogs.items.map((c) => (
                <Card key={c.id} style={styles.itemCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Badge small label={c.success ? '成功' : '失败'} tone={c.success ? 'success' : 'danger'} />
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{c.nickname || c.uid}</Text>
                    </View>
                    <Badge small label={c.auto ? '上游自动' : c.source} tone="muted" />
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>{c.message}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>{formatShortTime(c.ts)}</Text>
                </Card>
              ))
            )}
          </View>
        )}

        {tab === 'runner' && (
          <View>
            <Card style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>成长任务一键执行</Text>
                <Badge
                  small
                  label={runner?.running ? '运行中' : runner?.available ? '就绪' : '不可用'}
                  tone={runner?.running ? 'warning' : runner?.available ? 'success' : 'muted'}
                />
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 12 }}>
                preview 只查询不写入；claim 只认领已完成奖励（安全幂等）；full 会模拟活跃上报（慎用）。
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="预览" size="sm" variant="soft" tone="info" disabled={busy} style={{ flex: 1 }} onPress={() => runTaskRunner('preview')} />
                <Button title="一键领奖" size="sm" variant="soft" tone="success" disabled={busy} style={{ flex: 1 }} onPress={() => runTaskRunner('claim')} />
                <Button title="全量执行" size="sm" variant="soft" tone="danger" disabled={busy} style={{ flex: 1 }} onPress={() => runTaskRunner('full')} />
              </View>
              {runner?.running && (
                <Button
                  title="中止执行"
                  size="sm"
                  tone="danger"
                  style={{ marginTop: 8 }}
                  onPress={async () => {
                    await accountApi.taskRunStop();
                    load();
                  }}
                />
              )}
            </Card>

            {!!runner?.lines?.length && (
              <Card style={{ backgroundColor: colors.inputBg }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                  最近执行输出
                </Text>
                {runner.lines.map((line, idx) => (
                  <Text key={idx} style={{ color: colors.text, fontFamily: 'monospace', fontSize: 11, lineHeight: 17 }}>
                    {line}
                  </Text>
                ))}
              </Card>
            )}
          </View>
        )}

        {tab === 'plans' && (
          <View>
            <SectionTitle title="每日任务计划" />
            {dailyPlan &&
              (Object.keys(DAILY_TASK_LABELS) as DailyTask[]).map((k) => {
                const cfg = dailyPlan[k];
                const meta = DAILY_TASK_LABELS[k];
                return (
                  <Card key={k} style={styles.itemCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{meta.title}</Text>
                          <Badge small label={`每天 ${cfg.hour}:00`} tone={meta.risky ? 'danger' : 'info'} />
                        </View>
                        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>{meta.desc}</Text>
                      </View>
                      <Switch
                        value={cfg.enabled}
                        onValueChange={(v) => toggleDailyTask(k, v)}
                        trackColor={{ false: colors.borderStrong, true: meta.risky ? colors.danger : colors.primary }}
                      />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        上次执行：{cfg.last_run || '从未'}
                      </Text>
                      <Button
                        title="立即执行"
                        size="sm"
                        variant="soft"
                        tone={meta.risky ? 'danger' : 'primary'}
                        onPress={async () => {
                          const r = await accountApi.runDailyTask(k);
                          showToast(r.message, 'success');
                          load();
                        }}
                      />
                    </View>
                  </Card>
                );
              })}

            <SectionTitle title="令牌定时续期计划" />
            {refreshPlan && (
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
                      每 {refreshPlan.interval_days} 天 {refreshPlan.hour}:00 全量续期
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                      上次：{formatDateTime(refreshPlan.last_run)} · 下次：{formatDateTime(refreshPlan.next_run)}
                    </Text>
                  </View>
                  <Switch
                    value={refreshPlan.enabled}
                    onValueChange={toggleRefreshPlan}
                    trackColor={{ false: colors.borderStrong, true: colors.success }}
                  />
                </View>
              </Card>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  content: { padding: 14, paddingBottom: 32 },
  itemCard: { marginBottom: 10 },
});
