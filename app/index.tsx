import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { accountApi, localDataApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, InputField, ProgressBar, SheetModal } from '@/components/ui';
import type { Account, AuthStartResult } from '@/types/api';
import {
  formatCredits,
  formatDuration,
  formatRelativeTime,
  getAccountState,
} from '@/utils/format';
import {
  DEFAULT_GATEWAY_PATH,
  DEFAULT_GATEWAY_PORT,
  detectDeviceLocalIp,
  getSavedGatewayPath,
  getSavedGatewayPort,
  normalizeGatewayPath,
  resolveEndpointInfo,
  saveGatewayPath,
  saveGatewayPort,
} from '@/utils/network';
import { probeLocalGateway } from '@/engine/localGateway';

const CHECKIN_HOURS: { label: string; hour: number }[] = [
  { label: '全天', hour: 0 },
  { label: '06:00', hour: 6 },
  { label: '08:00', hour: 8 },
  { label: '09:00', hour: 9 },
  { label: '12:00', hour: 12 },
];

const PATH_PRESETS: { label: string; value: string }[] = [
  { label: '/v1（默认）', value: '/v1' },
  { label: '/v1/chat/completions', value: '/v1/chat/completions' },
  { label: '/v1/messages', value: '/v1/messages' },
  { label: '/api/v1', value: '/api/v1' },
  { label: '无后缀', value: '' },
];

function maskApiKey(key?: string): string {
  if (!key) return '生成中...';
  if (key.length <= 16) return `${key.slice(0, 6)}••••••`;
  return `${key.slice(0, 12)}••••••••••••${key.slice(-4)}`;
}

export default function LiteHomeScreen() {
  const {
    colors,
    realm,
    showToast,
    autoKey,
    resetAutoKey,
    batteryStatus,
    refreshBatteryStatus,
    requestBatteryExemption,
    openSystemAppSettings,
    checkinStatus,
    refreshCheckinStatus,
    updateCheckinConfig,
    runCheckinNow,
    gateway,
    gatewayBusy,
    startGateway,
    stopGateway,
    refreshGatewayStatus,
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [localIp, setLocalIp] = useState('127.0.0.1');
  const [localPort, setLocalPort] = useState<number>(DEFAULT_GATEWAY_PORT);
  const [localPath, setLocalPath] = useState<string>(DEFAULT_GATEWAY_PATH);
  const [showPlainKey, setShowPlainKey] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [creditsBusy, setCreditsBusy] = useState(false);

  // Port & path suffix edit modals
  const [portModalOpen, setPortModalOpen] = useState(false);
  const [portDraft, setPortDraft] = useState(String(DEFAULT_GATEWAY_PORT));
  const [pathModalOpen, setPathModalOpen] = useState(false);
  const [pathDraft, setPathDraft] = useState(DEFAULT_GATEWAY_PATH);

  // Account detail sheet
  const [selected, setSelected] = useState<Account | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // QR / Browser login sheet & zero-power resume auto-detection
  const [qrVisible, setQrVisible] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [loginChecking, setLoginChecking] = useState(false);
  const [qrData, setQrData] = useState<AuthStartResult | null>(null);
  const [qrStatus, setQrStatus] = useState<'idle' | 'waiting' | 'success' | 'expired' | 'error'>('idle');
  const [qrMsg, setQrMsg] = useState('');
  const [hasPendingLogin, setHasPendingLogin] = useState(false);
  const [regionInput, setRegionInput] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const checkingRef = useRef(false);
  const qrVisibleRef = useRef(false);
  const qrContextRef = useRef<{
    state: string;
    realm: 'cn' | 'global';
    region?: string;
    createdAt: number;
  } | null>(null);

  useEffect(() => {
    qrVisibleRef.current = qrVisible;
  }, [qrVisible]);

  // Import JSON sheet
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [accRes, ip, port, savedPath] = await Promise.all([
        accountApi.list().catch(() => null),
        detectDeviceLocalIp(),
        getSavedGatewayPort(),
        getSavedGatewayPath(),
        refreshGatewayStatus(),
        refreshBatteryStatus(),
        refreshCheckinStatus(),
      ]);
      if (accRes) setAccounts(accRes.accounts || []);
      setLocalIp(ip);
      setLocalPort(port);
      setPortDraft(String(port));
      setLocalPath(savedPath);
      setPathDraft(savedPath);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '数据加载失败', 'danger');
    }
  }, [refreshBatteryStatus, refreshCheckinStatus, refreshGatewayStatus, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const clearPendingLogin = useCallback(() => {
    stopPolling();
    qrContextRef.current = null;
    setHasPendingLogin(false);
  }, [stopPolling]);

  const checkLoginOnce = useCallback(
    async (silent = true) => {
      const ctx = qrContextRef.current;
      if (!ctx || checkingRef.current) return;
      if (Date.now() - ctx.createdAt > 900_000) {
        clearPendingLogin();
        setQrStatus('expired');
        setQrMsg('二维码/登录链接已超过 15 分钟有效期，请重新获取');
        if (!silent) showToast('登录链接已过期，请重新获取', 'warning');
        return;
      }

      checkingRef.current = true;
      if (!silent) setLoginChecking(true);
      try {
        const poll = await accountApi.poll(ctx.state, ctx.realm, ctx.region, null);
        if (poll.status === 'success') {
          clearPendingLogin();
          setQrStatus('success');
          const label = poll.nickname || poll.uid || '账号';
          setQrMsg(`登录成功：${label}，已自动保存`);
          setQrVisible(false);
          showToast(`登录成功：${label}，已自动保存`, 'success');
          await loadAll();
        } else if (poll.status === 'expired' || poll.status === 'invalid') {
          clearPendingLogin();
          setQrStatus('expired');
          setQrMsg('二维码/链接已过期，请点击刷新重新生成');
          if (!silent) showToast('二维码/链接已过期，请重新生成', 'warning');
        } else if (poll.status === 'realm_mismatch' || poll.status === 'account_mismatch') {
          clearPendingLogin();
          setQrStatus('error');
          const msg =
            poll.status === 'realm_mismatch'
              ? `版本不匹配：期望 ${poll.expected}，实际登录为 ${poll.got}`
              : `账号不匹配：请登录 ${poll.expected_name || poll.expected_uid}`;
          setQrMsg(msg);
          if (!silent) showToast(msg, 'danger');
        } else if (!silent) {
          showToast('暂未检测到登录完成，请在完成授权后再试', 'info');
        }
      } catch {
        if (!silent) showToast('检测失败，请确认网络正常后重试', 'warning');
      } finally {
        checkingRef.current = false;
        if (!silent) setLoginChecking(false);
      }
    },
    [clearPendingLogin, loadAll, showToast],
  );

  const startForegroundPolling = useCallback(() => {
    stopPolling();
    if (AppState.currentState !== 'active' || !qrContextRef.current) return;
    pollRef.current = setInterval(() => {
      if (AppState.currentState !== 'active' || !qrContextRef.current) {
        stopPolling();
        return;
      }
      checkLoginOnce(true);
    }, 2500);
  }, [checkLoginOnce, stopPolling]);

  // Stop polling in background (power saving); auto-check immediately when returning from browser
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopPolling();
      } else if (qrContextRef.current) {
        checkLoginOnce(false);
        if (qrVisibleRef.current) {
          startForegroundPolling();
        }
      }
    });
    return () => {
      sub.remove();
      stopPolling();
    };
  }, [checkLoginOnce, startForegroundPolling, stopPolling]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const realmAccounts = useMemo(
    () => accounts.filter((a) => (a.realm ?? 'cn') === realm),
    [accounts, realm],
  );

  const endpoint = useMemo(
    () => resolveEndpointInfo(localIp, gateway.running ? gateway.port : localPort, null, localPath),
    [localIp, localPort, localPath, gateway.running, gateway.port],
  );

  const totalCredits = useMemo(
    () => realmAccounts.reduce((s, a) => s + (a.credits ?? 0), 0),
    [realmAccounts],
  );

  const healthyCount = useMemo(
    () => realmAccounts.filter((a) => getAccountState(a).kind === 'healthy').length,
    [realmAccounts],
  );

  const handleToggleGateway = async (next: boolean) => {
    if (!gateway.supported) {
      showToast('当前环境不含本地后台网关原生模块，请安装 Android APK', 'warning');
      return;
    }
    if (next) {
      const st = await startGateway(localPort);
      if (st.running) {
        showToast(`后台服务已启动，监听端口 :${st.port}`, 'success');
      } else {
        showToast(st.error || '启动失败，请更换端口重试', 'danger');
      }
    } else {
      await stopGateway();
      showToast('后台服务已停止', 'info');
    }
  };

  const handleProbe = async () => {
    setProbing(true);
    setProbeMsg(null);
    try {
      const targetPort = gateway.running ? gateway.port : localPort;
      const res = await probeLocalGateway('127.0.0.1', targetPort);
      setProbeMsg(res.ok ? `自测通过：${res.detail}` : `暂不可达：${res.detail}`);
      showToast(res.ok ? `后台服务正常 (${res.latencyMs}ms)` : `端口 ${targetPort} 暂不可达`, res.ok ? 'success' : 'danger');
      await refreshGatewayStatus();
    } finally {
      setProbing(false);
    }
  };

  const handleResetKey = () => {
    Alert.alert(
      '重置自动密钥',
      '重置后旧密钥将立即失效，需要更新客户端配置。确定要重新生成吗？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认重置',
          style: 'destructive',
          onPress: async () => {
            try {
              await resetAutoKey();
              setShowPlainKey(true);
              showToast('已生成并永久保存新密钥', 'success');
            } catch (e: unknown) {
              showToast(e instanceof Error ? e.message : '重置失败', 'danger');
            }
          },
        },
      ],
    );
  };

  const handleManualCheckin = async () => {
    setCheckinBusy(true);
    try {
      const res = await runCheckinNow(true);
      showToast(res.message, res.succeeded > 0 || res.already > 0 ? 'success' : 'warning');
      await loadAll();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '签到失败', 'danger');
    } finally {
      setCheckinBusy(false);
    }
  };

  const handleRefreshCredits = async () => {
    setCreditsBusy(true);
    try {
      const res = await accountApi.refreshCredits(true);
      showToast(`积分刷新完成：${res.succeeded}/${res.total} 成功`, 'success');
      await loadAll();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '刷新积分失败', 'danger');
    } finally {
      setCreditsBusy(false);
    }
  };

  const startQrFlow = async (reloginUid?: string) => {
    clearPendingLogin();
    setQrVisible(true);
    setQrLoading(true);
    setQrData(null);
    setQrStatus('idle');
    setQrMsg('');
    try {
      const region = realm === 'global' && regionInput.trim() ? regionInput.trim() : undefined;
      const data = await accountApi.start(realm, null, region, undefined, reloginUid);
      setQrData(data);
      qrContextRef.current = { state: data.state, realm: data.realm, region, createdAt: Date.now() };
      setHasPendingLogin(true);
      setQrStatus('waiting');
      setQrMsg('可用微信/QQ 扫码，或复制/直接用浏览器打开登录，完成后切回本 App 将自动登录');
      startForegroundPolling();
    } catch (e: unknown) {
      setQrStatus('error');
      setQrMsg(e instanceof Error ? e.message : '生成二维码/登录链接失败');
    } finally {
      setQrLoading(false);
    }
  };

  const closeQr = () => {
    stopPolling();
    setQrVisible(false);
  };

  const runAccountAction = async (fn: () => Promise<string>, closeAfter = false) => {
    setActionBusy(true);
    try {
      const msg = await fn();
      showToast(msg, 'success');
      if (closeAfter) setSelected(null);
      await loadAll();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDelete = (acc: Account) => {
    Alert.alert('删除账号', `确定删除「${acc.nickname}」吗？此操作不可撤销。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () =>
          runAccountAction(async () => {
            await accountApi.remove(acc.file, null);
            return `已删除账号 ${acc.nickname}`;
          }, true),
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* 1. Background Service & Battery Protection */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Ionicons name="shield-checkmark-outline" size={18} color={gateway.running ? colors.success : colors.textMuted} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>后台进程与省电保护</Text>
              <Badge
                small
                label={
                  !gateway.supported
                    ? '仅 APK 支持'
                    : gateway.running
                      ? `运行中 :${gateway.port}`
                      : gateway.error
                        ? '启动异常'
                        : '已停止'
                }
                tone={
                  !gateway.supported
                    ? 'warning'
                    : gateway.running
                      ? 'success'
                      : gateway.error
                        ? 'danger'
                        : 'muted'
                }
              />
            </View>
            <Switch
              value={gateway.running}
              disabled={gatewayBusy || !gateway.supported}
              onValueChange={handleToggleGateway}
              trackColor={{ false: colors.borderStrong, true: colors.success }}
              thumbColor="#FFFFFF"
            />
          </View>

          {!!gateway.error && (
            <View style={[styles.noticeBox, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
              <Text style={{ color: colors.danger, fontSize: 11, lineHeight: 16 }}>
                异常：{gateway.error}（可点击下方「修改端口」换一个 1024-65535 端口）
              </Text>
            </View>
          )}

          <View style={[styles.statusStrip, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
            <View style={styles.statusItem}>
              <Ionicons
                name={batteryStatus.ignoringBatteryOptimizations ? 'checkmark-circle' : 'alert-circle'}
                size={15}
                color={batteryStatus.ignoringBatteryOptimizations ? colors.success : colors.warning}
              />
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600', flex: 1 }}>
                电池优化白名单：{batteryStatus.ignoringBatteryOptimizations ? '已开启' : '未开启（建议开启防杀后台）'}
              </Text>
            </View>
            <View style={styles.statusItem}>
              <Ionicons name="checkmark-circle" size={15} color={colors.success} />
              <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}>
                开机自启与防划掉保护：已开启
              </Text>
            </View>
          </View>

          <View style={styles.btnRow}>
            {!batteryStatus.ignoringBatteryOptimizations && (
              <Button
                title="一键开启后台保护"
                size="sm"
                tone="warning"
                variant="soft"
                icon="battery-charging-outline"
                style={{ flex: 1 }}
                onPress={async () => {
                  const ok = await requestBatteryExemption();
                  if (!ok) {
                    showToast('请在系统 APK 环境下设置电池优化白名单', 'info');
                  }
                }}
              />
            )}
            <Button
              title="系统自启动设置"
              size="sm"
              tone="info"
              variant="soft"
              icon="settings-outline"
              style={{ flex: 1 }}
              onPress={async () => {
                const ok = await openSystemAppSettings();
                if (!ok) showToast('请在系统 APK 环境下打开应用设置', 'info');
              }}
            />
          </View>

          <View style={[styles.btnRow, { marginTop: 8 }]}>
            <Button
              title={probing ? '检测中...' : '自测连通'}
              size="sm"
              variant="outline"
              tone="info"
              icon="pulse-outline"
              loading={probing}
              style={{ flex: 1 }}
              onPress={handleProbe}
            />
            <Button
              title={`修改端口 (:${localPort})`}
              size="sm"
              variant="outline"
              tone="muted"
              icon="create-outline"
              style={{ flex: 1 }}
              onPress={() => {
                setPortDraft(String(localPort));
                setPortModalOpen(true);
              }}
            />
          </View>

          <Text style={[styles.hintText, { color: colors.textMuted }]}>
            {probeMsg || '低功耗模式：零后台轮询 · 无常驻唤醒锁 · 已关闭抓包日志'}
          </Text>
        </Card>

        {/* 2. Auto-Created Persistent API Key */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Ionicons name="key-outline" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>自动密钥</Text>
              <Badge small label="永久保存" tone="success" />
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{autoKey?.name || '默认自动密钥'}</Text>
          </View>

          <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 8 }}>
            首次打开自动创建，已写入原生持久层与安全存储，关闭 APP 或重启手机绝不丢失。
          </Text>

          <View style={[styles.keyBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
            <Text selectable style={[styles.keyText, { color: colors.success }]} numberOfLines={2}>
              {showPlainKey ? autoKey?.key || '生成中...' : maskApiKey(autoKey?.key)}
            </Text>
            <TouchableOpacity onPress={() => setShowPlainKey((v) => !v)} hitSlop={8} style={{ padding: 4 }}>
              <Ionicons name={showPlainKey ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.btnRow}>
            <Button
              title="复制密钥"
              size="sm"
              icon="copy-outline"
              style={{ flex: 1 }}
              onPress={async () => {
                if (!autoKey?.key) return;
                await Clipboard.setStringAsync(autoKey.key);
                showToast('已复制 API 密钥', 'success');
              }}
            />
            <Button
              title="重置密钥"
              size="sm"
              variant="soft"
              tone="danger"
              icon="refresh-outline"
              onPress={handleResetKey}
            />
          </View>

          <View style={{ marginTop: 10, gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                当前后缀：{localPath || '无后缀'}
              </Text>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  setPathDraft(localPath);
                  setPathModalOpen(true);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 2 }}
              >
                <Ionicons name="create-outline" size={13} color={colors.primary} />
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '600' }}>修改后缀</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.urlRow, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>本机接口地址（推荐同手机客户端）</Text>
                <Text selectable numberOfLines={1} style={[styles.urlText, { color: colors.text }]}>
                  {endpoint.loopbackUrlV1}
                </Text>
              </View>
              <TouchableOpacity
                onPress={async () => {
                  await Clipboard.setStringAsync(endpoint.loopbackUrlV1);
                  showToast('已复制本机接口地址', 'success');
                }}
                style={[styles.copyChip, { backgroundColor: colors.primarySoft }]}
              >
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>复制</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.urlRow, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>局域网地址（同 Wi-Fi 设备共享）</Text>
                <Text selectable numberOfLines={1} style={[styles.urlText, { color: colors.textSecondary }]}>
                  {endpoint.baseUrlV1}
                </Text>
              </View>
              <TouchableOpacity
                onPress={async () => {
                  await Clipboard.setStringAsync(endpoint.baseUrlV1);
                  showToast('已复制局域网接口地址', 'success');
                }}
                style={[styles.copyChip, { backgroundColor: colors.infoSoft }]}
              >
                <Text style={{ color: colors.info, fontSize: 11, fontWeight: '700' }}>复制</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Card>

        {/* 3. Daily Auto Check-In */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Ionicons name="calendar-outline" size={18} color={colors.success} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>账号每日自动签到</Text>
            </View>
            <Switch
              value={checkinStatus.enabled}
              onValueChange={async (enabled) => {
                await updateCheckinConfig(enabled, checkinStatus.hour);
                showToast(enabled ? '已开启每日自动签到' : '已关闭每日自动签到', 'info');
              }}
              trackColor={{ false: colors.borderStrong, true: colors.success }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.checkinMetaRow}>
            <Badge
              small
              label={`今日已签 ${checkinStatus.checkedInCount}/${checkinStatus.eligibleCount}`}
              tone={
                checkinStatus.eligibleCount > 0 && checkinStatus.checkedInCount >= checkinStatus.eligibleCount
                  ? 'success'
                  : 'info'
              }
            />
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              上次执行：{checkinStatus.lastRunDate || '尚未执行'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 10, flexWrap: 'wrap' }}>
            {CHECKIN_HOURS.map((opt) => {
              const active = checkinStatus.hour === opt.hour;
              return (
                <TouchableOpacity
                  key={opt.hour}
                  activeOpacity={0.75}
                  onPress={async () => {
                    await updateCheckinConfig(checkinStatus.enabled, opt.hour);
                    showToast(`自动签到时间已设为：${opt.label}`, 'success');
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.cardAlt,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.primary : colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.btnRow}>
            <Button
              title={checkinBusy ? '签到中...' : '立即签到'}
              size="sm"
              tone="success"
              variant="soft"
              icon="checkmark-done-outline"
              loading={checkinBusy}
              style={{ flex: 1 }}
              onPress={handleManualCheckin}
            />
            <Button
              title={creditsBusy ? '刷新中...' : '刷新积分'}
              size="sm"
              tone="warning"
              variant="soft"
              icon="sparkles-outline"
              loading={creditsBusy}
              style={{ flex: 1 }}
              onPress={handleRefreshCredits}
            />
          </View>

          {!!checkinStatus.lastMessage && (
            <Text style={[styles.hintText, { color: colors.textMuted }]}>{checkinStatus.lastMessage}</Text>
          )}
        </Card>

        {/* 4. Accounts Login & Management */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Ionicons name="people-outline" size={18} color={colors.info} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                账号登录（{realm === 'cn' ? '国内版' : '国际版'}）
              </Text>
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
              健康 {healthyCount}/{realmAccounts.length} · 积分 {formatCredits(totalCredits)}
            </Text>
          </View>

          <View style={[styles.btnRow, { marginTop: 10, marginBottom: 12 }]}>
            <Button
              title="添加账号"
              size="sm"
              icon="qr-code-outline"
              style={{ flex: 1.2 }}
              onPress={() => startQrFlow()}
            />
            <Button
              title="导入 JSON"
              size="sm"
              variant="outline"
              tone="primary"
              icon="download-outline"
              style={{ flex: 1 }}
              onPress={() => setImportOpen(true)}
            />
            <Button
              title="导出"
              size="sm"
              variant="outline"
              tone="muted"
              icon="share-outline"
              onPress={async () => {
                const json = await localDataApi.exportAccountsJson();
                await Clipboard.setStringAsync(json);
                showToast('已复制账号备份到剪贴板', 'success');
              }}
            />
          </View>

          {hasPendingLogin && !qrVisible && (
            <View style={[styles.pendingBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="time-outline" size={15} color={colors.primary} />
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600', flex: 1 }}>
                    等待登录完成 · 切回自动检测
                  </Text>
                </View>
                <TouchableOpacity hitSlop={8} onPress={clearPendingLogin}>
                  <Ionicons name="close" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <View style={[styles.btnRow, { marginTop: 8 }]}>
                <Button
                  title="查看二维码/链接"
                  size="sm"
                  variant="soft"
                  tone="primary"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setQrVisible(true);
                    startForegroundPolling();
                  }}
                />
                <Button
                  title={loginChecking ? '检测中...' : '立即检测'}
                  size="sm"
                  tone="success"
                  variant="soft"
                  loading={loginChecking}
                  style={{ flex: 1 }}
                  onPress={() => checkLoginOnce(false)}
                />
              </View>
            </View>
          )}

          {realmAccounts.length === 0 ? (
            <EmptyBox
              icon="person-add-outline"
              title="暂无已登录账号"
              subtitle="点击上方「添加账号」，支持扫码或浏览器打开登录"
            />
          ) : (
            <View style={{ gap: 8 }}>
              {realmAccounts.map((acc) => {
                const st = getAccountState(acc);
                const ttlRatio =
                  acc.ttl_seconds && acc.ttl_seconds > 0
                    ? Math.max(0, Math.min(1, acc.remain_seconds / acc.ttl_seconds))
                    : acc.is_expired
                      ? 0
                      : 0.7;
                return (
                  <TouchableOpacity
                    key={acc.file}
                    activeOpacity={0.78}
                    onPress={() => setSelected(acc)}
                    style={[styles.accItem, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }} numberOfLines={1}>
                            {acc.nickname || acc.uid.slice(0, 8)}
                          </Text>
                          <Badge small label={st.label} tone={st.tone} />
                          {acc.checkin_today ? <Badge small label="今日已签" tone="success" /> : null}
                        </View>
                        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>
                          有效期 {formatDuration(acc.remain_seconds)} · 最近 {formatRelativeTime(acc.last_used)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: colors.warning, fontSize: 15, fontWeight: '800' }}>
                          {acc.needs_relogin ? '需重登' : formatCredits(acc.credits)}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10 }}>可用积分</Text>
                      </View>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      <ProgressBar
                        ratio={ttlRatio}
                        tone={acc.remain_seconds < 86400 * 3 ? 'danger' : 'primary'}
                        height={4}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Card>

        <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 6 }}>
          WorkBuddy 精简版 v1.3.2 · 本机直连 · 极简低功耗
        </Text>
      </ScrollView>

      {/* Edit Endpoint Path Suffix Sheet */}
      <SheetModal visible={pathModalOpen} onClose={() => setPathModalOpen(false)} title="自定义接口地址后缀">
        <InputField
          label="自定义后缀（留空则不加后缀）"
          value={pathDraft}
          onChangeText={setPathDraft}
          placeholder="例如 /v1、/api/v1 或 /v1/chat/completions"
          autoCapitalize="none"
          autoCorrect={false}
          hint="保存后立即生效，并永久写入本地存储（关闭 APP / 重启手机不丢失）"
        />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {PATH_PRESETS.map((opt) => {
            const active = normalizeGatewayPath(pathDraft) === opt.value;
            return (
              <TouchableOpacity
                key={opt.label}
                activeOpacity={0.75}
                onPress={() => setPathDraft(opt.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.cardAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? colors.primary : colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.statusStrip, { backgroundColor: colors.cardAlt, borderColor: colors.border, marginTop: 0 }]}>
          <Text style={{ color: colors.textMuted, fontSize: 10 }}>实时预览（本机地址）</Text>
          <Text selectable style={[styles.urlText, { color: colors.text }]}>
            {`http://127.0.0.1:${gateway.running ? gateway.port : localPort}${normalizeGatewayPath(pathDraft)}`}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4 }}>实时预览（局域网地址）</Text>
          <Text selectable style={[styles.urlText, { color: colors.textSecondary }]}>
            {`http://${localIp}:${gateway.running ? gateway.port : localPort}${normalizeGatewayPath(pathDraft)}`}
          </Text>
        </View>

        <Button
          title="保存后缀"
          icon="checkmark"
          onPress={async () => {
            const saved = await saveGatewayPath(pathDraft);
            setLocalPath(saved);
            setPathDraft(saved);
            setPathModalOpen(false);
            showToast('接口后缀已保存并立即生效', 'success');
          }}
        />
      </SheetModal>

      {/* Edit Port Sheet */}
      <SheetModal visible={portModalOpen} onClose={() => setPortModalOpen(false)} title="修改后台服务端口">
        <InputField
          label="端口号 (1024 - 65535)"
          value={portDraft}
          onChangeText={setPortDraft}
          keyboardType="number-pad"
          placeholder="7864"
          hint="保存后将自动重启后台监听服务（默认 7864）"
        />
        <Button
          title="保存并重启"
          icon="checkmark"
          loading={gatewayBusy}
          onPress={async () => {
            const p = Number(portDraft);
            if (!Number.isInteger(p) || p < 1024 || p > 65535) {
              showToast('端口需在 1024 - 65535 之间', 'warning');
              return;
            }
            const saved = await saveGatewayPort(p);
            setLocalPort(saved);
            setPortModalOpen(false);
            if (gateway.supported) {
              const st = await startGateway(saved);
              if (st.running) {
                showToast(`已切换并重启至端口 :${st.port}`, 'success');
              } else {
                showToast(st.error || '端口启动失败', 'danger');
              }
            } else {
              showToast(`已保存端口 :${saved}`, 'success');
            }
          }}
        />
      </SheetModal>

      {/* Account Actions Sheet */}
      <SheetModal
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.nickname || selected.uid.slice(0, 8)} 操作` : ''}
      >
        {selected && (
          <View>
            <View style={[styles.detailGrid, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={styles.detailCol}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>状态</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 2 }}>
                  {getAccountState(selected).label}
                </Text>
              </View>
              <View style={styles.detailCol}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>积分</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.warning, marginTop: 2 }}>
                  {formatCredits(selected.credits)}
                </Text>
              </View>
              <View style={styles.detailCol}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>有效期</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, marginTop: 2 }}>
                  {formatDuration(selected.remain_seconds)}
                </Text>
              </View>
            </View>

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
                    const r = await accountApi.checkin(selected.file, null);
                    return r.message || '签到完成';
                  })
                }
              />
              <Button
                title="刷新积分"
                size="sm"
                tone="warning"
                variant="soft"
                icon="sparkles-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    await accountApi.refreshCredits(true, null, selected.file);
                    return '积分已刷新';
                  })
                }
              />
              <Button
                title="续期令牌"
                size="sm"
                tone="primary"
                variant="soft"
                icon="refresh-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() =>
                  runAccountAction(async () => {
                    const r = await accountApi.refresh(selected.file, null);
                    return r.message || '令牌已续期';
                  })
                }
              />
              <Button
                title="重新登录"
                size="sm"
                tone="info"
                variant="soft"
                icon="qr-code-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() => {
                  const uid = selected.uid;
                  setSelected(null);
                  startQrFlow(uid);
                }}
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
                    const r = await accountApi.setDisabled(selected.file, next, null);
                    return r.message;
                  }, true)
                }
              />
              <Button
                title="删除账号"
                size="sm"
                tone="danger"
                variant="soft"
                icon="trash-outline"
                disabled={actionBusy}
                style={styles.actionHalf}
                onPress={() => confirmDelete(selected)}
              />
            </View>
          </View>
        )}
      </SheetModal>

      {/* Dual-Mode Login Sheet: QR Code + Browser Link + Auto/Manual Check */}
      <SheetModal
        visible={qrVisible}
        onClose={closeQr}
        title={qrData?.target ? `重新登录：${qrData.target.nickname}` : `扫码 / 浏览器登录（${realm === 'cn' ? '国内版' : '国际版'}）`}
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
              <Text style={{ color: colors.textSecondary, marginTop: 10 }}>正在生成授权二维码与登录链接...</Text>
            </View>
          ) : qrData ? (
            <>
              <View style={styles.qrFrame}>
                <QRCode value={qrData.authUrl} size={196} backgroundColor="#FFFFFF" color="#0F172A" />
              </View>
              <Badge
                label={
                  qrStatus === 'waiting'
                    ? '等待扫码或浏览器登录...'
                    : qrStatus === 'success'
                      ? '登录成功'
                      : qrStatus === 'expired'
                        ? '链接已过期'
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
              <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 18 }}>
                {qrMsg}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 14 }}>
                <Button
                  title="复制链接"
                  variant="soft"
                  tone="info"
                  icon="copy-outline"
                  style={{ flex: 1 }}
                  onPress={async () => {
                    await Clipboard.setStringAsync(qrData.authUrl);
                    showToast('已复制登录链接，可发到微信/QQ或浏览器打开', 'success');
                  }}
                />
                <Button
                  title="直接打开浏览器"
                  variant="soft"
                  tone="primary"
                  icon="open-outline"
                  style={{ flex: 1 }}
                  onPress={() => Linking.openURL(qrData.authUrl)}
                />
              </View>
              <Button
                title={loginChecking ? '检测中...' : '我已登录，立即检测'}
                tone="success"
                icon="checkmark-circle-outline"
                loading={loginChecking}
                style={{ width: '100%', marginTop: 8 }}
                onPress={() => checkLoginOnce(false)}
              />
              <Button
                title="刷新二维码 / 链接"
                variant="outline"
                tone="muted"
                icon="refresh-outline"
                style={{ width: '100%', marginTop: 8 }}
                onPress={() => startQrFlow(qrData.target?.uid)}
              />
            </>
          ) : (
            <View style={styles.qrPlaceholder}>
              <Text style={{ color: colors.danger, textAlign: 'center' }}>{qrMsg || '未能获取登录信息'}</Text>
              <Button title="重试" onPress={() => startQrFlow()} style={{ marginTop: 12 }} />
            </View>
          )}
        </View>
      </SheetModal>

      {/* Import JSON Sheet */}
      <SheetModal visible={importOpen} onClose={() => setImportOpen(false)} title="导入账号备份 JSON">
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10, lineHeight: 18 }}>
          支持粘贴单个 workbuddy-*.json 或导出的 JSON 账号数组，仅保存在本机持久存储中。
        </Text>
        <InputField
          label="JSON 内容"
          value={importText}
          onChangeText={setImportText}
          placeholder='{"account":{"uid":"..."},"auth":{"accessToken":"..."}}'
          multiline
          autoCapitalize="none"
          style={{ minHeight: 130, textAlignVertical: 'top', fontFamily: 'monospace', fontSize: 11 }}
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
                await loadAll();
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
  card: { marginBottom: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  noticeBox: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10 },
  statusStrip: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10, marginBottom: 10, gap: 6 },
  statusItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  btnRow: { flexDirection: 'row', gap: 8 },
  hintText: { fontSize: 11, marginTop: 8 },
  keyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  keyText: { flex: 1, fontFamily: 'monospace', fontSize: 12, fontWeight: '600' },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 7,
  },
  urlText: { fontFamily: 'monospace', fontSize: 11, marginTop: 2 },
  copyChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  checkinMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  chip: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  accItem: { borderRadius: 12, borderWidth: 1, padding: 11 },
  detailGrid: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, paddingVertical: 10, marginBottom: 12 },
  detailCol: { flex: 1, alignItems: 'center' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionHalf: { width: '48.5%' },
  pendingBanner: { borderRadius: 12, borderWidth: 1, padding: 10, marginBottom: 10 },
  qrPlaceholder: { height: 220, alignItems: 'center', justifyContent: 'center', width: '100%' },
  qrFrame: { padding: 14, backgroundColor: '#FFFFFF', borderRadius: 18, marginBottom: 12 },
});
