import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authApi, settingsApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, InputField, SectionTitle, SegmentedControl, SheetModal } from '@/components/ui';
import type { UserItem } from '@/types/api';

export default function UsersSettingsScreen() {
  const { colors, me, logout, showToast } = useApp();
  const [users, setUsers] = useState<UserItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'viewer'>('viewer');

  const load = useCallback(async () => {
    try {
      const list = await settingsApi.users();
      setUsers(list || []);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '加载用户列表失败', 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRevokeSessions = () => {
    Alert.alert('吊销全部会话', '将立即使当前账号在所有设备上的登录态失效（包括本机），确定继续吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确认吊销',
        style: 'destructive',
        onPress: async () => {
          try {
            await authApi.revokeSessions();
            showToast('已吊销所有会话，请重新登录', 'warning');
            await logout();
          } catch (e: unknown) {
            showToast(e instanceof Error ? e.message : '吊销失败', 'danger');
          }
        },
      },
    ]);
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
        <SectionTitle
          title={`管理面板用户 (${users.length})`}
          right={<Button title="新增用户" size="sm" icon="person-add-outline" onPress={() => setAddOpen(true)} />}
        />

        {users.map((u) => (
          <Card key={u.username} style={{ marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{u.username}</Text>
                <Badge small label={u.role === 'admin' ? '管理员' : '只读观察者'} tone={u.role === 'admin' ? 'primary' : 'info'} />
                {u.username === me?.username && <Badge small label="当前" tone="success" />}
              </View>
              {u.username !== me?.username && (
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert('删除用户', `确定删除用户「${u.username}」吗？`, [
                      { text: '取消', style: 'cancel' },
                      {
                        text: '删除',
                        style: 'destructive',
                        onPress: async () => {
                          await settingsApi.removeUser(u.username);
                          showToast('用户已删除', 'success');
                          load();
                        },
                      },
                    ])
                  }
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>
          </Card>
        ))}

        <SectionTitle title="会话安全" />
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>一键踢出其他设备</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
            怀疑会话泄露或在公用设备上登录过时，可立即递增会话版本号，让全部历史 Cookie 失效。
          </Text>
          <Button title="吊销当前账号的全部会话" tone="danger" variant="soft" icon="shield-outline" onPress={handleRevokeSessions} />
        </Card>
      </ScrollView>

      <SheetModal visible={addOpen} onClose={() => setAddOpen(false)} title="新增管理端用户">
        <InputField label="用户名" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="例如 ops_user" />
        <InputField label="初始密码" value={password} onChangeText={setPassword} secureTextEntry placeholder="建议至少 10 位强密码" />
        <SegmentedControl
          value={role}
          onChange={setRole}
          options={[
            { value: 'viewer', label: '只读观察者 (viewer)' },
            { value: 'admin', label: '管理员 (admin)' },
          ]}
          style={{ marginBottom: 14 }}
        />
        <Button
          title="创建用户"
          icon="checkmark"
          onPress={async () => {
            if (!username.trim() || !password) {
              showToast('请填写用户名和密码', 'warning');
              return;
            }
            try {
              await settingsApi.addUser({ username: username.trim(), password, role });
              setUsername('');
              setPassword('');
              setAddOpen(false);
              showToast('用户已创建', 'success');
              load();
            } catch (e: unknown) {
              showToast(e instanceof Error ? e.message : '创建失败', 'danger');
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
