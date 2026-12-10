import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { proxyApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, EmptyBox, InputField, SectionTitle, SheetModal } from '@/components/ui';
import type { ProxyRouteList, ProxySettings } from '@/types/api';

export default function ProxiesSettingsScreen() {
  const { colors, showToast } = useApp();
  const [routeList, setRouteList] = useState<ProxyRouteList | null>(null);
  const [settings, setSettings] = useState<ProxySettings | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [httpProxy, setHttpProxy] = useState('');
  const [updateProxy, setUpdateProxy] = useState('');
  const [globalEnabled, setGlobalEnabled] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [routeName, setRouteName] = useState('');
  const [routeUrl, setRouteUrl] = useState('');

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([
        proxyApi.routes().catch(() => null),
        proxyApi.settings().catch(() => null),
      ]);
      if (r) setRouteList(r);
      if (s) {
        setSettings(s);
        setHttpProxy(s.http_proxy || '');
        setUpdateProxy(s.update_proxy || '');
        setGlobalEnabled(s.global_proxy_enabled);
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载代理配置失败', 'danger');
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
        <SectionTitle title="全局出口代理" />
        <Card style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>启用全局出口代理</Text>
            <Switch
              value={globalEnabled}
              onValueChange={setGlobalEnabled}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
            />
          </View>
          <InputField label="HTTP/SOCKS 代理地址" value={httpProxy} onChangeText={setHttpProxy} placeholder="http://127.0.0.1:7890" autoCapitalize="none" />
          <InputField label="更新专用代理（可选）" value={updateProxy} onChangeText={setUpdateProxy} placeholder="http://127.0.0.1:7890" autoCapitalize="none" />
          <Button
            title="保存全局代理"
            size="sm"
            onPress={async () => {
              try {
                await proxyApi.saveSettings({ http_proxy: httpProxy.trim(), update_proxy: updateProxy.trim(), global_proxy_enabled: globalEnabled });
                showToast('全局代理已保存', 'success');
                load();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '保存失败', 'danger');
              }
            }}
          />
        </Card>

        <SectionTitle
          title={`命名账号出口线路 (${routeList?.routes.length ?? 0})`}
          right={<Button title="新增线路" size="sm" icon="add" onPress={() => setAddOpen(true)} />}
        />

        {!routeList?.routes.length ? (
          <EmptyBox icon="globe-outline" title="暂无命名出口线路" subtitle="为不同账号绑定独立出口代理 IP" />
        ) : (
          routeList.routes.map((r) => (
            <Card key={r.name} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{r.name}</Text>
                  <Badge small label={r.scheme.toUpperCase()} tone="info" />
                  <Badge small label={`已绑 ${r.bound} 号`} tone="purple" />
                </View>
                {r.probe && (
                  <Badge small label={r.probe.ok ? `${r.probe.ms}ms` : '探测失败'} tone={r.probe.ok ? 'success' : 'danger'} />
                )}
              </View>
              <Text style={{ color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, marginTop: 6 }}>{r.masked}</Text>
              {!!r.probe?.exit_ip && (
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 3 }}>出口 IP: {r.probe.exit_ip}</Text>
              )}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Button
                  title="探测延迟"
                  size="sm"
                  variant="soft"
                  tone="info"
                  style={{ flex: 1 }}
                  onPress={async () => {
                    try {
                      const p = await proxyApi.probe(r.name);
                      showToast(p.ok ? `连通成功 ${p.ms}ms (${p.exit_ip || ''})` : p.error || '探测失败', p.ok ? 'success' : 'danger');
                      load();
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
                  onPress={async () => {
                    await proxyApi.remove(r.name);
                    showToast('已删除线路', 'success');
                    load();
                  }}
                />
              </View>
            </Card>
          ))
        )}
        {!!settings?.probe_url && (
          <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 6 }}>
            探测目标：{settings.probe_url}
          </Text>
        )}
      </ScrollView>

      <SheetModal visible={addOpen} onClose={() => setAddOpen(false)} title="新增命名出口线路">
        <InputField label="线路名称" value={routeName} onChangeText={setRouteName} placeholder="例如 hk-edge-02" autoCapitalize="none" />
        <InputField label="代理 URL" value={routeUrl} onChangeText={setRouteUrl} placeholder="http://user:pass@host:port 或 socks5://..." autoCapitalize="none" />
        <Button
          title="保存线路"
          icon="checkmark"
          onPress={async () => {
            if (!routeName.trim() || !routeUrl.trim()) {
              showToast('请填写线路名称与地址', 'warning');
              return;
            }
            try {
              await proxyApi.create(routeName.trim(), routeUrl.trim());
              setRouteName('');
              setRouteUrl('');
              setAddOpen(false);
              showToast('线路已添加', 'success');
              load();
            } catch (e: unknown) {
              showToast(e instanceof Error ? e.message : '添加失败', 'danger');
            }
          }}
        />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
});
