import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { tokenApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, InputField, SegmentedControl, SheetModal } from '@/components/ui';
import type { ApiToken, CreatedApiToken } from '@/types/api';
import { formatRelativeTime } from '@/utils/format';

export default function TokensSettingsScreen() {
  const { colors, showToast } = useApp();
  const [items, setItems] = useState<ApiToken[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'readonly' | 'admin'>('readonly');
  const [created, setCreated] = useState<CreatedApiToken | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await tokenApi.list();
      setItems(list || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载令牌失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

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
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>管理面令牌 ({items.length})</Text>
          <Button title="新建令牌" size="sm" icon="add" onPress={() => setCreateOpen(true)} />
        </View>

        {items.length === 0 ? (
          <EmptyBox icon="code-working-outline" title="暂无管理面 API 令牌" subtitle="可用于手机 App 免密码登录、监控看板或自动化脚本" />
        ) : (
          items.map((t) => (
            <Card key={t.id} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{t.name}</Text>
                    <Badge small label={t.scope === 'admin' ? '管理员' : '只读'} tone={t.scope === 'admin' ? 'warning' : 'info'} />
                  </View>
                  <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, marginTop: 4 }}>
                    {t.prefix}*** · 最近使用 {formatRelativeTime(t.last_used_at)} {t.last_used_ip ? `(${t.last_used_ip})` : ''}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Switch
                    value={t.enabled}
                    onValueChange={async (enabled) => {
                      await tokenApi.update(t.id, { enabled });
                      load();
                    }}
                    trackColor={{ false: colors.borderStrong, true: colors.success }}
                  />
                  <TouchableOpacity
                    onPress={async () => {
                      await tokenApi.remove(t.id);
                      showToast('令牌已删除', 'success');
                      load();
                    }}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <SheetModal visible={createOpen} onClose={() => setCreateOpen(false)} title="新建管理面 API 令牌">
        <InputField label="令牌名称" value={name} onChangeText={setName} placeholder="例如：手机只读监控" />
        <SegmentedControl
          value={scope}
          onChange={setScope}
          options={[
            { value: 'readonly', label: '只读 (readonly)' },
            { value: 'admin', label: '管理员 (admin)' },
          ]}
          style={{ marginBottom: 14 }}
        />
        <Button
          title="生成令牌"
          icon="key-outline"
          onPress={async () => {
            if (!name.trim()) {
              showToast('请输入令牌名称', 'warning');
              return;
            }
            const res = await tokenApi.create({ name: name.trim(), scope, expires_at: null });
            setName('');
            setCreateOpen(false);
            setCreated(res);
            load();
          }}
        />
      </SheetModal>

      <SheetModal visible={created !== null} onClose={() => setCreated(null)} title="令牌已创建（仅展示一次）">
        {created && (
          <View>
            <Card style={{ backgroundColor: colors.inputBg, marginBottom: 12 }}>
              <Text selectable style={{ color: colors.success, fontFamily: 'monospace', fontSize: 13 }}>
                {created.token}
              </Text>
            </Card>
            <Button
              title="复制令牌"
              icon="copy-outline"
              onPress={async () => {
                await Clipboard.setStringAsync(created.token);
                showToast('已复制管理面令牌', 'success');
              }}
            />
          </View>
        )}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
});
