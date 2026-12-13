import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { keyApi, modelApi, upstreamsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import {
  Badge,
  Button,
  Card,
  EmptyBox,
  InputField,
  ProgressBar,
  SegmentedControl,
  SheetModal,
} from '@/components/ui';
import type { ApiKey, CatalogModel, UpstreamEndpoint } from '@/types/api';
import { formatCredits, formatDateTime, formatRelativeTime, formatTokens } from '@/utils/format';
import {
  DEFAULT_GATEWAY_PORT,
  detectDeviceLocalIp,
  getSavedGatewayPort,
  resolveEndpointInfo,
  saveGatewayPort,
} from '@/utils/network';
import { probeLocalGateway } from '@/engine/localGateway';

export default function KeysScreen() {
  const {
    colors,
    realm,
    activeProfile,
    showToast,
    gateway,
    gatewayBusy,
    startGateway,
    stopGateway,
    refreshGatewayStatus,
  } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [upstreams, setUpstreams] = useState<UpstreamEndpoint[]>([]);
  const [tab, setTab] = useState<'manual' | 'packet'>('manual');
  const [search, setSearch] = useState('');

  // Device Local IP & Port state
  const [localIp, setLocalIp] = useState('获取中...');
  const [localPort, setLocalPort] = useState<number>(DEFAULT_GATEWAY_PORT);
  const [portModalOpen, setPortModalOpen] = useState(false);
  const [portDraft, setPortDraft] = useState(String(DEFAULT_GATEWAY_PORT));
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<string | null>(null);

  // Create / Edit modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<ApiKey | null>(null);
  const [name, setName] = useState('');
  const [keyRealm, setKeyRealm] = useState<'cn' | 'global' | ''>('cn');
  const [upstreamId, setUpstreamId] = useState<number | null>(null);
  const [quotaTokens, setQuotaTokens] = useState('');
  const [dailyQuota, setDailyQuota] = useState('');
  const [quotaCredit, setQuotaCredit] = useState('');
  const [maxIps, setMaxIps] = useState('0');
  const [ttlDays, setTtlDays] = useState('');
  const [ipAllowlist, setIpAllowlist] = useState('');
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [customModelsText, setCustomModelsText] = useState('');
  const [availableModels, setAvailableModels] = useState<CatalogModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsSourceLabel, setModelsSourceLabel] = useState('');
  const [modelFilter, setModelFilter] = useState('');
  const [saving, setSaving] = useState(false);

  // Plaintext reveal modal
  const [revealed, setRevealed] = useState<{ title: string; key: string } | null>(null);

  const loadNetwork = useCallback(async () => {
    const [ip, port] = await Promise.all([detectDeviceLocalIp(), getSavedGatewayPort(), refreshGatewayStatus()]);
    setLocalIp(ip);
    setLocalPort(port);
    setPortDraft(String(port));
  }, [refreshGatewayStatus]);

  const handleToggleGateway = async (next: boolean) => {
    if (!gateway.supported) {
      showToast('当前环境不含本地网关原生模块，请安装 Android 新版 APK', 'warning');
      return;
    }
    if (next) {
      const st = await startGateway(localPort);
      if (st.running) {
        showToast(`手机本地 HTTP 网关已启动：0.0.0.0:${st.port}`, 'success');
      } else {
        showToast(st.error || '本地网关启动失败，请更换端口重试', 'danger');
      }
    } else {
      await stopGateway();
      showToast('手机本地 HTTP 网关已停止', 'info');
    }
  };

  const handleProbeGateway = async () => {
    setProbing(true);
    setProbeMsg(null);
    try {
      const targetPort = gateway.running ? gateway.port : localPort;
      const res = await probeLocalGateway('127.0.0.1', targetPort);
      setProbeMsg(res.ok ? `自测通过：${res.detail}` : `无法访问：${res.detail}`);
      showToast(res.ok ? `连通性正常 (${res.latencyMs}ms)` : `端口 ${targetPort} 暂不可达`, res.ok ? 'success' : 'danger');
      await refreshGatewayStatus();
    } finally {
      setProbing(false);
    }
  };

  const load = useCallback(async () => {
    try {
      const [list, ups] = await Promise.all([
        keyApi.list(),
        upstreamsApi.list().catch(() => ({ items: [] })),
      ]);
      setKeys(list || []);
      setUpstreams(ups.items || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载密钥失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
    loadNetwork();
  }, [load, loadNetwork]);

  // Auto-fetch available models when Create/Edit modal is open or realm changes
  const fetchAvailableModels = useCallback(
    async (targetRealm: 'cn' | 'global' | '', force = false) => {
      setModelsLoading(true);
      try {
        if (targetRealm === '') {
          const [cnCat, glCat] = await Promise.all([
            modelApi.catalog('cn', force).catch(() => null),
            modelApi.catalog('global', force).catch(() => null),
          ]);
          const map = new Map<string, CatalogModel>();
          for (const m of [...(cnCat?.models || []), ...(glCat?.models || [])]) {
            if (!map.has(m.id)) map.set(m.id, m);
          }
          setAvailableModels(Array.from(map.values()));
          setModelsSourceLabel(`已自动获取 ${map.size} 个可用模型（国内 + 国际）`);
        } else {
          const cat = await modelApi.catalog(targetRealm, force);
          setAvailableModels(cat.models || []);
          setModelsSourceLabel(`${cat.source_label} · 共 ${cat.models?.length ?? 0} 个模型`);
        }
      } catch (e: unknown) {
        setAvailableModels([]);
        setModelsSourceLabel(e instanceof Error ? e.message : '获取模型列表失败');
      } finally {
        setModelsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (modalVisible) {
      fetchAvailableModels(keyRealm, false);
    }
  }, [modalVisible, keyRealm, fetchAvailableModels]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), loadNetwork()]);
    setRefreshing(false);
  };

  const endpoint = useMemo(
    () => resolveEndpointInfo(localIp, localPort, activeProfile),
    [localIp, localPort, activeProfile],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      const isPacket = k.packet_id != null;
      if (tab === 'manual' && isPacket) return false;
      if (tab === 'packet' && !isPacket) return false;
      if (q) {
        return (
          k.name.toLowerCase().includes(q) ||
          k.prefix.toLowerCase().includes(q) ||
          k.models.some((m) => m.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [keys, tab, search]);

  const filteredAvailableModels = useMemo(() => {
    const q = modelFilter.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.name || '').toLowerCase().includes(q) ||
        (m.series || '').toLowerCase().includes(q),
    );
  }, [availableModels, modelFilter]);

  const toggleModel = (modelId: string) => {
    setSelectedModels((prev) =>
      prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId],
    );
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setKeyRealm(realm);
    setUpstreamId(null);
    setQuotaTokens('');
    setDailyQuota('');
    setQuotaCredit('');
    setMaxIps('0');
    setTtlDays('');
    setIpAllowlist('');
    setSelectedModels([]);
    setCustomModelsText('');
    setModelFilter('');
    setModalVisible(true);
  };

  const openEdit = (k: ApiKey) => {
    setEditing(k);
    setName(k.name);
    setKeyRealm(k.realm || '');
    setUpstreamId(k.upstream_id ?? null);
    setQuotaTokens(k.quota ? String(k.quota) : '');
    setDailyQuota(k.daily_quota ? String(k.daily_quota) : '');
    setQuotaCredit(k.quota_credit ? String(k.quota_credit) : '');
    setMaxIps(String(k.max_ips || 0));
    setTtlDays('');
    setIpAllowlist((k.ip_allowlist || []).join(', '));
    setSelectedModels(k.models || []);
    setCustomModelsText('');
    setModelFilter('');
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('请输入密钥名称', 'warning');
      return;
    }
    setSaving(true);
    try {
      const splitList = (s: string) =>
        s
          .split(/[\n,，]+/)
          .map((x) => x.trim())
          .filter(Boolean);

      const finalModels = Array.from(new Set([...selectedModels, ...splitList(customModelsText)]));
      const daysNum = Number(ttlDays);
      const body: Partial<ApiKey> = {
        name: name.trim(),
        realm: keyRealm,
        upstream_id: upstreamId,
        quota: quotaTokens.trim() ? Number(quotaTokens) : null,
        daily_quota: dailyQuota.trim() ? Number(dailyQuota) : 0,
        quota_credit: quotaCredit.trim() ? Number(quotaCredit) : 0,
        max_ips: Number(maxIps) || 0,
        ip_allowlist: splitList(ipAllowlist),
        models: finalModels,
      };
      if (Number.isFinite(daysNum) && daysNum > 0) {
        body.expires_at = Math.floor(Date.now() / 1000) + Math.round(daysNum * 86400);
      }

      if (editing) {
        await keyApi.update(editing.id, body);
        showToast('密钥已更新', 'success');
      } else {
        const created = await keyApi.create(body);
        showToast('密钥创建成功', 'success');
        if (created.key) {
          setRevealed({ title: `新密钥：${created.name}`, key: created.key });
        }
      }
      setModalVisible(false);
      await load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存密钥失败', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (k: ApiKey, enabled: boolean) => {
    try {
      await keyApi.update(k.id, { enabled });
      setKeys((prev) => prev.map((x) => (x.id === k.id ? { ...x, enabled } : x)));
      showToast(enabled ? '已启用密钥' : '已停用密钥', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '操作失败', 'danger');
    }
  };

  const handleReveal = async (k: ApiKey) => {
    try {
      const res = await keyApi.reveal(k.id);
      setRevealed({ title: res.name || k.name, key: res.key });
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '获取明文失败（需要会话管理员权限）', 'danger');
    }
  };

  const handleResetUsage = (k: ApiKey) => {
    Alert.alert('重置用量', `确定清零「${k.name}」的已用 Token 与积分计数吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认清零',
        onPress: async () => {
          try {
            await keyApi.resetUsage(k.id);
            showToast('用量已清零', 'success');
            load();
          } catch (e: unknown) {
            showToast(e instanceof Error ? e.message : '清零失败', 'danger');
          }
        },
      },
    ]);
  };

  const handleDelete = (k: ApiKey) => {
    Alert.alert('删除密钥', `确定永久删除密钥「${k.name}」吗？下游将立即失去访问权限。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await keyApi.remove(k.id);
            showToast('密钥已删除', 'success');
            load();
          } catch (e: unknown) {
            showToast(e instanceof Error ? e.message : '删除失败', 'danger');
          }
        },
      },
    ]);
  };

  const upstreamName = (id?: number | null) =>
    upstreams.find((u) => u.id === (id ?? null))?.name || '默认上游';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Local IP & Port Info Banner + Built-in HTTP Gateway Controls */}
        <Card style={styles.netCard}>
          <View style={styles.netTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Ionicons
                name={endpoint.isRemote ? 'cloud-outline' : gateway.running ? 'radio-outline' : 'wifi-outline'}
                size={16}
                color={endpoint.isRemote ? colors.info : gateway.running ? colors.success : colors.textMuted}
              />
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                {endpoint.isRemote ? '当前网关接入信息' : '手机本地 HTTP 网关'}
              </Text>
              {!endpoint.isRemote && (
                <Badge
                  label={
                    !gateway.supported
                      ? '仅 APK 支持'
                      : gateway.running
                        ? `监听中 :${gateway.port}`
                        : gateway.error
                          ? '启动失败'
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
              )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {!endpoint.isRemote && (
                <>
                  <TouchableOpacity onPress={() => setPortModalOpen(true)} style={styles.miniLink}>
                    <Ionicons name="create-outline" size={13} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '600' }}>改端口</Text>
                  </TouchableOpacity>
                  <Switch
                    value={gateway.running}
                    disabled={gatewayBusy || !gateway.supported}
                    onValueChange={handleToggleGateway}
                    trackColor={{ false: colors.border, true: colors.success }}
                    thumbColor="#fff"
                  />
                </>
              )}
              <TouchableOpacity onPress={loadNetwork} hitSlop={8}>
                <Ionicons name="refresh-outline" size={15} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {!endpoint.isRemote && gateway.error && (
            <View style={[styles.gwAlert, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
              <Text style={{ color: colors.danger, fontSize: 11, lineHeight: 16 }}>
                启动异常：{gateway.error}（建议点击右上角「改端口」换一个 1024-65535 端口）
              </Text>
            </View>
          )}

          <View style={styles.netGrid}>
            <View style={[styles.netPill, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>本机局域网 IP</Text>
              <Text selectable style={{ color: colors.info, fontFamily: 'monospace', fontWeight: '700', fontSize: 13, marginTop: 2 }}>
                {endpoint.localIp}
              </Text>
            </View>
            <View style={[styles.netPill, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                {!endpoint.isRemote && gateway.running ? `监听端口 · 已处理 ${gateway.totalRequests} 次` : '使用端口'}
              </Text>
              <Text selectable style={{ color: colors.success, fontFamily: 'monospace', fontWeight: '700', fontSize: 13, marginTop: 2 }}>
                {endpoint.port}
              </Text>
            </View>
          </View>

          {!endpoint.isRemote && (
            <View style={{ marginBottom: 6 }}>
              <Text style={{ color: colors.textMuted, fontSize: 10, marginBottom: 4 }}>
                同手机客户端地址（推荐 ChatBox / Cherry Studio 等填此地址，切网不失效）
              </Text>
              <View style={[styles.urlRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                <Text selectable numberOfLines={1} style={{ color: colors.text, fontFamily: 'monospace', fontSize: 11, flex: 1 }}>
                  {endpoint.loopbackUrlV1}
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await Clipboard.setStringAsync(endpoint.loopbackUrlV1);
                    showToast(`已复制本机地址：${endpoint.loopbackUrlV1}`, 'success');
                  }}
                  style={[styles.copyChip, { backgroundColor: colors.primarySoft }]}
                >
                  <Ionicons name="copy-outline" size={12} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>复制</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View>
            {!endpoint.isRemote && (
              <Text style={{ color: colors.textMuted, fontSize: 10, marginBottom: 4 }}>
                局域网共享地址（同 Wi-Fi 其他手机/电脑访问）
              </Text>
            )}
            <View style={[styles.urlRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
              <Text selectable numberOfLines={1} style={{ color: colors.textSecondary, fontFamily: 'monospace', fontSize: 11, flex: 1 }}>
                {endpoint.baseUrlV1}
              </Text>
              <TouchableOpacity
                onPress={async () => {
                  await Clipboard.setStringAsync(endpoint.baseUrlV1);
                  showToast(`已复制接口地址：${endpoint.baseUrlV1}`, 'success');
                }}
                style={[styles.copyChip, { backgroundColor: colors.primarySoft }]}
              >
                <Ionicons name="copy-outline" size={12} color={colors.primary} />
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>复制</Text>
              </TouchableOpacity>
            </View>
          </View>

          {!endpoint.isRemote && (
            <View style={styles.gwFooterRow}>
              <TouchableOpacity
                disabled={probing}
                onPress={handleProbeGateway}
                style={[styles.probeBtn, { backgroundColor: colors.infoSoft, borderColor: colors.border }]}
              >
                {probing ? (
                  <ActivityIndicator size="small" color={colors.info} />
                ) : (
                  <Ionicons name="pulse-outline" size={13} color={colors.info} />
                )}
                <Text style={{ color: colors.info, fontSize: 11, fontWeight: '700' }}>
                  {probing ? '检测中...' : '一键自测连通'}
                </Text>
              </TouchableOpacity>
              <Text style={{ color: colors.textMuted, fontSize: 10, flex: 1 }} numberOfLines={2}>
                {probeMsg || '已支持 OpenAI (/v1/chat/completions)、Anthropic (/v1/messages) 与工具调用 (MCP / Function Calling)'}
              </Text>
            </View>
          )}
        </Card>

        <View style={styles.topRow}>
          <SegmentedControl
            value={tab}
            onChange={setTab}
            options={[
              { value: 'manual', label: `手工密钥 (${keys.filter((k) => k.packet_id == null).length})` },
              { value: 'packet', label: `红包密钥 (${keys.filter((k) => k.packet_id != null).length})` },
            ]}
            style={{ flex: 1 }}
          />
          <Button title="新建" size="sm" icon="add" onPress={openCreate} />
        </View>

        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="搜索密钥名、前缀或模型..."
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, color: colors.text, fontSize: 13 }}
          />
        </View>

        {filtered.length === 0 ? (
          <EmptyBox
            icon="key-outline"
            title="暂无 API 密钥"
            subtitle="点击下方创建密钥，可自动获取可用模型并点击勾选"
            action={<Button title="创建第一把密钥" icon="add" onPress={openCreate} />}
          />
        ) : (
          filtered.map((k) => {
            const creditRatio = k.quota_credit > 0 ? k.used_credit / k.quota_credit : 0;
            const tokenRatio = k.quota && k.quota > 0 ? k.used_tokens / k.quota : 0;
            const expired = k.expires_at != null && k.expires_at < Date.now() / 1000;

            return (
              <Card key={k.id} style={styles.keyCard}>
                <View style={styles.keyHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={[styles.keyName, { color: colors.text }]} numberOfLines={1}>
                        {k.name}
                      </Text>
                      <Badge
                        small
                        label={k.realm === 'global' ? '国际' : k.realm === 'cn' ? '国内' : '不限域'}
                        tone={k.realm === 'global' ? 'purple' : k.realm === 'cn' ? 'info' : 'muted'}
                      />
                      {expired && <Badge small label="已过期" tone="danger" />}
                    </View>
                    <Text style={[styles.keyPrefix, { color: colors.textMuted }]}>
                      {k.prefix}*** · {upstreamName(k.upstream_id)} · 最近使用 {formatRelativeTime(k.last_used_at)}
                    </Text>
                  </View>
                  <Switch
                    value={k.enabled}
                    onValueChange={(v) => handleToggle(k, v)}
                    trackColor={{ false: colors.borderStrong, true: colors.success }}
                  />
                </View>

                <View style={{ gap: 8, marginTop: 10 }}>
                  <View>
                    <View style={styles.quotaRow}>
                      <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                        积分：{formatCredits(k.used_credit)} / {k.quota_credit > 0 ? formatCredits(k.quota_credit) : '不限'}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>
                        Token：{formatTokens(k.used_tokens)} / {k.quota ? formatTokens(k.quota) : '不限'}
                      </Text>
                    </View>
                    {(k.quota_credit > 0 || (k.quota && k.quota > 0)) && (
                      <ProgressBar
                        ratio={Math.max(creditRatio, tokenRatio)}
                        tone={Math.max(creditRatio, tokenRatio) > 0.9 ? 'danger' : 'primary'}
                        height={5}
                      />
                    )}
                  </View>
                </View>

                <View style={styles.tagRow}>
                  {k.daily_quota > 0 && (
                    <Badge small label={`日限 ${formatTokens(k.daily_used_tokens)}/${formatTokens(k.daily_quota)}`} tone="info" />
                  )}
                  {k.max_ips > 0 && <Badge small label={`最多 ${k.max_ips} IP`} tone="warning" />}
                  {k.ip_allowlist.length > 0 && <Badge small label={`IP白名单 ${k.ip_allowlist.length}`} tone="muted" />}
                  {k.models.length > 0 ? (
                    k.models.slice(0, 3).map((m) => <Badge key={m} small label={m} tone="purple" />)
                  ) : (
                    <Badge small label="全部模型" tone="muted" />
                  )}
                  {k.models.length > 3 && <Badge small label={`+${k.models.length - 3}`} tone="purple" />}
                  {k.expires_at && <Badge small label={`到期 ${formatDateTime(k.expires_at).slice(0, 10)}`} tone="muted" />}
                </View>

                <View style={[styles.keyActions, { borderTopColor: colors.border }]}>
                  <TouchableOpacity style={styles.keyActionBtn} onPress={() => handleReveal(k)}>
                    <Ionicons name="eye-outline" size={15} color={colors.primary} />
                    <Text style={[styles.keyActionText, { color: colors.primary }]}>明文/复制</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.keyActionBtn} onPress={() => openEdit(k)}>
                    <Ionicons name="create-outline" size={15} color={colors.textSecondary} />
                    <Text style={[styles.keyActionText, { color: colors.textSecondary }]}>编辑</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.keyActionBtn} onPress={() => handleResetUsage(k)}>
                    <Ionicons name="refresh-outline" size={15} color={colors.warning} />
                    <Text style={[styles.keyActionText, { color: colors.warning }]}>清零</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.keyActionBtn} onPress={() => handleDelete(k)}>
                    <Ionicons name="trash-outline" size={15} color={colors.danger} />
                    <Text style={[styles.keyActionText, { color: colors.danger }]}>删除</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Create / Edit Sheet with Auto-Fetched Clickable Model Picker */}
      <SheetModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={editing ? `编辑密钥：${editing.name}` : '新建网关 API 密钥'}
      >
        <InputField label="密钥名称" value={name} onChangeText={setName} placeholder="例如：Claude Code 个人开发" />

        <Text style={[styles.lbl, { color: colors.textSecondary }]}>版本范围 (Realm)</Text>
        <SegmentedControl
          value={keyRealm}
          onChange={setKeyRealm}
          options={[
            { value: 'cn', label: '国内版' },
            { value: 'global', label: '国际版' },
            { value: '', label: '不限制' },
          ]}
          style={{ marginBottom: 12 }}
        />

        {/* Interactive Auto-Fetched Model Picker */}
        <View style={[styles.modelPickerBox, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
          <View style={styles.modelPickerHeader}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                点击选用可用模型 {selectedModels.length > 0 ? `(已选 ${selectedModels.length})` : '(留空=不限)'}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 2 }} numberOfLines={1}>
                {modelsLoading ? '正在自动获取可用模型目录...' : modelsSourceLabel || '点击模型标签即可勾选/取消'}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity
                onPress={() => fetchAvailableModels(keyRealm, true)}
                style={[styles.tinyBtn, { backgroundColor: colors.infoSoft }]}
              >
                <Ionicons name="refresh" size={12} color={colors.info} />
              </TouchableOpacity>
              {availableModels.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSelectedModels(availableModels.map((m) => m.id))}
                  style={[styles.tinyBtn, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '700' }}>全选</Text>
                </TouchableOpacity>
              )}
              {selectedModels.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSelectedModels([])}
                  style={[styles.tinyBtn, { backgroundColor: colors.dangerSoft }]}
                >
                  <Text style={{ color: colors.danger, fontSize: 10, fontWeight: '700' }}>清空</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {availableModels.length > 6 && (
            <View style={[styles.miniSearch, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
              <Ionicons name="search" size={13} color={colors.textMuted} />
              <TextInput
                value={modelFilter}
                onChangeText={setModelFilter}
                placeholder="筛选模型..."
                placeholderTextColor={colors.textMuted}
                style={{ flex: 1, color: colors.text, fontSize: 12, paddingVertical: 4 }}
              />
            </View>
          )}

          {modelsLoading ? (
            <View style={{ paddingVertical: 18, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : filteredAvailableModels.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12, paddingVertical: 10, textAlign: 'center' }}>
              暂无可选模型，请先在账号池添加账号或下方手动输入
            </Text>
          ) : (
            <View style={styles.modelChipsWrap}>
              {filteredAvailableModels.map((m) => {
                const picked = selectedModels.includes(m.id);
                return (
                  <TouchableOpacity
                    key={m.id}
                    activeOpacity={0.75}
                    onPress={() => toggleModel(m.id)}
                    style={[
                      styles.modelChip,
                      {
                        backgroundColor: picked ? colors.primary : colors.card,
                        borderColor: picked ? colors.primary : colors.borderStrong,
                      },
                    ]}
                  >
                    <Ionicons
                      name={picked ? 'checkmark-circle' : 'ellipse-outline'}
                      size={14}
                      color={picked ? '#FFFFFF' : colors.textMuted}
                    />
                    <Text
                      style={{
                        color: picked ? '#FFFFFF' : colors.text,
                        fontSize: 12,
                        fontWeight: picked ? '700' : '500',
                      }}
                    >
                      {m.id}
                    </Text>
                    {!!m.credits && (
                      <Text style={{ color: picked ? 'rgba(255,255,255,0.8)' : colors.warning, fontSize: 10 }}>
                        {m.credits}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Selected custom models not in fetched catalog */}
          {selectedModels.filter((id) => !availableModels.some((m) => m.id === id)).length > 0 && (
            <View style={{ marginTop: 8 }}>
              <Text style={{ color: colors.textMuted, fontSize: 10, marginBottom: 4 }}>已选自定义模型（点击移除）：</Text>
              <View style={styles.modelChipsWrap}>
                {selectedModels
                  .filter((id) => !availableModels.some((m) => m.id === id))
                  .map((id) => (
                    <TouchableOpacity
                      key={id}
                      onPress={() => toggleModel(id)}
                      style={[styles.modelChip, { backgroundColor: colors.purple, borderColor: colors.purple }]}
                    >
                      <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                      <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>{id}</Text>
                    </TouchableOpacity>
                  ))}
              </View>
            </View>
          )}
        </View>

        <InputField
          label="补充自定义/别名模型（可选，逗号分隔）"
          value={customModelsText}
          onChangeText={setCustomModelsText}
          placeholder="例如 gpt-4o, claude-3-5-sonnet"
          autoCapitalize="none"
        />

        {upstreams.length > 1 && (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.lbl, { color: colors.textSecondary }]}>绑定上游分组</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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
                          backgroundColor: active ? colors.primary : colors.cardAlt,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? '#FFF' : colors.textSecondary, fontSize: 12 }}>{u.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <InputField
              label="积分上限 (0=不限)"
              value={quotaCredit}
              onChangeText={setQuotaCredit}
              keyboardType="decimal-pad"
              placeholder="0"
            />
          </View>
          <View style={{ flex: 1 }}>
            <InputField
              label="总 Token 上限"
              value={quotaTokens}
              onChangeText={setQuotaTokens}
              keyboardType="number-pad"
              placeholder="留空不限"
            />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <InputField
              label="每日 Token 上限"
              value={dailyQuota}
              onChangeText={setDailyQuota}
              keyboardType="number-pad"
              placeholder="0=不限"
            />
          </View>
          <View style={{ flex: 1 }}>
            <InputField
              label="最大 IP 数 (0=不限)"
              value={maxIps}
              onChangeText={setMaxIps}
              keyboardType="number-pad"
              placeholder="0"
            />
          </View>
        </View>

        <InputField
          label="有效期（天，留空不修改/永不过期）"
          value={ttlDays}
          onChangeText={setTtlDays}
          keyboardType="number-pad"
          placeholder="例如 30"
        />

        <InputField
          label="IP 白名单（逗号分隔 CIDR）"
          value={ipAllowlist}
          onChangeText={setIpAllowlist}
          placeholder="例如 192.168.1.0/24, 10.0.0.1"
          autoCapitalize="none"
        />

        <Button title={editing ? '保存修改' : '创建密钥'} loading={saving} onPress={handleSave} icon="checkmark" />
      </SheetModal>

      {/* Edit Local Port Modal */}
      <SheetModal visible={portModalOpen} onClose={() => setPortModalOpen(false)} title="修改本机网关使用端口">
        <InputField
          label="端口号 (1024 - 65535)"
          value={portDraft}
          onChangeText={setPortDraft}
          keyboardType="number-pad"
          placeholder="7864"
          hint="Android 非 Root 设备请使用 1024-65535 之间的端口（默认 7864），保存后将自动重启监听"
        />
        <Button
          title="保存并重启监听"
          icon="checkmark"
          loading={gatewayBusy}
          onPress={async () => {
            const p = Number(portDraft);
            if (!Number.isInteger(p) || p < 1024 || p > 65535) {
              showToast('Android 本地监听端口需在 1024-65535 之间', 'warning');
              return;
            }
            const saved = await saveGatewayPort(p);
            setLocalPort(saved);
            setPortModalOpen(false);
            if (gateway.supported) {
              const st = await startGateway(saved);
              if (st.running) {
                showToast(`本地网关已重启并监听 0.0.0.0:${st.port}`, 'success');
              } else {
                showToast(st.error || `端口 ${saved} 启动失败，请更换其他端口`, 'danger');
              }
            } else {
              showToast(`已保存端口 ${saved}`, 'success');
            }
          }}
        />
      </SheetModal>

      {/* Plaintext Reveal Modal with Local IP / Port / Base URL */}
      <SheetModal visible={revealed !== null} onClose={() => setRevealed(null)} title={revealed?.title || '密钥明文与接入信息'}>
        {revealed && (
          <View style={{ gap: 10 }}>
            <Card style={{ backgroundColor: colors.cardAlt }}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>本机 IP / 端口</Text>
              <Text selectable style={{ color: colors.info, fontFamily: 'monospace', fontWeight: '700', fontSize: 13, marginTop: 3 }}>
                IP: {endpoint.localIp} · 端口: {endpoint.port}
              </Text>
              {!endpoint.isRemote && (
                <>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>同手机客户端 Base URL（推荐）</Text>
                  <Text selectable style={{ color: colors.text, fontFamily: 'monospace', fontSize: 12, marginTop: 3 }}>
                    {endpoint.loopbackUrlV1}
                  </Text>
                </>
              )}
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>
                {endpoint.isRemote ? 'OpenAI 兼容接口地址 (Base URL)' : '同 Wi-Fi 局域网 Base URL'}
              </Text>
              <Text selectable style={{ color: colors.textSecondary, fontFamily: 'monospace', fontSize: 12, marginTop: 3 }}>
                {endpoint.baseUrlV1}
              </Text>
            </Card>

            <Card style={{ backgroundColor: colors.inputBg }}>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 4 }}>API Key 明文</Text>
              <Text selectable style={{ color: colors.success, fontFamily: 'monospace', fontSize: 13 }}>
                {revealed.key}
              </Text>
            </Card>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title={endpoint.isRemote ? '复制接口地址' : '复制本机地址'}
                variant="soft"
                tone="info"
                icon="link-outline"
                style={{ flex: 1 }}
                onPress={async () => {
                  const target = endpoint.isRemote ? endpoint.baseUrlV1 : endpoint.loopbackUrlV1;
                  await Clipboard.setStringAsync(target);
                  showToast(`已复制 ${target}`, 'success');
                }}
              />
              <Button
                title="复制明文密钥"
                icon="copy-outline"
                style={{ flex: 1 }}
                onPress={async () => {
                  await Clipboard.setStringAsync(revealed.key);
                  showToast('已复制密钥到剪贴板', 'success');
                }}
              />
            </View>
          </View>
        )}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  netCard: { marginBottom: 12, padding: 12 },
  netTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  miniLink: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  netGrid: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  netPill: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 6,
  },
  copyChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  gwAlert: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 8 },
  gwFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  probeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 12,
    gap: 8,
  },
  keyCard: { marginBottom: 10 },
  keyHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  keyName: { fontSize: 15, fontWeight: '700' },
  keyPrefix: { fontSize: 11, marginTop: 3 },
  quotaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  keyActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  keyActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  keyActionText: { fontSize: 12, fontWeight: '600' },
  lbl: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  modelPickerBox: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 12 },
  modelPickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  tinyBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 9,
    marginBottom: 8,
  },
  modelChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
});
