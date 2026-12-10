import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { upstreamsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, InputField, SheetModal } from '@/components/ui';
import type { UpstreamEndpoint } from '@/types/api';

export default function UpstreamsSettingsScreen() {
  const { colors, showToast } = useApp();
  const [items, setItems] = useState<UpstreamEndpoint[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [authDir, setAuthDir] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await upstreamsApi.list();
      setItems(res.items || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载上游列表失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    if (!name.trim() || !baseUrl.trim()) {
      showToast('请填写名称和上游地址', 'warning');
      return;
    }
    setSaving(true);
    try {
      await upstreamsApi.create({
        name: name.trim(),
        base_url: baseUrl.trim(),
        api_key: apiKey.trim() || undefined,
        auth_dir: authDir.trim() || undefined,
        note: note.trim() || undefined,
        enabled: true,
      });
      setModalOpen(false);
      setName('');
      setBaseUrl('');
      setApiKey('');
      setAuthDir('');
      setNote('');
      showToast('已新增上游分组', 'success');
      load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '新增失败', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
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
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>共 {items.length} 个上游实例</Text>
          <Button title="新增上游" size="sm" icon="add" onPress={() => setModalOpen(true)} />
        </View>

        {items.length === 0 ? (
          <EmptyBox title="暂无上游接入点" />
        ) : (
          items.map((u) => (
            <Card key={String(u.id)} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{u.name}</Text>
                  {u.is_default && <Badge small label="默认" tone="primary" />}
                  <Badge small label={u.enabled ? '启用' : '停用'} tone={u.enabled ? 'success' : 'muted'} />
                </View>
                <Badge small label={`绑定 ${u.bound_keys} 密钥`} tone="info" />
              </View>
              <Text style={{ color: colors.textSecondary, fontFamily: 'monospace', fontSize: 12, marginTop: 6 }}>
                {u.base_url}
              </Text>
              {!!u.auth_dir && (
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>账号目录：{u.auth_dir}</Text>
              )}
              {!!u.note && <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>{u.note}</Text>}

              {!u.is_default && u.id != null && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Button
                    title="探测连通性"
                    size="sm"
                    variant="soft"
                    tone="info"
                    style={{ flex: 1 }}
                    onPress={async () => {
                      try {
                        const r = await upstreamsApi.probe(u.id!);
                        showToast(r.message || (r.ok ? '连通正常' : '不可达'), r.ok ? 'success' : 'danger');
                      } catch (e: unknown) {
                        showToast(e instanceof Error ? e.message : '探测失败', 'danger');
                      }
                    }}
                  />
                  <Button
                    title="删除"
                    size="sm"
                    variant="soft"
                    tone="danger"
                    onPress={() =>
                      Alert.alert('删除上游', `确定删除上游「${u.name}」吗？`, [
                        { text: '取消', style: 'cancel' },
                        {
                          text: '删除',
                          style: 'destructive',
                          onPress: async () => {
                            await upstreamsApi.remove(u.id!);
                            showToast('已删除', 'success');
                            load();
                          },
                        },
                      ])
                    }
                  />
                </View>
              )}
            </Card>
          ))
        )}
      </ScrollView>

      <SheetModal visible={modalOpen} onClose={() => setModalOpen(false)} title="新增上游接入点">
        <InputField label="分组名称" value={name} onChangeText={setName} placeholder="例如：VIP 账号池" />
        <InputField label="上游地址 (Base URL)" value={baseUrl} onChangeText={setBaseUrl} placeholder="http://127.0.0.1:7865" autoCapitalize="none" />
        <InputField label="上游 API Key" value={apiKey} onChangeText={setApiKey} placeholder="可选" autoCapitalize="none" />
        <InputField label="本地账号目录（可选）" value={authDir} onChangeText={setAuthDir} placeholder="/app/data/auths-vip" autoCapitalize="none" />
        <InputField label="备注" value={note} onChangeText={setNote} placeholder="可选说明" />
        <Button title="保存上游" loading={saving} onPress={handleCreate} icon="checkmark" />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
});
