import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { redPacketApi } from '@/api/client';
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
import type { CreatedRedPacket, RedPacket, RedPacketDetail, RedPacketKind, RedPacketMode } from '@/types/api';
import { formatCredits, formatDateTime, formatTokens } from '@/utils/format';

export default function RedPacketsScreen() {
  const { colors, activeProfile, showToast } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<RedPacket[]>([]);
  const [detail, setDetail] = useState<RedPacketDetail | null>(null);
  const [created, setCreated] = useState<CreatedRedPacket | null>(null);

  // Create form
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<RedPacketKind>('credit');
  const [mode, setMode] = useState<RedPacketMode>('lucky');
  const [totalAmount, setTotalAmount] = useState('500');
  const [shares, setShares] = useState('5');
  const [ttlDays, setTtlDays] = useState('7');
  const [modelsText, setModelsText] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await redPacketApi.list();
      setItems(list || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载红包列表失败', 'danger');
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

  const shareUrl = (code: string) => {
    const base = (activeProfile?.baseUrl || '').replace(/\/+$/, '');
    return `${base}/claim?code=${encodeURIComponent(code)}`;
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      showToast('请输入红包标题', 'warning');
      return;
    }
    const models =
      kind === 'token'
        ? modelsText
            .split(/[,，\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    if (kind === 'token' && models.length === 0) {
      showToast('Token 红包必须指定至少一个模型', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await redPacketApi.create({
        title: title.trim(),
        quota_kind: kind,
        mode,
        total_amount: Number(totalAmount) || 100,
        shares: Number(shares) || 5,
        ttl_days: Number(ttlDays) || 7,
        models,
      });
      setCreateOpen(false);
      setCreated(res);
      showToast('红包已创建', 'success');
      load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '创建红包失败', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (id: number) => {
    try {
      const d = await redPacketApi.detail(id);
      setDetail(d);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '读取红包详情失败', 'danger');
    }
  };

  const handleRevoke = (p: RedPacket) => {
    Alert.alert('收回整批红包', `确定停用「${p.title}」名下全部密钥吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '收回',
        style: 'destructive',
        onPress: async () => {
          try {
            const r = await redPacketApi.revoke(p.id);
            showToast(`已停用 ${r.revoked} 把密钥`, 'success');
            setDetail(null);
            load();
          } catch (e: unknown) {
            showToast(e instanceof Error ? e.message : '操作失败', 'danger');
          }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>共 {items.length} 个红包批次</Text>
          <Button title="发新红包" size="sm" icon="gift-outline" tone="danger" onPress={() => setCreateOpen(true)} />
        </View>

        {items.length === 0 ? (
          <EmptyBox
            icon="gift-outline"
            title="暂无红包"
            subtitle="批量生成带额度密钥并分享抽奖链接给团队或朋友"
            action={<Button title="创建红包" tone="danger" icon="add" onPress={() => setCreateOpen(true)} />}
          />
        ) : (
          items.map((p) => {
            const ratio = p.shares > 0 ? p.claimed / p.shares : 0;
            return (
              <Card key={p.id} style={styles.card} onPress={() => openDetail(p.id)}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, flex: 1 }} numberOfLines={1}>
                    {p.title}
                  </Text>
                  <Badge
                    small
                    label={p.revoked ? '已收回' : p.claimed >= p.shares ? '已领完' : '领取中'}
                    tone={p.revoked ? 'muted' : p.claimed >= p.shares ? 'info' : 'danger'}
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <Badge
                    small
                    label={
                      p.quota_kind === 'credit'
                        ? `总计 ${formatCredits(p.total_amount)} 积分`
                        : `总计 ${formatTokens(p.total_amount)} Token`
                    }
                    tone="warning"
                  />
                  <Badge small label={p.mode === 'lucky' ? '拼手气' : '均分'} tone="purple" />
                  <Badge small label={`到期 ${formatDateTime(p.expires_at).slice(0, 10)}`} tone="muted" />
                </View>

                <View style={{ marginTop: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 11 }}>领取进度</Text>
                    <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
                      {p.claimed} / {p.shares} 份
                    </Text>
                  </View>
                  <ProgressBar ratio={ratio} tone={p.revoked ? 'muted' : 'danger'} height={5} />
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Button
                    title="复制抽奖链接"
                    size="sm"
                    variant="soft"
                    tone="primary"
                    icon="link-outline"
                    style={{ flex: 1 }}
                    onPress={async () => {
                      await Clipboard.setStringAsync(shareUrl(p.code));
                      showToast('已复制红包抽奖链接', 'success');
                    }}
                  />
                  {!p.revoked && (
                    <Button
                      title="收回"
                      size="sm"
                      variant="soft"
                      tone="danger"
                      onPress={() => handleRevoke(p)}
                    />
                  )}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Create Sheet */}
      <SheetModal visible={createOpen} onClose={() => setCreateOpen(false)} title="创建红包">
        <InputField label="红包标题" value={title} onChangeText={setTitle} placeholder="例如：团队周末福利" />
        <Text style={[styles.lbl, { color: colors.textSecondary }]}>额度类型</Text>
        <SegmentedControl
          value={kind}
          onChange={setKind}
          options={[
            { value: 'credit', label: '积分红包 (通用)' },
            { value: 'token', label: 'Token 红包 (限模型)' },
          ]}
          style={{ marginBottom: 12 }}
        />
        <Text style={[styles.lbl, { color: colors.textSecondary }]}>分配模式</Text>
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'lucky', label: '拼手气随机' },
            { value: 'even', label: '每份均分' },
          ]}
          style={{ marginBottom: 12 }}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <InputField
              label={kind === 'credit' ? '总积分' : '总 Token 数'}
              value={totalAmount}
              onChangeText={setTotalAmount}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1 }}>
            <InputField label="份数" value={shares} onChangeText={setShares} keyboardType="number-pad" />
          </View>
        </View>
        <InputField label="有效期（天）" value={ttlDays} onChangeText={setTtlDays} keyboardType="number-pad" />
        {kind === 'token' && (
          <InputField
            label="限定模型（必填，逗号分隔）"
            value={modelsText}
            onChangeText={setModelsText}
            placeholder="deepseek-v3.2, glm-4.7"
            autoCapitalize="none"
          />
        )}
        <Button title="立即生成红包" tone="danger" loading={saving} onPress={handleCreate} icon="gift-outline" />
      </SheetModal>

      {/* Detail Sheet */}
      <SheetModal visible={detail !== null} onClose={() => setDetail(null)} title={detail?.title || '红包明细'}>
        {detail && (
          <View style={{ gap: 8 }}>
            <Button
              title="复制分享抽奖链接"
              variant="soft"
              icon="copy-outline"
              onPress={async () => {
                await Clipboard.setStringAsync(shareUrl(detail.code));
                showToast('已复制分享链接', 'success');
              }}
            />
            {detail.items.map((it, idx) => (
              <Card key={it.key_id} style={{ padding: 11 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                    #{idx + 1} · {it.prefix}***
                  </Text>
                  <Badge small label={it.enabled ? '有效' : '已停用'} tone={it.enabled ? 'success' : 'muted'} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                  额度 {detail.quota_kind === 'credit' ? `${formatCredits(it.amount)} 积分` : `${formatTokens(it.amount)} tok`} ·
                  已用 {detail.quota_kind === 'credit' ? formatCredits(it.used_credit) : formatTokens(it.used_tokens)}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </SheetModal>

      {/* One-time Created Keys Sheet */}
      <SheetModal visible={created !== null} onClose={() => setCreated(null)} title="红包创建成功（明文仅展示一次）">
        {created && (
          <View style={{ gap: 10 }}>
            <Button
              title="复制抽奖分享链接"
              icon="link-outline"
              onPress={async () => {
                await Clipboard.setStringAsync(shareUrl(created.code));
                showToast('已复制抽奖链接', 'success');
              }}
            />
            <Button
              title="复制全部明文密钥"
              variant="soft"
              tone="warning"
              icon="copy-outline"
              onPress={async () => {
                const txt = created.keys.map((k) => k.key).filter(Boolean).join('\n');
                await Clipboard.setStringAsync(txt);
                showToast(`已复制 ${created.keys.length} 把明文密钥`, 'success');
              }}
            />
            {created.keys.map((k, idx) => (
              <Card key={k.id} style={{ padding: 10, backgroundColor: colors.inputBg }}>
                <Text selectable style={{ color: colors.success, fontFamily: 'monospace', fontSize: 11 }}>
                  #{idx + 1} {k.key}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  card: { marginBottom: 10 },
  lbl: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
});
