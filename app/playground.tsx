import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { playgroundApi } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { Badge, Button, Card, InputField, SheetModal } from '@/components/ui';
import type { PlaygroundModel } from '@/types/api';
import { formatCredits } from '@/utils/format';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; credit?: number };
}

export default function PlaygroundScreen() {
  const { colors, realm, showToast } = useApp();
  const params = useLocalSearchParams<{ model?: string }>();
  const [models, setModels] = useState<PlaygroundModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(params.model || '');
  const [effort, setEffort] = useState<string>('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    playgroundApi
      .models(realm)
      .then((res) => {
        setModels(res.models || []);
        if (!selectedModel && res.models?.length) {
          setSelectedModel(res.models[0].id);
        }
      })
      .catch(() => {});
  }, [realm, selectedModel]);

  const currentModelObj = models.find((m) => m.id === selectedModel);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    if (!selectedModel) {
      showToast('请先选择一个模型', 'warning');
      return;
    }

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    try {
      const apiMessages = [
        ...(systemPrompt.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
        ...nextHistory.map((m) => ({ role: m.role, content: m.content })),
      ];
      const res = await playgroundApi.chat({
        model: selectedModel,
        messages: apiMessages,
        reasoning_effort: effort || undefined,
        realm,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.content || '(空回复)',
          reasoning: res.reasoning,
          usage: res.usage,
        },
      ]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '对话请求失败', 'danger');
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      {/* Model Selector Header */}
      <View style={[styles.header, { backgroundColor: colors.bgElevated, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }} onPress={() => setConfigOpen(true)}>
          <Badge small label={realm === 'cn' ? 'CN' : 'GL'} tone="info" />
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14, flex: 1 }} numberOfLines={1}>
            {selectedModel || '选择模型'}
          </Text>
          {!!effort && <Badge small label={effort} tone="purple" />}
          <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setMessages([])} style={{ paddingLeft: 12 }}>
          <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Messages */}
      <ScrollView ref={scrollRef} contentContainerStyle={styles.chatArea}>
        {messages.length === 0 ? (
          <View style={styles.welcome}>
            <View style={[styles.welcomeIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="sparkles" size={28} color={colors.primary} />
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>WorkBuddy 对话演练场</Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>
              使用管理员会话直连上游账号池试调模型，实时展示推理链与积分扣费。
            </Text>
          </View>
        ) : (
          messages.map((m) => {
            const isUser = m.role === 'user';
            return (
              <View key={m.id} style={[styles.msgRow, isUser ? styles.msgRight : styles.msgLeft]}>
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: colors.primary }
                      : { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                  ]}
                >
                  {!!m.reasoning && (
                    <View style={[styles.reasoningBox, { backgroundColor: colors.cardAlt, borderLeftColor: colors.purple }]}>
                      <Text style={{ color: colors.purple, fontSize: 10, fontWeight: '700', marginBottom: 3 }}>思考过程</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11, lineHeight: 16 }} selectable>
                        {m.reasoning}
                      </Text>
                    </View>
                  )}
                  <Text style={{ color: isUser ? '#FFFFFF' : colors.text, fontSize: 14, lineHeight: 21 }} selectable>
                    {m.content}
                  </Text>
                  {m.usage && (
                    <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 8 }}>
                      In {m.usage.prompt_tokens ?? 0} · Out {m.usage.completion_tokens ?? 0}
                      {m.usage.credit != null ? ` · 扣费 ${formatCredits(m.usage.credit)} 积分` : ''}
                    </Text>
                  )}
                </View>
              </View>
            );
          })
        )}
        {sending && (
          <View style={[styles.msgRow, styles.msgLeft]}>
            <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>模型思考回复中...</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Input Composer */}
      <View style={[styles.composer, { backgroundColor: colors.bgElevated, borderTopColor: colors.border }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="输入测试消息..."
          placeholderTextColor={colors.textMuted}
          multiline
          style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={!input.trim() || sending}
          onPress={handleSend}
          style={[
            styles.sendBtn,
            { backgroundColor: input.trim() && !sending ? colors.primary : colors.cardAlt },
          ]}
        >
          <Ionicons name="send" size={18} color={input.trim() && !sending ? '#FFF' : colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Model & Parameters Sheet */}
      <SheetModal visible={configOpen} onClose={() => setConfigOpen(false)} title="演练场参数设置">
        <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>选择模型</Text>
        <View style={{ gap: 6, marginBottom: 14 }}>
          {models.map((m) => {
            const active = m.id === selectedModel;
            return (
              <Card
                key={m.id}
                onPress={() => {
                  setSelectedModel(m.id);
                  setEffort('');
                }}
                style={{
                  padding: 11,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.primarySoft : colors.card,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{m.name || m.id}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>{m.id}</Text>
              </Card>
            );
          })}
        </View>

        {!!currentModelObj?.efforts?.length && (
          <View style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
              思考档位 (Reasoning Effort)
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {['', ...currentModelObj.efforts].map((ef) => {
                const active = effort === ef;
                return (
                  <TouchableOpacity
                    key={ef || 'default'}
                    onPress={() => setEffort(ef)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.cardAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textSecondary, fontSize: 12 }}>
                      {ef || '默认'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        <InputField
          label="系统提示词 (System Prompt)"
          value={systemPrompt}
          onChangeText={setSystemPrompt}
          placeholder="可选，留空不传 system 消息"
          multiline
          style={{ minHeight: 72, textAlignVertical: 'top' }}
        />

        <Button title="完成" onPress={() => setConfigOpen(false)} />
      </SheetModal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  chatArea: { padding: 14, paddingBottom: 24, flexGrow: 1 },
  welcome: { alignItems: 'center', justifyContent: 'center', marginTop: 64, paddingHorizontal: 24 },
  welcomeIcon: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  msgRow: { marginBottom: 12, flexDirection: 'row' },
  msgRight: { justifyContent: 'flex-end' },
  msgLeft: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '86%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10 },
  reasoningBox: { padding: 8, borderRadius: 8, borderLeftWidth: 3, marginBottom: 8 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 9,
    fontSize: 14,
    maxHeight: 110,
  },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
});
