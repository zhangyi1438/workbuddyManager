import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { settingsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Button, Card, EmptyBox, InputField, SheetModal } from '@/components/ui';

export default function ModelMapSettingsScreen() {
  const { colors, showToast } = useApp();
  const [map, setMap] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [fromModel, setFromModel] = useState('');
  const [toModel, setToModel] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await settingsApi.modelMap();
      setMap(res || {});
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载模型映射失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveMap = async (next: Record<string, string>) => {
    try {
      const saved = await settingsApi.saveModelMap(next);
      setMap(saved);
      showToast('模型映射已保存', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '保存失败', 'danger');
    }
  };

  const entries = Object.entries(map);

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
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>共 {entries.length} 条别名映射</Text>
          <Button title="新增映射" size="sm" icon="add" onPress={() => setOpen(true)} />
        </View>

        {entries.length === 0 ? (
          <EmptyBox icon="swap-horizontal-outline" title="暂无模型映射" subtitle="可将下游常用模型名（如 gpt-4o）映射到实际可用模型" />
        ) : (
          entries.map(([k, v]) => (
            <Card key={k} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontFamily: 'monospace', fontWeight: '700', fontSize: 13 }}>{k}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <Ionicons name="arrow-forward" size={13} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    const next = { ...map };
                    delete next[k];
                    saveMap(next);
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <SheetModal visible={open} onClose={() => setOpen(false)} title="新增模型别名映射">
        <InputField label="下游请求模型名" value={fromModel} onChangeText={setFromModel} placeholder="例如 gpt-4o" autoCapitalize="none" />
        <InputField label="实际转发目标模型" value={toModel} onChangeText={setToModel} placeholder="例如 claude-4-sonnet" autoCapitalize="none" />
        <Button
          title="保存映射"
          icon="checkmark"
          onPress={async () => {
            if (!fromModel.trim() || !toModel.trim()) {
              showToast('请完整填写源模型和目标模型', 'warning');
              return;
            }
            await saveMap({ ...map, [fromModel.trim()]: toModel.trim() });
            setFromModel('');
            setToModel('');
            setOpen(false);
          }}
        />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
});
