import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { authApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, InputField, SegmentedControl } from '@/components/ui';
import { formatRelativeTime, normalizeBaseUrl } from '@/utils/format';

export default function LoginScreen() {
  const { colors, profiles, enterLocalMode, loginWithSession, loginWithToken, enterDemoMode, switchProfile, deleteProfile, showToast } =
    useApp();
  const [mode, setMode] = useState<'session' | 'token'>('session');
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('http://192.168.1.100:7864');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [testing, setTesting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pingResult, setPingResult] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTest = async () => {
    const url = normalizeBaseUrl(baseUrl);
    if (!url) {
      showToast('请先填写服务器地址', 'warning');
      return;
    }
    setTesting(true);
    setPingResult(null);
    try {
      const start = Date.now();
      const res = await authApi.healthz(url);
      const ms = Date.now() - start;
      setPingResult({ ok: true, text: `连接成功 (${ms}ms) · ${res.service || 'workbuddy-manager'}` });
    } catch (e: unknown) {
      setPingResult({ ok: false, text: e instanceof Error ? e.message : '无法连接到服务器' });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      if (mode === 'session') {
        await loginWithSession({ name, baseUrl, username, password });
      } else {
        await loginWithToken({ name, baseUrl, token: apiToken });
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '登录失败，请检查凭据', 'danger');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <View style={[styles.logoBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
              <Ionicons name="cube" size={34} color={colors.primary} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>WorkBuddy Manager</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              手机独立运行（脱离电脑）· 也可随时连接远程服务器
            </Text>
          </View>

          <Card style={[styles.formCard, { marginBottom: 14, borderColor: colors.success }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15, marginBottom: 4 }}>
              本机独立模式（推荐 · 脱离电脑）
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 12, lineHeight: 18 }}>
              所有扫码登录、签到、查积分、Token 续期、模型拉取、AI 对话与日志统计均直接运行在手机本地，无需电脑或服务器。
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="进入本机独立版"
                tone="success"
                icon="phone-portrait-outline"
                style={{ flex: 1 }}
                onPress={enterLocalMode}
              />
              <Button
                title="示例数据"
                tone="purple"
                variant="soft"
                icon="sparkles-outline"
                onPress={enterDemoMode}
              />
            </View>
          </Card>

          <Card style={styles.formCard}>
            <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12, marginBottom: 10 }}>
              可选：连接已有远程 WorkBuddy Manager 服务器
            </Text>
            <SegmentedControl
              value={mode}
              onChange={setMode}
              options={[
                { value: 'session', label: '管理员密码登录' },
                { value: 'token', label: 'API Token 登录' },
              ]}
              style={{ marginBottom: 16 }}
            />

            <InputField
              label="服务器地址"
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="https://wb.example.com 或 http://IP:7864"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              hint="支持 HTTPS 域名、局域网 IP 及反代子路径前缀"
            />

            <View style={styles.pingRow}>
              <Button
                title={testing ? '探测中...' : '测试连通性'}
                onPress={handleTest}
                variant="soft"
                tone="info"
                size="sm"
                icon="pulse"
                loading={testing}
              />
              {pingResult && (
                <Text
                  style={[styles.pingText, { color: pingResult.ok ? colors.success : colors.danger }]}
                  numberOfLines={2}
                >
                  {pingResult.text}
                </Text>
              )}
            </View>

            <InputField
              label="节点备注名（可选）"
              value={name}
              onChangeText={setName}
              placeholder="例如：生产主节点"
            />

            {mode === 'session' ? (
              <>
                <InputField
                  label="管理员用户名"
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="admin"
                />
                <InputField
                  label="密码"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="请输入面板登录密码"
                />
              </>
            ) : (
              <InputField
                label="管理面 API Token"
                value={apiToken}
                onChangeText={setApiToken}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="wbt_..."
                hint="可在 Web 端「设置 → 访问令牌」创建只读或管理员令牌"
              />
            )}

            <Button
              title={mode === 'session' ? '连接并登录' : '使用 Token 连接'}
              onPress={handleSubmit}
              loading={submitting}
              icon="log-in-outline"
              style={{ marginTop: 6 }}
            />

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>或免服务器直接体验</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <Button
              title="进入离线演示模式 (Demo Mode)"
              onPress={enterDemoMode}
              tone="purple"
              variant="soft"
              icon="sparkles-outline"
            />
          </Card>

          {profiles.length > 0 && (
            <View style={{ marginTop: 20 }}>
              <Text style={[styles.savedTitle, { color: colors.textSecondary }]}>已保存的服务器</Text>
              {profiles.map((p) => (
                <Card key={p.id} style={styles.profileCard} onPress={() => switchProfile(p)}>
                  <View style={styles.profileRow}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Badge
                          small
                          label={p.authMode === 'demo' ? '演示' : p.authMode === 'token' ? 'Token' : '会话'}
                          tone={p.authMode === 'demo' ? 'purple' : p.authMode === 'token' ? 'info' : 'success'}
                        />
                      </View>
                      <Text style={[styles.profileUrl, { color: colors.textMuted }]} numberOfLines={1}>
                        {p.baseUrl} · {formatRelativeTime(Math.floor(p.lastUsedAt / 1000))}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => deleteProfile(p.id)}
                      hitSlop={10}
                      style={{ padding: 4 }}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40 },
  hero: { alignItems: 'center', marginTop: 12, marginBottom: 22 },
  logoBox: {
    width: 68,
    height: 68,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, marginTop: 6, textAlign: 'center' },
  formCard: { padding: 16 },
  pingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
    marginTop: -4,
  },
  pingText: { fontSize: 12, flex: 1, fontWeight: '500' },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 14,
  },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 11 },
  savedTitle: { fontSize: 12, fontWeight: '700', marginBottom: 8, marginLeft: 4 },
  profileCard: { marginBottom: 8, padding: 12 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  profileName: { fontSize: 14, fontWeight: '700' },
  profileUrl: { fontSize: 12, marginTop: 3 },
});
