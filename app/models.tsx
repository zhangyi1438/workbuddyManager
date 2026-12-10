import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { modelApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, RealmPill } from '@/components/ui';
import type { ModelCatalog } from '@/types/api';
import { formatContext } from '@/utils/format';

export default function ModelsScreen() {
  const { colors, realm, showToast } = useApp();
  const router = useRouter();
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [series, setSeries] = useState('ALL');

  const load = useCallback(
    async (force = false) => {
      try {
        const res = await modelApi.catalog(realm, force);
        setCatalog(res);
      } catch (e: unknown) {
        showToast(e instanceof Error ? e.message : '加载模型目录失败', 'danger');
      }
    },
    [realm, showToast],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const models = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalog?.models || []).filter((m) => {
      if (series !== 'ALL' && m.series !== series) return false;
      if (q) {
        return (
          m.id.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          (m.description ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [catalog, search, series]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      <Card style={{ marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              可用模型 {catalog?.summary.total ?? 0} 个
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>
              {catalog?.source_label || '加载中...'} · 推理模型 {catalog?.summary.reasoning ?? 0}
            </Text>
          </View>
          <RealmPill />
        </View>
      </Card>

      <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="搜索模型 ID / 名称..."
          placeholderTextColor={colors.textMuted}
          style={{ flex: 1, color: colors.text, fontSize: 13 }}
        />
      </View>

      {!!catalog?.summary.series?.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['ALL', ...catalog.summary.series].map((s) => {
              const active = series === s;
              return (
                <TouchableOpacity
                  key={s}
                  onPress={() => setSeries(s)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    {s === 'ALL' ? '全部系列' : s}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {models.length === 0 ? (
        <EmptyBox icon="hardware-chip-outline" title="没有匹配的模型" />
      ) : (
        models.map((m) => (
          <Card key={m.id} style={styles.modelCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{m.name || m.id}</Text>
                  {m.is_default && <Badge small label="默认" tone="primary" />}
                  {!!m.credits && <Badge small label={`倍率 ${m.credits}`} tone="warning" />}
                </View>
                <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, marginTop: 2 }}>
                  {m.id}
                </Text>
              </View>
              <Button
                title="试调"
                size="sm"
                variant="soft"
                tone="primary"
                onPress={() => router.push({ pathname: '/playground', params: { model: m.id } } as never)}
              />
            </View>

            {!!m.description && (
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 8 }}>{m.description}</Text>
            )}

            <View style={styles.tagRow}>
              <Badge small label={`上下文 ${formatContext(m.context_length)}`} tone="info" />
              <Badge small label={`最大输出 ${formatContext(m.max_output_tokens)}`} tone="muted" />
              {m.supports_reasoning && <Badge small label="深度推理" tone="purple" />}
              {m.supports_images && <Badge small label="看图" tone="success" />}
              {m.supports_tool_call && <Badge small label="工具调用" tone="muted" />}
              {m.efforts.length > 0 && <Badge small label={`档位: ${m.efforts.join('/')}`} tone="muted" />}
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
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
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  modelCard: { marginBottom: 10 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
});
