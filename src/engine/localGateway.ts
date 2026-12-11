/**
 * Built-in Android local HTTP OpenAI-compatible gateway bridge.
 * Connects native Kotlin LocalGatewayModule (0.0.0.0:<port>) to localEngine.
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { localEngine } from './localStore';
import { DEFAULT_GATEWAY_PORT } from '@/utils/network';

interface NativeGatewayModuleSpec {
  startServer(port: number, hostHint: string): Promise<NativeGatewayStatus>;
  stopServer(): Promise<NativeGatewayStatus>;
  getStatus(): Promise<NativeGatewayStatus>;
  sendResponse(requestId: string, statusCode: number, headersJson: string | null, body: string): void;
  startStream(requestId: string, statusCode: number, headersJson: string | null): void;
  writeStreamChunk(requestId: string, chunk: string): void;
  endStream(requestId: string): void;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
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

function extractApiKey(headers: Record<string, string>): string {
  const auth = headers['authorization'] || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  if (auth.trim()) return auth.trim();
  const xApiKey = headers['x-api-key'] || headers['api-key'] || '';
  return xApiKey.trim();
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

async function handleIncomingRequest(req: IncomingGatewayRequest): Promise<void> {
  if (!nativeMod) return;
  const method = (req.method || 'GET').toUpperCase();
  const rawPath = (req.path || '/').replace(/\/+$/, '') || '/';
  const headers = req.headers || {};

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
        version: '1.1.0',
        port: status?.port ?? DEFAULT_GATEWAY_PORT,
        total_requests: status?.totalRequests ?? 0,
        endpoints: ['/api/healthz', '/v1/models', '/v1/chat/completions'],
      });
      return;
    }

    // 2. OpenAI GET /v1/models
    if (method === 'GET' && (rawPath === '/v1/models' || rawPath === '/models')) {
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
      let bodyObj: Record<string, unknown>;
      try {
        bodyObj = req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
      } catch {
        sendJson(req.requestId, 400, openAiError('请求体不是有效的 JSON', 'invalid_request_error', 'invalid_json'));
        return;
      }

      const messages = Array.isArray(bodyObj.messages)
        ? (bodyObj.messages as { role: string; content: unknown }[])
        : [];
      if (messages.length === 0) {
        sendJson(req.requestId, 400, openAiError('messages 不能为空', 'invalid_request_error', 'missing_messages'));
        return;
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

      const completionId = `chatcmpl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const created = Math.floor(Date.now() / 1000);
      let nativeStreamOpened = false;
      let sentAnyDelta = false;

      const openNativeStream = () => {
        if (nativeStreamOpened) return;
        nativeStreamOpened = true;
        nativeMod.startStream(
          req.requestId,
          200,
          JSON.stringify({ 'Content-Type': 'text/event-stream; charset=utf-8' }),
        );
        // Send initial assistant role chunk per OpenAI SSE convention
        const roleChunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: reqModel,
          choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
        };
        nativeMod.writeStreamChunk(req.requestId, `data: ${JSON.stringify(roleChunk)}\n\n`);
      };

      const writeSseDelta = (delta: { content?: string; reasoning?: string }) => {
        openNativeStream();
        const deltaObj: Record<string, string> = {};
        if (delta.reasoning) deltaObj.reasoning_content = delta.reasoning;
        if (delta.content) deltaObj.content = delta.content;
        if (!deltaObj.content && !deltaObj.reasoning_content) return;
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

      if (wantStream) {
        openNativeStream();
        // If XHR did not fire incremental deltas, emit aggregated content now
        if (!sentAnyDelta) {
          if (res.reasoning) writeSseDelta({ reasoning: res.reasoning });
          if (res.content) writeSseDelta({ content: res.content });
        }
        const stopChunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: reqModel,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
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

      // Standard non-streaming OpenAI chat.completion response
      const message: Record<string, unknown> = {
        role: 'assistant',
        content: res.content || '',
      };
      if (res.reasoning) {
        message.reasoning_content = res.reasoning;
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
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: res.usage?.prompt_tokens ?? 0,
          completion_tokens: res.usage?.completion_tokens ?? 0,
          total_tokens: res.usage?.total_tokens ?? 0,
        },
      });
      return;
    }

    // 4. Unknown route
    sendJson(
      req.requestId,
      404,
      openAiError(`不支持的接口路径：${method} ${rawPath}（支持 /api/healthz、/v1/models、/v1/chat/completions）`, 'invalid_request_error', 'not_found'),
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    sendJson(req.requestId, 500, openAiError(`本地网关内部异常：${msg}`, 'server_error', 'internal_error'));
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
