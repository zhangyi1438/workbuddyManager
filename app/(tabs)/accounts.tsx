import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { accountApi, localDataApi, proxyApi, upstreamsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, InputField, ProgressBar, SheetModal } from '@/components/ui';
import type { Account, AuthStartResult, UpstreamEndpoint } from '@/types/api';
import {
  formatCredits,
  formatDuration,
  formatNumber,
  formatRelativeTime,
  getAccountState,
} from '@/utils/format';

type FilterKind = 'all' | 'healthy' | 'cooling' | 'disabled' | 'relogin';

export default function AccountsScreen() {
  const { colors, realm, activeProfile, showToast } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [upstreams, setUpstreams] = useState<UpstreamEndpoint[]>([]);
  const [upstreamId, setUpstreamId] = useState<number | null>(null);
  const [proxyRoutes, setProxyRoutes] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [busyBulk, setBusyBulk] = useState<string | null>(null);

  // Detail & edit modals
  const [selected, setSelected] = useState<Account | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [weightInput, setWeightInput] = useState('1');
  const [proxyInput, setProxyInput] = useState('');

  // QR scan modal
  const [qrVisible, setQrVisible] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrData, setQrData] = useState<AuthStartResult | null>(null);
  const [qrStatus, setQrStatus] = useState<'idle' | 'waiting' | 'success' | 'expired' | 'error'>('idle');
  const [qrMsg, setQrMsg] = useState('');
  const [regionInput, setRegionInput] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, ups, prx] = await Promise.all([
        accountApi.list(upstreamId),
        upstreamsApi.list().catch(() => ({ items: [] })),
        proxyApi.routes().catch(() => ({ routes: [] })),
      ]);
      setAccounts(res.accounts || []);
      setUpstreams(ups.items || []);
      setProxyRoutes((prx.routes || []).map((r) => r.name));
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载账号列表失败', 'danger');
    }
  }, [upstreamId, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const realmAccounts = useMemo(
    () => accounts.filter((a) => (a.realm ?? 'cn') === realm),
    [accounts, realm],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return realmAccounts.filter((acc) => {
      if (q) {
        const hay = `${acc.nickname} ${acc.uid} ${acc.note ?? ''} ${acc.proxy ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'all') return true;
      const st = getAccountState(acc).kind;
      if (filter === 'healthy') return st === 'healthy';
      if (filter === 'cooling') return st === 'cooling' || st === 'degraded';
      if (filter === 'disabled') return st === 'disabled';
      if (filter === 'relogin') return st === 'relogin' || st === 'expired';
      return true;
    });
  }, [realmAccounts, search, filter]);

  const openDetail = (acc: Account) => {
    setSelected(acc);
    setNoteInput(acc.note ?? '');
    setWeightInput(String(acc.weight && acc.weight > 0 ? acc.weight : 1));
    setProxyInput(acc.proxy ?? '');
  };

  const startQrFlow = async (reloginUid?: string) => {
    stopPolling();
    setQrVisible(true);
    setQrLoading(true);
    setQrData(null);
    setQrStatus('idle');
    setQrMsg('');
    try {
      const data = await accountApi.start(
        realm,
        upstreamId,
        realm === 'global' && regionInput.trim() ? regionInput.trim() : undefined,
        undefined,
        reloginUid,
      );
      setQrData(data);
      setQrStatus('waiting');
      setQrMsg('请使用微信 / QQ 扫描下方二维码完成授权');

      pollRef.current = setInterval(async () => {
        try {
          const poll = await accountApi.poll(
            data.state,
            data.realm,
            realm === 'global' && regionInput.trim() ? regionInput.trim() : undefined,
            upstreamId,
          );
          if (poll.status === 'success') {
            stopPolling();
            setQrStatus('success');
            setQrMsg(`授权成功：${poll.nickname || poll.uid} 已纳管！`);
            showToast(`账号 ${poll.nickname || poll.uid} 纳管成功`, 'success');
            load();
          } else if (poll.status === 'expired' || poll.status === 'invalid') {
            stopPolling();
            setQrStatus('expired');
            setQrMsg('二维码已过期，请点击下方按钮重新生成');
          } else if (poll.status === 'realm_mismatch' || poll.status === 'account_mismatch') {
            stopPolling();
            setQrStatus('error');
            setQrMsg(
              poll.status === 'realm_mismatch'
                ? `版本不匹配：期望 ${poll.expected}，实际扫码为 ${poll.got}`
                : `账号不匹配：请扫描 ${poll.expected_name || poll.expected_uid}`,
            );
          }
        } catch {
          // keep polling on transient error
        }
      }, 2400);
    } catch (e: unknown) {
      setQrStatus('error');
      setQrMsg(e instanceof Error ? e.message : '生成二维码失败');
    } finally {
      setQrLoading(false);
    }
  };

  const closeQr = () => {
    stopPolling();
    setQrVisible(false);
  };

  const runBulk = async (kind: 'checkin' | 'credits' | 'tokens') => {
    setBusyBulk(kind);
    try {
      if (kind === 'checkin') {
        const res = await accountApi.checkinAll(upstreamId);
        showToast(`全部签到：新签 ${res.succeeded}，已签 ${res.already}`, 'success');
      } else if (kind === 'credits') {
        const res = await accountApi.refreshCredits(true, upstreamId);
        showToast(`积分刷新：${res.succeeded}/${res.total} 成功`, 'success');
      } else {
        const res = await accountApi.refreshAllTokens(upstreamId);
        showToast(`Token 续期：${res.succeeded}/${res.total} 成功`, 'success');
      }
      await load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    } finally {
      setBusyBulk(null);
    }
  };

  const runAccountAction = async (fn: () => Promise<string>) => {
    setActionBusy(true);
    try {
      const msg = await fn();
      showToast(msg, 'success');
      await load();
      setSelected((prev) => {
        if (!prev) return null;
        return accounts.find((a) => a.file === prev.file) ?? prev;
      });
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDelete = (acc: Account) => {
    Alert.alert('确认删除账号', `确定删除「${acc.nickname}」(${acc.file}) 吗？此操作不可撤销。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await runAccountAction(async () => {
            await accountApi.remove(acc.file, upstreamId);
            setSelected(null);
            return `已删除账号 ${acc.nickname}`;
          });
        },
      },
    ]);
  };

  const totalCredits = realmAccounts.reduce((s, a) => s + (a.credits ?? 0), 0);
  const healthyCount = realmAccounts.filter((a) => getAccountState(a).kind === 'healthy').length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Summary Strip */}
        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View>
              <Text style={[styles.summaryTitle, { color: colors.text }]}>
                {realm === 'cn' ? '国内版账号池' : '国际版账号池'} · {realmAccounts.length} 账号
              </Text>
              <Text style={[styles.summarySub, { color: colors.textSecondary }]}>
                健康 {healthyCount} · 总积分 {formatCredits(totalCredits)}
              </Text>
            </View>
            <Button title="扫码加号" size="sm" icon="qr-code-outline" onPress={() => startQrFlow()} />
          </View>

          <View style={styles.bulkRow}>
            <Button
              title={busyBulk === 'checkin' ? '签到中...' : '全部签到'}
              size="sm"
              variant="soft"
              tone="success"
              icon="calendar-outline"
              onPress={() => runBulk('checkin')}
              disabled={busyBulk !== null}
              style={{ flex: 1 }}
            />
            <Button
              title={busyBulk === 'credits' ? '刷新中...' : '刷新积分'}
              size="sm"
              variant="soft"
              tone="warning"
              icon="diamond-outline"
              onPress={() => runBulk('credits')}
              disabled={busyBulk !== null}
              style={{ flex: 1 }}
            />
            <Button
              title={busyBulk === 'tokens' ? '续期中...' : '全量续期'}
              size="sm"
              variant="soft"
              tone="info"
              icon="key-outline"
              onPress={() => runBulk('tokens')}
              disabled={busyBulk !== null}
              style={{ flex: 1 }}
            />
          </View>

          {activeProfile?.authMode === 'local' && (
            <View style={[styles.bulkRow, { marginTop: 8 }]}>
              <Button
                title="导入账号 JSON"
                size="sm"
                variant="outline"
                tone="primary"
                icon="download-outline"
                style={{ flex: 1 }}
                onPress={() => setImportOpen(true)}
              />
              <Button
                title="导出全部备份"
                size="sm"
                variant="outline"
                tone="muted"
                icon="share-outline"
                style={{ flex: 1 }}
                onPress={async () => {
                  const json = await localDataApi.exportAccountsJson();
                  await Clipboard.setStringAsync(json);
                  showToast('已复制全部账号 JSON 备份到剪贴板', 'success');
                }}
              />
            </View>
          )}
        </Card>

        {/* Upstream Group Selector */}
        {upstreams.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {upstreams.map((u) => {
                const active = u.id === upstreamId;
                return (
                  <TouchableOpacity
                    key={String(u.id)}
                    onPress={() => setUpstreamId(u.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                      {u.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        )}

        {/* Search & Filter */}
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="搜索昵称 / UID / 备注 / 代理..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {!!search && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                ['all', `全部 (${realmAccounts.length})`],
                ['healthy', `健康 (${healthyCount})`],
                ['cooling', '冷却/降权'],
                ['disabled', '已停用'],
                ['relogin', '需重登/过期'],
              ] as [FilterKind, string][]
            ).map(([k, lbl]) => {
              const active = filter === k;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => setFilter(k)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.primary : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    {lbl}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {/* Account Cards */}
        {filtered.length === 0 ? (
          <EmptyBox
            icon="people-outline"
            title="暂无符合条件的账号"
            subtitle="点击上方「扫码加号」纳管微信/QQ CodeBuddy 账号"
            action={<Button title="扫码添加账号" icon="qr-code-outline" onPress={() => startQrFlow()} />}
          />
        ) : (
          filtered.map((acc) => {
            const st = getAccountState(acc);
            const ttlRatio =
              acc.ttl_seconds && acc.ttl_seconds > 0
                ? Math.max(0, Math.min(1, acc.remain_seconds / acc.ttl_seconds))
                : acc.is_expired
                  ? 0
                  : 0.7;
            const creditTone =
              acc.credits == null ? 'muted' : acc.credits >= 2000 ? 'success' : acc.credits >= 500 ? 'warning' : 'danger';

            return (
              <Card key={acc.file} style={styles.accCard} onPress={() => openDetail(acc)}>
                <View style={styles.accTop}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={[styles.accName, { color: colors.text }]} numberOfLines={1}>
                        {acc.nickname || acc.uid.slice(0, 8)}
                      </Text>
                      <Badge small label={st.label} tone={st.tone} />
                      {acc.checkin_today ? <Badge small label="已签" tone="success" /> : null}
                      {acc.skip_tasks ? <Badge small label="跳过任务" tone="muted" /> : null}
                    </View>
                    <Text style={[styles.accUid, { color: colors.textMuted }]} numberOfLines={1}>
                      UID: {acc.uid.slice(0, 12)} {acc.note ? `· ${acc.note}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={[
                        styles.creditVal,
                        {
                          color:
                            creditTone === 'success'
                              ? colors.success
                              : creditTone === 'warning'
                                ? colors.warning
                                : creditTone === 'danger'
                                  ? colors.danger
                                  : colors.textMuted,
                        },
                      ]}
                    >
                      {acc.needs_relogin ? '需重登' : formatCredits(acc.credits)}
                    </Text>
                    <Text style={{ fontSize: 10, color: colors.textMuted }}>可用积分</Text>
                  </View>
                </View>

                <View style={{ marginTop: 10 }}>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                      有效期：{formatDuration(acc.remain_seconds)}
                    </Text>
                    <Text style={[styles.metaText, { color: colors.textMuted }]}>
                      成功 {formatNumber(acc.success_count)} · 失败 {formatNumber(acc.err_total)}
                    </Text>
                  </View>
                  <ProgressBar
                    ratio={ttlRatio}
                    tone={acc.remain_seconds < 86400 * 3 ? 'danger' : acc.remain_seconds < 86400 * 7 ? 'warning' : 'primary'}
                    height={5}
                  />
                </View>

                {(!!acc.proxy || (acc.weight && acc.weight !== 1) || !!acc.cool_remaining_sec || !!acc.rate_limited_models?.length) && (
                  <View style={styles.tagRow}>
                    {!!acc.proxy && <Badge small label={`出口: ${acc.proxy}`} tone="info" />}
                    {!!acc.weight && acc.weight !== 1 && <Badge small label={`权重 x${acc.weight}`} tone="purple" />}
                    {!!acc.cool_remaining_sec && acc.cool_remaining_sec > 0 && (
                      <Badge small label={`冷却剩 ${formatDuration(acc.cool_remaining_sec)}`} tone="warning" />
                    )}
                    {acc.rate_limited_models?.slice(0, 2).map((rl) => (
                      <Badge key={rl.model} small label={`限流: ${rl.model}`} tone="danger" />
                    ))}
                  </View>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Account Detail & Operations Sheet */}
      <SheetModal
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.nickname || selected.uid.slice(0, 8)} 运维操作` : ''}
      >
        {selected && (
          <View>
            <View style={[styles.detailGrid, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={styles.detailItem}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>状态</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 2 }}>
                  {getAccountState(selected).label}
                </Text>
              </View>
              <View style={styles.detailItem}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>积分</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.warning, marginTop: 2 }}>
                  {formatCredits(selected.credits)}
                </Text>
              </View>
              <View style={styles.detailItem}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>在途</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.info, marginTop: 2 }}>
                  {selected.in_flight ?? 0}
                </Text>
              </View>
              <View style={styles.detailItem}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>最近使用</Text>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 2 }}>
                  {formatRelativeTime(selected.last_used)}
                </Text>
              </View>
            </View>

            {!!selected.disabled_reason && (
              <Card style={{ marginTop: 10, borderColor: colors.danger, backgroundColor: colors.dangerSoft }}>
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
                  禁用原因：{selected.disabled_reason}
                </Text>
              </Card>
            )}

            <Text style={[styles.sheetSection, { color: colors.textSecondary }]}>常用运维</Text>
            <View style={styles.actionGrid}>
              <Button
                title="立即签到"
                size="sm"
                tone="success"
                variant="soft"
                icon="calendar-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    const r = await accountApi.checkin(selected.file, upstreamId);
                    return r.message || '签到完成';
                  })
                }
              />
              <Button
                title="连通测活"
                size="sm"
                tone="info"
                variant="soft"
                icon="pulse-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    const r = await accountApi.test(selected.file, upstreamId);
                    return r.message || (r.ok ? '账号可用' : '测活失败');
                  })
                }
              />
              <Button
                title="续期 Token"
                size="sm"
                tone="primary"
                variant="soft"
                icon="refresh-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    const r = await accountApi.refresh(selected.file, upstreamId);
                    return r.message || 'Token 续期成功';
                  })
                }
              />
              <Button
                title="刷新积分"
                size="sm"
                tone="warning"
                variant="soft"
                icon="diamond-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    await accountApi.refreshCredits(true, upstreamId, selected.file);
                    return '单账号积分已刷新';
                  })
                }
              />
              <Button
                title={selected.manual_disabled || selected.disabled_by_panel ? '重新启用' : '临时停用'}
                size="sm"
                tone="muted"
                variant="outline"
                icon={selected.manual_disabled || selected.disabled_by_panel ? 'play-outline' : 'pause-outline'}
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    const next = !(selected.manual_disabled || selected.disabled_by_panel);
                    const r = await accountApi.setDisabled(selected.file, next, upstreamId);
                    return r.message;
                  })
                }
              />
              <Button
                title={selected.cooling ? '清除冷却' : '冷却 30 分钟'}
                size="sm"
                tone="warning"
                variant="outline"
                icon="snow-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    if (selected.cooling) {
                      const r = await accountApi.clearCooling(selected.file, upstreamId);
                      return r.message;
                    }
                    const r = await accountApi.forceCooling(selected.file, 1800, '移动端手动冷却', upstreamId);
                    return r.message;
                  })
                }
              />
            </View>

            <View style={[styles.switchRow, { borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>不参与定时任务</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>仅跳过签到/保活等任务，仍正常转发请求</Text>
              </View>
              <Switch
                value={!!selected.skip_tasks}
                onValueChange={(v) =>
                  runAccountAction(async () => {
                    await accountApi.setSkipTasks(selected.file, v, upstreamId);
                    return v ? '已设置为跳过定时任务' : '已恢复参与定时任务';
                  })
                }
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
              />
            </View>

            <Text style={[styles.sheetSection, { color: colors.textSecondary }]}>属性配置</Text>
            <InputField label="备注" value={noteInput} onChangeText={setNoteInput} placeholder="例如：主力号" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <InputField
                  label="权重倍数"
                  value={weightInput}
                  onChangeText={setWeightInput}
                  keyboardType="decimal-pad"
                  placeholder="1"
                />
              </View>
              <View style={{ flex: 2 }}>
                <InputField
                  label="绑定出口代理线路"
                  value={proxyInput}
                  onChangeText={setProxyInput}
                  placeholder={proxyRoutes.length ? `可选: ${proxyRoutes.join(', ')}` : '留空跟随默认'}
                  autoCapitalize="none"
                />
              </View>
            </View>
            <Button
              title="保存备注 / 权重 / 代理"
              variant="soft"
              icon="save-outline"
              disabled={actionBusy}
              onPress={() =>
                runAccountAction(async () => {
                  await accountApi.setNote(selected.file, noteInput.trim(), upstreamId);
                  const w = Number(weightInput);
                  if (Number.isFinite(w) && w >= 0) {
                    await accountApi.setWeight(selected.file, w, upstreamId);
                  }
                  await accountApi.setProxy(selected.file, proxyInput.trim(), upstreamId);
                  return '账号属性已保存';
                })
              }
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Button
                title="扫码重登"
                tone="purple"
                variant="soft"
                icon="qr-code-outline"
                style={{ flex: 1 }}
                onPress={() => {
                  const uid = selected.uid;
                  setSelected(null);
                  startQrFlow(uid);
                }}
              />
              <Button
                title="删除账号"
                tone="danger"
                variant="soft"
                icon="trash-outline"
                style={{ flex: 1 }}
                onPress={() => confirmDelete(selected)}
              />
            </View>
          </View>
        )}
      </SheetModal>

      {/* QR Code Scan & Poll Sheet */}
      <SheetModal
        visible={qrVisible}
        onClose={closeQr}
        title={qrData?.target ? `重新扫码登录：${qrData.target.nickname}` : `扫码添加 ${realm === 'cn' ? '国内版' : '国际版'} 账号`}
      >
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          {realm === 'global' && (
            <View style={{ width: '100%', marginBottom: 10 }}>
              <InputField
                label="国际版地区代码（可选，如 SG / US）"
                value={regionInput}
                onChangeText={setRegionInput}
                autoCapitalize="characters"
                placeholder="例如 SG"
              />
            </View>
          )}

          {qrLoading ? (
            <View style={styles.qrPlaceholder}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ color: colors.textSecondary, marginTop: 10 }}>正在向服务端申请授权二维码...</Text>
            </View>
          ) : qrData ? (
            <>
              <View style={styles.qrFrame}>
                <QRCode value={qrData.authUrl} size={210} backgroundColor="#FFFFFF" color="#0F172A" />
              </View>
              <Badge
                label={
                  qrStatus === 'waiting'
                    ? '等待扫码确认...'
                    : qrStatus === 'success'
                      ? '授权成功'
                      : qrStatus === 'expired'
                        ? '二维码已过期'
                        : '授权异常'
                }
                tone={
                  qrStatus === 'success'
                    ? 'success'
                    : qrStatus === 'waiting'
                      ? 'info'
                      : qrStatus === 'expired'
                        ? 'warning'
                        : 'danger'
                }
              />
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 8 }}>
                {qrMsg}
              </Text>

              <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 16 }}>
                <Button
                  title="复制授权链接"
                  variant="soft"
                  tone="info"
                  icon="copy-outline"
                  style={{ flex: 1 }}
                  onPress={async () => {
                    await Clipboard.setStringAsync(qrData.authUrl);
                    showToast('已复制授权链接，可发到微信/QQ打开', 'success');
                  }}
                />
                <Button
                  title="直接打开"
                  variant="soft"
                  tone="primary"
                  icon="open-outline"
                  style={{ flex: 1 }}
                  onPress={() => Linking.openURL(qrData.authUrl)}
                />
              </View>

              <Button
                title="刷新二维码"
                variant="outline"
                tone="muted"
                icon="refresh-outline"
                style={{ width: '100%', marginTop: 10 }}
                onPress={() => startQrFlow(qrData.target?.uid)}
              />
            </>
          ) : (
            <View style={styles.qrPlaceholder}>
              <Text style={{ color: colors.danger, textAlign: 'center' }}>{qrMsg || '未能获取二维码'}</Text>
              <Button title="重试" onPress={() => startQrFlow()} style={{ marginTop: 12 }} />
            </View>
          )}
        </View>
      </SheetModal>

      {/* Import workbuddy-*.json Modal (Standalone Local Mode) */}
      <SheetModal visible={importOpen} onClose={() => setImportOpen(false)} title="导入账号 JSON (workbuddy-*.json)">
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10, lineHeight: 18 }}>
          直接粘贴单个 workbuddy-*.json 文件内容，或之前导出的 JSON 账号数组，所有凭据仅保存在本机安全存储中。
        </Text>
        <InputField
          label="JSON 内容"
          value={importText}
          onChangeText={setImportText}
          placeholder='{"account":{"uid":"...","nickname":"..."},"auth":{"accessToken":"...","refreshToken":"..."}}'
          multiline
          autoCapitalize="none"
          style={{ minHeight: 140, textAlignVertical: 'top', fontFamily: 'monospace', fontSize: 11 }}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            title="从剪贴板粘贴"
            variant="soft"
            tone="info"
            icon="clipboard-outline"
            style={{ flex: 1 }}
            onPress={async () => {
              const clip = await Clipboard.getStringAsync();
              if (clip) setImportText(clip);
            }}
          />
          <Button
            title="确认导入"
            icon="checkmark"
            loading={importing}
            style={{ flex: 1 }}
            onPress={async () => {
              if (!importText.trim()) {
                showToast('请先粘贴 JSON 内容', 'warning');
                return;
              }
              setImporting(true);
              try {
                const res = await localDataApi.importAccountsJson(importText);
                showToast(`导入成功：新增 ${res.imported}，更新 ${res.updated}`, 'success');
                setImportText('');
                setImportOpen(false);
                load();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '导入失败', 'danger');
              } finally {
                setImporting(false);
              }
            }}
          />
        </View>
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  summaryCard: { marginBottom: 12 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  summaryTitle: { fontSize: 15, fontWeight: '700' },
  summarySub: { fontSize: 12, marginTop: 2 },
  bulkRow: { flexDirection: 'row', gap: 8 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  accCard: { marginBottom: 10 },
  accTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  accName: { fontSize: 15, fontWeight: '700' },
  accUid: { fontSize: 11, marginTop: 3 },
  creditVal: { fontSize: 17, fontWeight: '800' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  metaText: { fontSize: 11 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  detailGrid: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
  },
  detailItem: { flex: 1, alignItems: 'center' },
  sheetSection: { fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionHalf: { width: '48.5%' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    marginTop: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  qrPlaceholder: { height: 220, alignItems: 'center', justifyContent: 'center', width: '100%' },
  qrFrame: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    marginBottom: 14,
  },
});
