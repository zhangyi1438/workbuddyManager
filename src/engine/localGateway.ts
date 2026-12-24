/**
 * Built-in Android local HTTP OpenAI + Anthropic compatible gateway bridge.
 * Connects native Kotlin LocalGatewayModule (0.0.0.0:<port>) to localEngine.
 *
 * Supported endpoints:
 * - GET  / , /api/healthz , /healthz , /v1/healthz
 * - GET  /v1/models , /models
 * - POST /v1/chat/completions , /chat/completions  (OpenAI Chat Completions + Tool Calling + SSE)
 * - POST /v1/messages , /messages                  (Anthropic Messages API + Tool Use + SSE)
 * - POST /v1/messages/count_tokens , /messages/count_tokens
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { localEngine } from './localStore';
import type { ChatStreamDelta, OpenAiMessageInput, OpenAiToolCall } from './tencent';
import { DEFAULT_GATEWAY_PORT, getCachedGatewayPath, getSavedGatewayPath } from '@/utils/network';

interface NativeGatewayModuleSpec {
  startServer(port: number, hostHint: string): Promise<NativeGatewayStatus>;
  stopServer(): Promise<NativeGatewayStatus>;
  getStatus(): Promise<NativeGatewayStatus>;
  getBatteryOptimizationStatus(): Promise<BatteryOptimizationStatus>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  openAppSettings(): Promise<boolean>;
  savePersistentValue(key: string, value: string): Promise<boolean>;
  getPersistentValue(key: string): Promise<string | null>;
  scheduleDailyCheckin(enabled: boolean, hour: number): Promise<boolean>;
  sendResponse(requestId: string, statusCode: number, headersJson: string | null, body: string): void;
  startStream(requestId: string, statusCode: number, headersJson: string | null): void;
  writeStreamChunk(requestId: string, chunk: string): void;
  endStream(requestId: string): void;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

export interface BatteryOptimizationStatus {
  ignoringBatteryOptimizations: boolean;
  manufacturer: string;
  sdkInt: number;
}

interface NativeGatewayStatus {
  running: boolean;
  port: number;
  activeConnections: number;
  totalRequests: number;
  startedAt: number;
}

interface IncomingGatewayRequest {
  requestId: string;
  method: string;
  path: string;
  query: string;
  headers: Record<string, string>;
  body: string;
  remoteIp: string;
}

export interface LocalGatewayState {
  supported: boolean;
  running: boolean;
  port: number;
  activeConnections: number;
  totalRequests: number;
  startedAt: number;
  error: string | null;
}

const nativeMod: NativeGatewayModuleSpec | undefined =
  Platform.OS === 'android' ? (NativeModules.LocalGatewayModule as NativeGatewayModuleSpec | undefined) : undefined;

let listenerBound = false;

function openAiError(message: string, type = 'invalid_request_error', code?: string): string {
  return JSON.stringify({
    error: {
      message,
      type,
      param: null,
      code: code || null,
    },
  });
}

function anthropicError(message: string, type = 'invalid_request_error'): string {
  return JSON.stringify({
    type: 'error',
    error: {
      type,
      message,
    },
  });
}

function extractApiKey(headers: Record<string, string>): string {
  const xApiKey = headers['x-api-key'] || headers['api-key'] || '';
  if (xApiKey.trim()) return xApiKey.trim();
  const auth = headers['authorization'] || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return auth.trim();
}

function sendJson(requestId: string, statusCode: number, payload: unknown) {
  if (!nativeMod) return;
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  nativeMod.sendResponse(
    requestId,
    statusCode,
    JSON.stringify({ 'Content-Type': 'application/json; charset=utf-8' }),
    body,
  );
}

function safeParseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = (raw || '').trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw: trimmed };
  }
}

function flattenAnthropicBlocksText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((blk) => {
        if (typeof blk === 'string') return blk;
        if (blk && typeof blk === 'object') {
          const b = blk as Record<string, unknown>;
          if (typeof b.text === 'string') return b.text;
          if (typeof b.content === 'string') return b.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (content == null) return '';
  return String(content);
}

function convertAnthropicRequestToOpenAi(bodyObj: Record<string, unknown>): {
  model: string;
  messages: OpenAiMessageInput[];
  tools?: unknown[];
  tool_choice?: unknown;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop?: string | string[];
  reasoning_effort?: string;
  stream: boolean;
} {
  const model = typeof bodyObj.model === 'string' && bodyObj.model.trim() ? bodyObj.model.trim() : 'claude-4-sonnet';
  const messages: OpenAiMessageInput[] = [];

  // 1. System prompt
  if (bodyObj.system !== undefined) {
    const sysText = flattenAnthropicBlocksText(bodyObj.system).trim();
    if (sysText) {
      messages.push({ role: 'system', content: sysText });
    }
  }

  // 2. Messages (handling user, assistant, tool_use, tool_result, images)
  const rawMsgs = Array.isArray(bodyObj.messages) ? bodyObj.messages : [];
  for (const rawMsg of rawMsgs) {
    if (!rawMsg || typeof rawMsg !== 'object') continue;
    const m = rawMsg as Record<string, unknown>;
    const role = String(m.role || 'user').toLowerCase();

    if (typeof m.content === 'string') {
      messages.push({ role, content: m.content });
      continue;
    }

    const blocks = Array.isArray(m.content) ? m.content : [];

    if (role === 'user') {
      const toolResults: OpenAiMessageInput[] = [];
      const userParts: Record<string, unknown>[] = [];
      let hasImage = false;

      for (const rawBlk of blocks) {
        if (typeof rawBlk === 'string') {
          userParts.push({ type: 'text', text: rawBlk });
          continue;
        }
        if (!rawBlk || typeof rawBlk !== 'object') continue;
        const b = rawBlk as Record<string, unknown>;
        const bType = String(b.type || '');

        if (bType === 'tool_result') {
          const toolCallId = String(b.tool_use_id || '');
          let resText = flattenAnthropicBlocksText(b.content);
          if (b.is_error && resText && !resText.startsWith('[Error]')) {
            resText = `[Error] ${resText}`;
          }
          toolResults.push({
            role: 'tool',
            tool_call_id: toolCallId,
            content: resText,
          });
        } else if (bType === 'text' && typeof b.text === 'string') {
          userParts.push({ type: 'text', text: b.text });
        } else if (bType === 'image' && b.source && typeof b.source === 'object') {
          const src = b.source as Record<string, unknown>;
          if (src.type === 'base64' && typeof src.data === 'string') {
            const media = String(src.media_type || 'image/png');
            userParts.push({
              type: 'image_url',
              image_url: { url: `data:${media};base64,${src.data}` },
            });
            hasImage = true;
          } else if (src.type === 'url' && typeof src.url === 'string') {
            userParts.push({
              type: 'image_url',
              image_url: { url: src.url },
            });
            hasImage = true;
          }
        }
      }

      // Emit tool results first (must immediately follow assistant tool_calls)
      for (const tr of toolResults) messages.push(tr);

      if (userParts.length > 0) {
        if (hasImage) {
          messages.push({ role: 'user', content: userParts });
        } else {
          const joined = userParts
            .map((p) => (typeof p.text === 'string' ? p.text : ''))
            .filter(Boolean)
            .join('\n');
          if (joined || toolResults.length === 0) {
            messages.push({ role: 'user', content: joined });
          }
        }
      }
      continue;
    }

    if (role === 'assistant') {
      const textParts: string[] = [];
      const toolCalls: Record<string, unknown>[] = [];

      for (const rawBlk of blocks) {
        if (typeof rawBlk === 'string') {
          textParts.push(rawBlk);
          continue;
        }
        if (!rawBlk || typeof rawBlk !== 'object') continue;
        const b = rawBlk as Record<string, unknown>;
        const bType = String(b.type || '');
        if (bType === 'text' && typeof b.text === 'string') {
          textParts.push(b.text);
        } else if (bType === 'tool_use') {
          const inputObj = b.input !== undefined ? b.input : {};
          toolCalls.push({
            id: String(b.id || `toolu_${Date.now().toString(36)}_${toolCalls.length}`),
            type: 'function',
            function: {
              name: String(b.name || ''),
              arguments: typeof inputObj === 'string' ? inputObj : JSON.stringify(inputObj),
            },
          });
        }
      }

      const outMsg: OpenAiMessageInput = {
        role: 'assistant',
        content: textParts.join('\n'),
      };
      if (toolCalls.length > 0) {
        outMsg.tool_calls = toolCalls;
      }
      messages.push(outMsg);
      continue;
    }

    messages.push({ role, content: flattenAnthropicBlocksText(m.content) });
  }

  // 3. Tools & tool_choice
  let tools: unknown[] | undefined;
  if (Array.isArray(bodyObj.tools) && bodyObj.tools.length > 0) {
    tools = bodyObj.tools
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => {
        if (t.type === 'function' && t.function) return t;
        return {
          type: 'function',
          function: {
            name: String(t.name || ''),
            description: typeof t.description === 'string' ? t.description : undefined,
            parameters:
              t.input_schema && typeof t.input_schema === 'object'
                ? t.input_schema
                : { type: 'object', properties: {} },
          },
        };
      })
      .filter((t) => {
        const fn = (t as Record<string, unknown>).function as Record<string, unknown> | undefined;
        return Boolean(fn?.name);
      });
  }

  let toolChoice: unknown;
  if (bodyObj.tool_choice && typeof bodyObj.tool_choice === 'object') {
    const tc = bodyObj.tool_choice as Record<string, unknown>;
    if (tc.type === 'auto') toolChoice = 'auto';
    else if (tc.type === 'any') toolChoice = 'required';
    else if (tc.type === 'none') toolChoice = 'none';
    else if (tc.type === 'tool' && typeof tc.name === 'string') {
      toolChoice = { type: 'function', function: { name: tc.name } };
    }
  } else if (typeof bodyObj.tool_choice === 'string') {
    toolChoice = bodyObj.tool_choice;
  }

  // 4. Thinking / reasoning_effort
  let reasoningEffort = typeof bodyObj.reasoning_effort === 'string' ? bodyObj.reasoning_effort : undefined;
  if (!reasoningEffort && bodyObj.thinking && typeof bodyObj.thinking === 'object') {
    const th = bodyObj.thinking as Record<string, unknown>;
    if (th.type === 'enabled') {
      const budget = typeof th.budget_tokens === 'number' ? th.budget_tokens : 4096;
      reasoningEffort = budget >= 10000 ? 'high' : budget >= 3000 ? 'medium' : 'low';
    }
  }

  return {
    model,
    messages,
    tools,
    tool_choice: toolChoice,
    max_tokens: typeof bodyObj.max_tokens === 'number' ? bodyObj.max_tokens : undefined,
    temperature: typeof bodyObj.temperature === 'number' ? bodyObj.temperature : undefined,
    top_p: typeof bodyObj.top_p === 'number' ? bodyObj.top_p : undefined,
    stop: Array.isArray(bodyObj.stop_sequences) ? (bodyObj.stop_sequences as string[]) : undefined,
    reasoning_effort: reasoningEffort,
    stream: Boolean(bodyObj.stream),
  };
}

function writeAnthropicEvent(requestId: string, eventName: string, data: unknown) {
  if (!nativeMod) return;
  nativeMod.writeStreamChunk(requestId, `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

function mapFinishReasonToAnthropic(finishReason?: string, hasTools = false): string {
  if (hasTools || finishReason === 'tool_calls') return 'tool_use';
  if (finishReason === 'length') return 'max_tokens';
  return 'end_turn';
}

async function handleOpenAiChatCompletions(
  req: IncomingGatewayRequest,
  headers: Record<string, string>,
  markStreamOpened: () => void,
): Promise<void> {
  if (!nativeMod) return;

  let bodyObj: Record<string, unknown>;
  try {
    bodyObj = req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
  } catch {
    sendJson(req.requestId, 400, openAiError('请求体不是有效的 JSON', 'invalid_request_error', 'invalid_json'));
    return;
  }

  const messages = Array.isArray(bodyObj.messages) ? (bodyObj.messages as OpenAiMessageInput[]) : [];
  if (messages.length === 0) {
    sendJson(req.requestId, 400, openAiError('messages 不能为空', 'invalid_request_error', 'missing_messages'));
    return;
  }

  // Convert legacy `functions` / `function_call` if provided
  let tools: unknown[] | undefined = Array.isArray(bodyObj.tools) ? bodyObj.tools : undefined;
  if (!tools && Array.isArray(bodyObj.functions) && bodyObj.functions.length > 0) {
    tools = bodyObj.functions.map((fn) => ({ type: 'function', function: fn }));
  }
  let toolChoice: unknown = bodyObj.tool_choice;
  if (toolChoice === undefined && bodyObj.function_call !== undefined) {
    if (typeof bodyObj.function_call === 'string') {
      toolChoice = bodyObj.function_call;
    } else if (bodyObj.function_call && typeof bodyObj.function_call === 'object') {
      const fc = bodyObj.function_call as Record<string, unknown>;
      if (typeof fc.name === 'string') {
        toolChoice = { type: 'function', function: { name: fc.name } };
      }
    }
  }

  const apiKey = extractApiKey(headers);
  const reqModel = typeof bodyObj.model === 'string' && bodyObj.model.trim() ? bodyObj.model.trim() : 'claude-4-sonnet';
  const wantStream = Boolean(bodyObj.stream);
  const streamOpts = (bodyObj.stream_options && typeof bodyObj.stream_options === 'object'
    ? bodyObj.stream_options
    : null) as { include_usage?: boolean } | null;
  const includeUsage = Boolean(streamOpts?.include_usage);
  const maxTokens =
    typeof bodyObj.max_completion_tokens === 'number'
      ? bodyObj.max_completion_tokens
      : typeof bodyObj.max_tokens === 'number'
        ? bodyObj.max_tokens
        : undefined;
  const reasoningEffort = typeof bodyObj.reasoning_effort === 'string' ? bodyObj.reasoning_effort : undefined;
  const temperature = typeof bodyObj.temperature === 'number' ? bodyObj.temperature : undefined;
  const topP = typeof bodyObj.top_p === 'number' ? bodyObj.top_p : undefined;
  const stop =
    typeof bodyObj.stop === 'string' || Array.isArray(bodyObj.stop)
      ? (bodyObj.stop as string | string[])
      : undefined;
  const parallelToolCalls =
    typeof bodyObj.parallel_tool_calls === 'boolean' ? bodyObj.parallel_tool_calls : undefined;
  const responseFormat = bodyObj.response_format;

  const completionId = `chatcmpl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const created = Math.floor(Date.now() / 1000);
  let nativeStreamOpened = false;
  let sentAnyDelta = false;

  const openNativeStream = () => {
    if (nativeStreamOpened) return;
    nativeStreamOpened = true;
    markStreamOpened();
    nativeMod.startStream(
      req.requestId,
      200,
      JSON.stringify({ 'Content-Type': 'text/event-stream; charset=utf-8' }),
    );
    const roleChunk = {
      id: completionId,
      object: 'chat.completion.chunk',
      created,
      model: reqModel,
      choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
    };
    nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(roleChunk)}\n\n`);
  };

  const writeSseDelta = (delta: ChatStreamDelta) => {
    openNativeStream();
    const deltaObj: Record<string, unknown> = {};
    if (delta.reasoning) deltaObj.reasoning_content = delta.reasoning;
    if (delta.content) deltaObj.content = delta.content;
    if (delta.tool_calls && delta.tool_calls.length > 0) deltaObj.tool_calls = delta.tool_calls;
    if (Object.keys(deltaObj).length === 0) return;
    sentAnyDelta = true;
    const chunk = {
      id: completionId,
      object: 'chat.completion.chunk',
      created,
      model: reqModel,
      choices: [{ index: 0, delta: deltaObj, finish_reason: null }],
    };
    nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(chunk)}\n\n`);
  };

  const res = await localEngine.gatewayChat({
    apiKey,
    model: reqModel,
    messages,
    stream: wantStream,
    reasoning_effort: reasoningEffort,
    max_tokens: maxTokens,
    temperature,
    top_p: topP,
    stop,
    tools,
    tool_choice: toolChoice,
    parallel_tool_calls: parallelToolCalls,
    response_format: responseFormat,
    protocol: 'chat',
    remoteIp: req.remoteIp || '127.0.0.1',
    userAgent: headers['user-agent'] || 'OpenAI-Client',
    onStreamOpen: wantStream ? openNativeStream : undefined,
    onDelta: wantStream ? writeSseDelta : undefined,
  });

  if (!res.ok) {
    if (nativeStreamOpened) {
      const errChunk = {
        error: { message: res.error || 'Upstream error', type: 'server_error', code: res.code || null },
      };
      nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(errChunk)}\n\n`);
      nativeMod.writeStreamChunk(req.requestId, 'data: [DONE]\n\n');
      nativeMod.endStream(req.requestId);
      return;
    }
    const errType =
      res.status === 401
        ? 'authentication_error'
        : res.status === 429
          ? 'rate_limit_error'
          : res.status >= 500
            ? 'server_error'
            : 'invalid_request_error';
    sendJson(req.requestId, res.status || 502, openAiError(res.error || '网关调用失败', errType, res.code));
    return;
  }

  const hasToolCalls = Boolean(res.toolCalls && res.toolCalls.length > 0);
  const finishReason = res.finishReason || (hasToolCalls ? 'tool_calls' : 'stop');

  if (wantStream) {
    openNativeStream();
    if (!sentAnyDelta) {
      if (res.reasoning) writeSseDelta({ reasoning: res.reasoning });
      if (res.content) writeSseDelta({ content: res.content });
      if (res.toolCalls && res.toolCalls.length > 0) {
        writeSseDelta({
          tool_calls: res.toolCalls.map((tc, idx) => ({
            index: idx,
            id: tc.id,
            type: 'function',
            function: { name: tc.function.name, arguments: tc.function.arguments },
          })),
        });
      }
    }
    const stopChunk = {
      id: completionId,
      object: 'chat.completion.chunk',
      created,
      model: reqModel,
      choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
    };
    nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(stopChunk)}\n\n`);
    if (includeUsage && res.usage) {
      const usageChunk = {
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model: reqModel,
        choices: [],
        usage: {
          prompt_tokens: res.usage.prompt_tokens,
          completion_tokens: res.usage.completion_tokens,
          total_tokens: res.usage.total_tokens,
        },
      };
      nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(usageChunk)}\n\n`);
    }
    nativeMod.writeStreamChunk(req.requestId, 'data: [DONE]\n\n');
    nativeMod.endStream(req.requestId);
    return;
  }

  const message: Record<string, unknown> = {
    role: 'assistant',
    content: hasToolCalls && !res.content ? null : (res.content || ''),
  };
  if (res.reasoning) {
    message.reasoning_content = res.reasoning;
  }
  if (hasToolCalls) {
    message.tool_calls = res.toolCalls;
  }
  sendJson(req.requestId, 200, {
    id: completionId,
    object: 'chat.completion',
    created,
    model: reqModel,
    choices: [
      {
        index: 0,
        message,
        finish_reason: finishReason,
      },
    ],
    usage: {
      prompt_tokens: res.usage?.prompt_tokens ?? 0,
      completion_tokens: res.usage?.completion_tokens ?? 0,
      total_tokens: res.usage?.total_tokens ?? 0,
    },
  });
}

async function handleAnthropicMessages(
  req: IncomingGatewayRequest,
  headers: Record<string, string>,
  markStreamOpened: () => void,
): Promise<void> {
  if (!nativeMod) return;

  let bodyObj: Record<string, unknown>;
  try {
    bodyObj = req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
  } catch {
    sendJson(req.requestId, 400, anthropicError('请求体不是有效的 JSON', 'invalid_request_error'));
    return;
  }

  const converted = convertAnthropicRequestToOpenAi(bodyObj);
  if (converted.messages.length === 0) {
    sendJson(req.requestId, 400, anthropicError('messages 不能为空', 'invalid_request_error'));
    return;
  }

  const apiKey = extractApiKey(headers);
  const messageId = `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  let nativeStreamOpened = false;
  let nextBlockIdx = 0;
  let openBlockIdx: number | null = null;
  let openBlockKind: 'thinking' | 'text' | 'tool_use' | null = null;
  let activeToolUpstreamIdx: number | null = null;
  let sentAnyBlock = false;

  const toolStreams = new Map<
    number,
    { id: string; name: string; pendingArgs: string; started: boolean; blockIdx: number }
  >();

  const closeActiveBlock = () => {
    if (openBlockIdx === null) return;
    writeAnthropicEvent(req.requestId, 'content_block_stop', {
      type: 'content_block_stop',
      index: openBlockIdx,
    });
    openBlockIdx = null;
    openBlockKind = null;
    activeToolUpstreamIdx = null;
  };

  const openNativeStream = () => {
    if (nativeStreamOpened) return;
    nativeStreamOpened = true;
    markStreamOpened();
    nativeMod.startStream(
      req.requestId,
      200,
      JSON.stringify({ 'Content-Type': 'text/event-stream; charset=utf-8' }),
    );
    writeAnthropicEvent(req.requestId, 'message_start', {
      type: 'message_start',
      message: {
        id: messageId,
        type: 'message',
        role: 'assistant',
        model: converted.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
  };

  const emitToolStartIfReady = (upIdx: number) => {
    const entry = toolStreams.get(upIdx);
    if (!entry || entry.started || !entry.name) return;
    closeActiveBlock();
    const blkIdx = nextBlockIdx++;
    entry.blockIdx = blkIdx;
    entry.started = true;
    openBlockIdx = blkIdx;
    openBlockKind = 'tool_use';
    activeToolUpstreamIdx = upIdx;
    sentAnyBlock = true;
    writeAnthropicEvent(req.requestId, 'content_block_start', {
      type: 'content_block_start',
      index: blkIdx,
      content_block: {
        type: 'tool_use',
        id: entry.id,
        name: entry.name,
        input: {},
      },
    });
    if (entry.pendingArgs) {
      writeAnthropicEvent(req.requestId, 'content_block_delta', {
        type: 'content_block_delta',
        index: blkIdx,
        delta: { type: 'input_json_delta', partial_json: entry.pendingArgs },
      });
      entry.pendingArgs = '';
    }
  };

  const handleDelta = (delta: ChatStreamDelta) => {
    openNativeStream();

    if (delta.reasoning) {
      if (openBlockKind !== 'thinking') {
        closeActiveBlock();
        const blkIdx = nextBlockIdx++;
        openBlockIdx = blkIdx;
        openBlockKind = 'thinking';
        sentAnyBlock = true;
        writeAnthropicEvent(req.requestId, 'content_block_start', {
          type: 'content_block_start',
          index: blkIdx,
          content_block: { type: 'thinking', thinking: '' },
        });
      }
      writeAnthropicEvent(req.requestId, 'content_block_delta', {
        type: 'content_block_delta',
        index: openBlockIdx,
        delta: { type: 'thinking_delta', thinking: delta.reasoning },
      });
    }

    if (delta.content) {
      if (openBlockKind !== 'text') {
        closeActiveBlock();
        const blkIdx = nextBlockIdx++;
        openBlockIdx = blkIdx;
        openBlockKind = 'text';
        sentAnyBlock = true;
        writeAnthropicEvent(req.requestId, 'content_block_start', {
          type: 'content_block_start',
          index: blkIdx,
          content_block: { type: 'text', text: '' },
        });
      }
      writeAnthropicEvent(req.requestId, 'content_block_delta', {
        type: 'content_block_delta',
        index: openBlockIdx,
        delta: { type: 'text_delta', text: delta.content },
      });
    }

    if (delta.tool_calls && delta.tool_calls.length > 0) {
      for (const tc of delta.tool_calls) {
        const upIdx = tc.index ?? 0;
        let entry = toolStreams.get(upIdx);
        if (!entry) {
          entry = {
            id: tc.id || `toolu_${Date.now().toString(36)}_${upIdx}`,
            name: '',
            pendingArgs: '',
            started: false,
            blockIdx: -1,
          };
          toolStreams.set(upIdx, entry);
        }
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.name += tc.function.name;
        const partial = tc.function?.arguments;
        if (entry.started) {
          if (activeToolUpstreamIdx !== upIdx) {
            // Switch isn't expected in sequential tool deltas, emit directly to its blockIdx
          }
          if (partial) {
            writeAnthropicEvent(req.requestId, 'content_block_delta', {
              type: 'content_block_delta',
              index: entry.blockIdx,
              delta: { type: 'input_json_delta', partial_json: partial },
            });
          }
        } else {
          if (partial) entry.pendingArgs += partial;
          emitToolStartIfReady(upIdx);
        }
      }
    }
  };

  const res = await localEngine.gatewayChat({
    apiKey,
    model: converted.model,
    messages: converted.messages,
    stream: converted.stream,
    reasoning_effort: converted.reasoning_effort,
    max_tokens: converted.max_tokens,
    temperature: converted.temperature,
    top_p: converted.top_p,
    stop: converted.stop,
    tools: converted.tools,
    tool_choice: converted.tool_choice,
    protocol: 'messages',
    remoteIp: req.remoteIp || '127.0.0.1',
    userAgent: headers['user-agent'] || 'Anthropic-Client',
    onStreamOpen: converted.stream ? openNativeStream : undefined,
    onDelta: converted.stream ? handleDelta : undefined,
  });

  if (!res.ok) {
    const errType =
      res.status === 401
        ? 'authentication_error'
        : res.status === 403
          ? 'permission_error'
          : res.status === 429
            ? 'rate_limit_error'
            : res.status >= 500
              ? 'api_error'
              : 'invalid_request_error';
    if (nativeStreamOpened) {
      closeActiveBlock();
      writeAnthropicEvent(req.requestId, 'error', {
        type: 'error',
        error: { type: errType, message: res.error || 'Upstream error' },
      });
      nativeMod.endStream(req.requestId);
      return;
    }
    sendJson(req.requestId, res.status || 502, anthropicError(res.error || '网关调用失败', errType));
    return;
  }

  const toolCalls: OpenAiToolCall[] = res.toolCalls || [];
  const stopReason = mapFinishReasonToAnthropic(res.finishReason, toolCalls.length > 0);

  if (converted.stream) {
    openNativeStream();
    // Flush any tool call blocks that arrived without triggering start yet
    for (const upIdx of toolStreams.keys()) {
      emitToolStartIfReady(upIdx);
    }
    // If XHR did not emit incremental deltas, emit aggregated blocks now
    if (!sentAnyBlock) {
      if (res.reasoning) handleDelta({ reasoning: res.reasoning });
      if (res.content) handleDelta({ content: res.content });
      if (toolCalls.length > 0) {
        toolCalls.forEach((tc, idx) => {
          handleDelta({
            tool_calls: [
              {
                index: idx,
                id: tc.id,
                type: 'function',
                function: { name: tc.function.name, arguments: tc.function.arguments },
              },
            ],
          });
        });
      }
      if (!sentAnyBlock) {
        handleDelta({ content: '' });
      }
    }
    closeActiveBlock();
    writeAnthropicEvent(req.requestId, 'message_delta', {
      type: 'message_delta',
      delta: {
        stop_reason: stopReason,
        stop_sequence: null,
      },
      usage: {
        output_tokens: res.usage?.completion_tokens ?? 0,
      },
    });
    writeAnthropicEvent(req.requestId, 'message_stop', { type: 'message_stop' });
    nativeMod.endStream(req.requestId);
    return;
  }

  // Non-streaming Anthropic Message response
  const contentBlocks: Record<string, unknown>[] = [];
  if (res.reasoning) {
    contentBlocks.push({ type: 'thinking', thinking: res.reasoning });
  }
  if (res.content) {
    contentBlocks.push({ type: 'text', text: res.content });
  }
  for (const tc of toolCalls) {
    contentBlocks.push({
      type: 'tool_use',
      id: tc.id,
      name: tc.function.name,
      input: safeParseJsonObject(tc.function.arguments),
    });
  }
  if (contentBlocks.length === 0) {
    contentBlocks.push({ type: 'text', text: '' });
  }

  sendJson(req.requestId, 200, {
    id: messageId,
    type: 'message',
    role: 'assistant',
    model: converted.model,
    content: contentBlocks,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: res.usage?.prompt_tokens ?? 0,
      output_tokens: res.usage?.completion_tokens ?? 0,
    },
  });
}

const KNOWN_GATEWAY_PATHS = new Set([
  '/',
  '/healthz',
  '/api/healthz',
  '/v1/healthz',
  '/v1/models',
  '/models',
  '/v1/chat/completions',
  '/chat/completions',
  '/v1/messages',
  '/messages',
  '/v1/messages/count_tokens',
  '/messages/count_tokens',
]);

function resolveRoutePath(rawPath: string): string {
  if (KNOWN_GATEWAY_PATHS.has(rawPath)) return rawPath;
  const customPrefix = getCachedGatewayPath();
  if (customPrefix) {
    if (rawPath === customPrefix) return '/';
    if (rawPath.startsWith(`${customPrefix}/`)) {
      const stripped = rawPath.slice(customPrefix.length);
      return stripped.startsWith('/') ? stripped : `/${stripped}`;
    }
  }
  return rawPath;
}

async function handleIncomingRequest(req: IncomingGatewayRequest): Promise<void> {
  if (!nativeMod) return;
  const method = (req.method || 'GET').toUpperCase();
  const originalPath = (req.path || '/').replace(/\/+$/, '') || '/';
  const rawPath = resolveRoutePath(originalPath);
  const headers = req.headers || {};
  let streamWasOpened = false;

  try {
    // 1. Health & root discovery endpoints
    if (
      method === 'GET' &&
      (rawPath === '/' || rawPath === '/healthz' || rawPath === '/api/healthz' || rawPath === '/v1/healthz')
    ) {
      const health = await localEngine.gatewayHealth();
      const status = await nativeMod.getStatus().catch(() => null);
      sendJson(req.requestId, 200, {
        ...health,
        status: 'ok',
        service: 'WorkBuddy Mobile Local Gateway',
        version: '1.3.2',
        port: status?.port ?? DEFAULT_GATEWAY_PORT,
        custom_path: getCachedGatewayPath(),
        total_requests: status?.totalRequests ?? 0,
        protocols: ['openai', 'anthropic'],
        tool_calling: true,
        endpoints: ['/api/healthz', '/v1/models', '/v1/chat/completions', '/v1/messages'],
      });
      return;
    }

    // 2. OpenAI & Anthropic GET /v1/models
    if (method === 'GET' && (rawPath === '/v1/models' || rawPath === '/models')) {
      localEngine.maybeRunDailyAutoCheckin(false).catch(() => {});
      const apiKey = extractApiKey(headers);
      const res = await localEngine.gatewayListModels(apiKey || undefined);
      if (!res.ok) {
        sendJson(req.requestId, res.status, openAiError(res.error || '认证失败', 'authentication_error', res.code));
        return;
      }
      sendJson(req.requestId, 200, {
        object: 'list',
        data: res.models || [],
      });
      return;
    }

    // 3. OpenAI POST /v1/chat/completions
    if (method === 'POST' && (rawPath === '/v1/chat/completions' || rawPath === '/chat/completions')) {
      localEngine.maybeRunDailyAutoCheckin(false).catch(() => {});
      await handleOpenAiChatCompletions(req, headers, () => {
        streamWasOpened = true;
      });
      return;
    }

    // 4. Anthropic POST /v1/messages/count_tokens
    if (method === 'POST' && (rawPath === '/v1/messages/count_tokens' || rawPath === '/messages/count_tokens')) {
      const chars = (req.body || '').length;
      sendJson(req.requestId, 200, { input_tokens: Math.max(1, Math.ceil(chars / 3.5)) });
      return;
    }

    // 5. Anthropic POST /v1/messages
    if (method === 'POST' && (rawPath === '/v1/messages' || rawPath === '/messages')) {
      localEngine.maybeRunDailyAutoCheckin(false).catch(() => {});
      await handleAnthropicMessages(req, headers, () => {
        streamWasOpened = true;
      });
      return;
    }

    // 6. Unknown route
    sendJson(
      req.requestId,
      404,
      openAiError(
        `不支持的接口路径：${method} ${originalPath}（支持 /api/healthz、/v1/models、/v1/chat/completions、/v1/messages）`,
        'invalid_request_error',
        'not_found',
      ),
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (streamWasOpened) {
      nativeMod.endStream(req.requestId);
    } else {
      sendJson(req.requestId, 500, openAiError(`本地网关内部异常：${msg}`, 'server_error', 'internal_error'));
    }
  }
}

export function ensureGatewayListener(): void {
  if (!nativeMod || listenerBound) return;
  listenerBound = true;
  const emitter = new NativeEventEmitter(nativeMod);
  emitter.addListener('LocalGatewayRequest', (req: IncomingGatewayRequest) => {
    handleIncomingRequest(req).catch(() => {
      // handled inside
    });
  });
}

export function isLocalGatewaySupported(): boolean {
  return Boolean(nativeMod);
}

export {
  nativeSavePersistentValue,
  nativeGetPersistentValue,
  scheduleNativeDailyCheckin,
} from './nativePrefs';

export async function getBatteryOptimizationStatus(): Promise<BatteryOptimizationStatus> {
  if (!nativeMod || typeof nativeMod.getBatteryOptimizationStatus !== 'function') {
    return {
      ignoringBatteryOptimizations: false,
      manufacturer: '',
      sdkInt: 0,
    };
  }
  try {
    return await nativeMod.getBatteryOptimizationStatus();
  } catch {
    return {
      ignoringBatteryOptimizations: false,
      manufacturer: '',
      sdkInt: 0,
    };
  }
}

export async function requestIgnoreBatteryOptimizations(): Promise<boolean> {
  if (!nativeMod || typeof nativeMod.requestIgnoreBatteryOptimizations !== 'function') {
    return false;
  }
  try {
    return await nativeMod.requestIgnoreBatteryOptimizations();
  } catch {
    return false;
  }
}

export async function openAppSettings(): Promise<boolean> {
  if (!nativeMod || typeof nativeMod.openAppSettings !== 'function') {
    return false;
  }
  try {
    return await nativeMod.openAppSettings();
  } catch {
    return false;
  }
}

export function subscribeDailyCheckinTick(listener: () => void): () => void {
  if (!nativeMod) return () => {};
  const emitter = new NativeEventEmitter(nativeMod);
  const sub = emitter.addListener('LocalDailyCheckinTick', () => {
    listener();
  });
  return () => {
    sub.remove();
  };
}

export async function startLocalGateway(port: number, hostHint = '127.0.0.1'): Promise<LocalGatewayState> {
  if (!nativeMod) {
    return {
      supported: false,
      running: false,
      port,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: '当前运行环境不含 Android 本地网关原生模块（请安装新版 APK 运行）',
    };
  }
  ensureGatewayListener();
  await getSavedGatewayPath().catch(() => {});
  try {
    const st = await nativeMod.startServer(port, hostHint);
    return {
      supported: true,
      running: st.running,
      port: st.port,
      activeConnections: st.activeConnections,
      totalRequests: st.totalRequests,
      startedAt: st.startedAt,
      error: null,
    };
  } catch (e: unknown) {
    return {
      supported: true,
      running: false,
      port,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function stopLocalGateway(): Promise<LocalGatewayState> {
  if (!nativeMod) {
    return {
      supported: false,
      running: false,
      port: DEFAULT_GATEWAY_PORT,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: null,
    };
  }
  try {
    const st = await nativeMod.stopServer();
    return {
      supported: true,
      running: st.running,
      port: st.port,
      activeConnections: st.activeConnections,
      totalRequests: st.totalRequests,
      startedAt: st.startedAt,
      error: null,
    };
  } catch (e: unknown) {
    return {
      supported: true,
      running: false,
      port: DEFAULT_GATEWAY_PORT,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function getLocalGatewayStatus(): Promise<LocalGatewayState> {
  if (!nativeMod) {
    return {
      supported: false,
      running: false,
      port: DEFAULT_GATEWAY_PORT,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: null,
    };
  }
  try {
    const st = await nativeMod.getStatus();
    return {
      supported: true,
      running: st.running,
      port: st.port,
      activeConnections: st.activeConnections,
      totalRequests: st.totalRequests,
      startedAt: st.startedAt,
      error: null,
    };
  } catch (e: unknown) {
    return {
      supported: true,
      running: false,
      port: DEFAULT_GATEWAY_PORT,
      activeConnections: 0,
      totalRequests: 0,
      startedAt: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function probeLocalGateway(
  host: string,
  port: number,
): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
  const started = Date.now();
  const target = `http://${host}:${port}/api/healthz`;
  try {
    const resp = await fetch(target, { method: 'GET' });
    const text = await resp.text();
    const latencyMs = Date.now() - started;
    if (resp.ok) {
      try {
        const data = JSON.parse(text) as { accounts_healthy?: number; accounts_total?: number; keys_enabled?: number };
        return {
          ok: true,
          latencyMs,
          detail: `HTTP 200 (${latencyMs}ms) · 健康账号 ${data.accounts_healthy ?? 0}/${data.accounts_total ?? 0} · 启用密钥 ${data.keys_enabled ?? 0}`,
        };
      } catch {
        return { ok: true, latencyMs, detail: `HTTP 200 (${latencyMs}ms)` };
      }
    }
    return { ok: false, latencyMs, detail: `HTTP ${resp.status}: ${text.slice(0, 120)}` };
  } catch (e: unknown) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}
