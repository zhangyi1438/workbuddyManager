import { Platform } from 'react-native';
import type {
  AccountRiskEvent,
  AccountsResponse,
  AccountUsageResponse,
  ApiKey,
  ApiToken,
  AuditLogPage,
  AuthMode,
  AuthPollResult,
  AuthStartResult,
  Changelog,
  CheckinLogPage,
  CreatedApiToken,
  CreatedRedPacket,
  CreditsFlow,
  CreditsMeta,
  DailyPlan,
  DailyTask,
  DatabaseStatus,
  IpAccessLog,
  IpRule,
  Me,
  ModelCatalog,
  Page,
  PgSyncConfig,
  PgSyncStatus,
  PlaygroundModels,
  ProxyProbe,
  ProxyRouteList,
  ProxySettings,
  Realm,
  RedPacket,
  RedPacketDetail,
  RedPacketKind,
  RedPacketMode,
  RefreshPlan,
  RequestLog,
  SecurityConfig,
  StatsRealtime,
  StatsSummary,
  TapConfigResponse,
  TapDiff,
  TapSession,
  TapSessionDetail,
  TapTurn,
  TaskLogResponse,
  TaskRunStatus,
  UpdateCheck,
  UpdateStatus,
  UpstreamConfig,
  UpstreamEndpoint,
  UpstreamStatus,
  UpstreamWrite,
  UsageBreakdown,
  UsageHourPoint,
  UsagePoint,
  UserItem,
  Versions,
  WatchdogStatus,
} from '@/types/api';
import { localEngine } from '@/engine/localStore';
import {
  createDemoKey,
  createDemoRedPacket,
  createDemoToken,
  demoState,
  getDemoAccounts,
  getDemoAuditLogs,
  getDemoByAccount,
  getDemoByKey,
  getDemoByModel,
  getDemoCatalog,
  getDemoChangelog,
  getDemoCheckinLogs,
  getDemoCreditsFlow,
  getDemoDaily,
  getDemoDbStatus,
  getDemoHourly,
  getDemoIpLogs,
  getDemoLogs,
  getDemoPgStatus,
  getDemoPlaygroundModels,
  getDemoProxyRoutes,
  getDemoRealtime,
  getDemoRedPacketDetail,
  getDemoStatsSummary,
  getDemoTapConfig,
  getDemoTapDiff,
  getDemoTapSessionDetail,
  getDemoTapSessions,
  getDemoTapTurn,
  getDemoTaskLogs,
  getDemoTaskRunStatus,
  getDemoUpdateCheck,
  getDemoUpdateStatus,
  getDemoUpstreamStatus,
  getDemoVersions,
  getDemoWatchdog,
  pollDemoQr,
  startDemoQr,
} from './demo';

export interface ClientConfig {
  baseUrl: string;
  authMode: AuthMode;
  apiToken?: string;
  sessionCookie?: string;
  onUnauthorized?: () => void;
  onCookieCaptured?: (cookie: string) => void;
}

class ApiClient {
  private config: ClientConfig = {
    baseUrl: 'local://on-device',
    authMode: 'local',
  };

  configure(cfg: Partial<ClientConfig>) {
    this.config = { ...this.config, ...cfg };
  }

  getConfig(): ClientConfig {
    return this.config;
  }

  isLocal(): boolean {
    return this.config.authMode === 'local';
  }

  isDemo(): boolean {
    return this.config.authMode === 'demo';
  }

  private buildUrl(path: string, params?: Record<string, unknown>): string {
    const base = this.config.baseUrl.replace(/\/+$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    let url = `${base}${normalizedPath}`;
    if (params) {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          qs.append(k, String(v));
        }
      });
      const str = qs.toString();
      if (str) {
        url += (url.includes('?') ? '&' : '?') + str;
      }
    }
    return url;
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...extra,
    };
    if (this.config.authMode === 'token' && this.config.apiToken) {
      headers.Authorization = `Bearer ${this.config.apiToken}`;
    } else if (this.config.sessionCookie && Platform.OS !== 'web') {
      headers.Cookie = this.config.sessionCookie;
    }
    return headers;
  }

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    opts?: { params?: Record<string, unknown>; body?: unknown; timeoutMs?: number; skipAuthHook?: boolean },
  ): Promise<T> {
    const url = this.buildUrl(path, opts?.params);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 30000);

    try {
      const headers = this.buildHeaders(
        opts?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      );
      const resp = await fetch(url, {
        method,
        headers,
        body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: 'include',
        signal: controller.signal,
      });

      const setCookie = resp.headers.get('set-cookie');
      if (setCookie && Platform.OS !== 'web') {
        const pair = setCookie.split(';')[0]?.trim();
        if (pair) {
          this.config.sessionCookie = pair;
          this.config.onCookieCaptured?.(pair);
        }
      }

      const text = await resp.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }

      if (!resp.ok) {
        if (resp.status === 401 && !opts?.skipAuthHook) {
          this.config.onUnauthorized?.();
        }
        const errObj = data as { detail?: string; error?: string } | null;
        const msg =
          (typeof data === 'string' && data) ||
          errObj?.detail ||
          errObj?.error ||
          `HTTP ${resp.status}`;
        throw new Error(msg);
      }

      return data as T;
    } catch (e: unknown) {
      if (e instanceof Error && e.name === 'AbortError') {
        throw new Error('请求超时，请检查网络连接或服务器状态');
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const client = new ApiClient();

const wait = (ms = 160) => new Promise((r) => setTimeout(r, ms));
const groupQs = (upstreamId?: number | null) =>
  upstreamId == null ? '' : `?upstream_id=${encodeURIComponent(String(upstreamId))}`;

/* ── On-Device Local Data Import/Export Helpers ─────── */
export const localDataApi = {
  importAccountsJson: (raw: string) => localEngine.importAccountsJson(raw),
  exportAccountsJson: () => localEngine.exportAccountsJson(),
  clearAllLocalData: () => localEngine.clearAllLocalData(),
};

/* ── Auth & Connectivity ────────────────────────────── */
export const authApi = {
  async healthz(baseUrl?: string): Promise<{ ok: boolean; service?: string }> {
    if ((client.isLocal() || client.isDemo()) && !baseUrl) {
      return { ok: true, service: client.isLocal() ? 'workbuddy-mobile-standalone' : 'workbuddy-manager-demo' };
    }
    const target = (baseUrl ?? client.getConfig().baseUrl).replace(/\/+$/, '');
    const resp = await fetch(`${target}/api/healthz`, { method: 'GET' });
    if (!resp.ok) throw new Error(`服务不可达 (HTTP ${resp.status})`);
    return resp.json();
  },
  async me(): Promise<Me> {
    if (client.isLocal()) return { username: '本机管理员', role: 'admin' };
    if (client.isDemo()) return demoState.me;
    return client.request<Me>('GET', '/api/me', { skipAuthHook: true });
  },
  async login(username: string, password: string): Promise<{ ok: boolean; username: string; role: string }> {
    if (client.isLocal()) return { ok: true, username: '本机管理员', role: 'admin' };
    if (client.isDemo()) return { ok: true, username: 'admin', role: 'admin' };
    return client.request('POST', '/api/login', { body: { username, password }, skipAuthHook: true });
  },
  async logout(): Promise<{ ok: boolean }> {
    if (client.isLocal() || client.isDemo()) return { ok: true };
    return client.request('POST', '/api/logout', { skipAuthHook: true });
  },
  async revokeSessions(): Promise<{ ok: boolean; relogin_required: boolean }> {
    if (client.isLocal() || client.isDemo()) return { ok: true, relogin_required: false };
    return client.request('POST', '/api/sessions/revoke');
  },
};

/* ── Upstream Status & Multi-Upstreams ──────────────── */
export const upstreamApi = {
  async status(upstreamId?: number | null): Promise<UpstreamStatus> {
    if (client.isLocal()) return localEngine.getUpstreamStatus();
    if (client.isDemo()) {
      await wait(80);
      return getDemoUpstreamStatus();
    }
    return client.request('GET', '/api/upstream/status', {
      params: upstreamId == null ? undefined : { upstream_id: upstreamId },
    });
  },
};

export const upstreamsApi = {
  async list(): Promise<{ items: UpstreamEndpoint[] }> {
    if (client.isLocal()) return localEngine.readDb((db) => ({ items: db.upstreams }));
    if (client.isDemo()) return { items: demoState.upstreams };
    return client.request('GET', '/api/upstreams');
  },
  async create(body: UpstreamWrite): Promise<UpstreamEndpoint> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const id = Math.max(1, ...db.upstreams.map((u) => u.id ?? 0)) + 1;
        const item: UpstreamEndpoint = {
          id,
          name: body.name,
          base_url: body.base_url,
          has_key: !!body.api_key,
          api_key_masked: body.api_key ? 'wb_up_****' : '',
          note: body.note ?? '',
          enabled: body.enabled ?? true,
          is_default: false,
          auth_dir: body.auth_dir ?? '',
          container: body.container ?? '',
          bound_keys: 0,
        };
        db.upstreams.push(item);
        return item;
      });
    }
    if (client.isDemo()) {
      const id = Math.max(1, ...demoState.upstreams.map((u) => u.id ?? 0)) + 1;
      const item: UpstreamEndpoint = {
        id,
        name: body.name,
        base_url: body.base_url,
        has_key: !!body.api_key,
        api_key_masked: body.api_key ? 'wb_up_****new' : '',
        note: body.note ?? '',
        enabled: body.enabled ?? true,
        is_default: false,
        auth_dir: body.auth_dir ?? '',
        container: body.container ?? '',
        bound_keys: 0,
      };
      demoState.upstreams.push(item);
      return item;
    }
    return client.request('POST', '/api/upstreams', { body });
  },
  async update(id: number, body: Partial<UpstreamWrite>): Promise<UpstreamEndpoint> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const t = db.upstreams.find((u) => u.id === id);
        if (t) Object.assign(t, body);
        return t ?? db.upstreams[0];
      });
    }
    if (client.isDemo()) {
      const target = demoState.upstreams.find((u) => u.id === id);
      if (target) Object.assign(target, body);
      return target ?? demoState.upstreams[0];
    }
    return client.request('PATCH', `/api/upstreams/${id}`, { body });
  },
  async remove(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.upstreams = db.upstreams.filter((u) => u.id !== id);
        return { ok: true };
      });
    }
    if (client.isDemo()) {
      demoState.upstreams = demoState.upstreams.filter((u) => u.id !== id);
      return { ok: true };
    }
    return client.request('DELETE', `/api/upstreams/${id}`);
  },
  async probe(id: number): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      const up = await localEngine.readDb((db) => db.upstreams.find((u) => u.id === id));
      if (!up) return { ok: false, message: '未找到上游' };
      try {
        const start = Date.now();
        const r = await fetch(`${up.base_url.replace(/\/+$/, '')}/healthz`);
        return { ok: r.ok, message: r.ok ? `探测连通 (${Date.now() - start}ms)` : `HTTP ${r.status}` };
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : '连接失败' };
      }
    }
    if (client.isDemo()) {
      await wait(300);
      return { ok: true, message: '探测连通正常 (48ms)' };
    }
    return client.request('POST', `/api/upstreams/${id}/probe`);
  },
};

/* ── Account Risk ───────────────────────────────────── */
export const accountRiskApi = {
  async list(realm: string, upstreamId: number | null = null): Promise<{ items: AccountRiskEvent[]; total: number }> {
    if (client.isLocal()) return localEngine.listRisks(realm);
    if (client.isDemo()) {
      const items = demoState.riskEvents.filter((e) => !e.acknowledged && e.realm === realm);
      return { items, total: items.length };
    }
    return client.request('GET', '/api/account-risk', {
      params: { realm, upstream_id: upstreamId ?? undefined, all_groups: false },
    });
  },
  async acknowledge(id: string): Promise<{ ok: boolean }> {
    if (client.isLocal()) return localEngine.ackRisk(id);
    if (client.isDemo()) {
      const ev = demoState.riskEvents.find((e) => e.id === id);
      if (ev) ev.acknowledged = true;
      return { ok: true };
    }
    return client.request('POST', `/api/account-risk/${encodeURIComponent(id)}/acknowledge`);
  },
  async resume(id: string): Promise<{ ok: boolean }> {
    if (client.isLocal()) return localEngine.ackRisk(id);
    if (client.isDemo()) {
      const ev = demoState.riskEvents.find((e) => e.id === id);
      if (ev) {
        ev.paused = false;
        ev.acknowledged = true;
      }
      return { ok: true };
    }
    return client.request('POST', `/api/account-risk/${encodeURIComponent(id)}/resume`);
  },
};

/* ── Accounts ───────────────────────────────────────── */
export const accountApi = {
  async list(upstreamId?: number | null): Promise<AccountsResponse> {
    if (client.isLocal()) return localEngine.listAccounts();
    if (client.isDemo()) {
      await wait(100);
      return getDemoAccounts(upstreamId);
    }
    return client.request('GET', '/api/accounts', {
      params: upstreamId == null ? undefined : { upstream_id: upstreamId },
    });
  },
  async start(realm: Realm = 'cn', upstreamId?: number | null, region?: string, proxy?: string, uid?: string): Promise<AuthStartResult> {
    if (client.isLocal()) return localEngine.startQr(realm, uid);
    if (client.isDemo()) {
      await wait(200);
      return startDemoQr(realm, uid);
    }
    return client.request('POST', '/api/auth/start' + groupQs(upstreamId), {
      body: { realm, region, proxy, uid },
    });
  },
  async poll(state: string, realm?: Realm, region?: string, upstreamId?: number | null): Promise<AuthPollResult> {
    if (client.isLocal()) return localEngine.pollQr(state, realm);
    if (client.isDemo()) {
      await wait(120);
      return pollDemoQr(realm ?? 'cn');
    }
    return client.request('GET', '/api/auth/poll', {
      params: { state, realm, region, upstream_id: upstreamId ?? undefined },
    });
  },
  async checkin(file: string, upstreamId?: number | null): Promise<{ code: number; message: string; already?: boolean; credits?: number | null }> {
    if (client.isLocal()) return localEngine.checkinAccount(file);
    if (client.isDemo()) {
      await wait(250);
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) {
        if (acc.checkin_today) return { code: 10001, message: '今天已经签过到了', already: true, credits: acc.credits };
        acc.checkin_today = Math.floor(Date.now() / 1000);
        acc.credits = (acc.credits ?? 0) + 30;
        return { code: 0, message: '签到成功 +30 积分', credits: acc.credits };
      }
      return { code: 0, message: '签到成功' };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/checkin${groupQs(upstreamId)}`);
  },
  async checkinAll(upstreamId?: number | null): Promise<{ total: number; succeeded: number; already: number; skipped: number; skip_tasks: number }> {
    if (client.isLocal()) return localEngine.checkinAll();
    if (client.isDemo()) {
      await wait(450);
      let succeeded = 0;
      let already = 0;
      demoState.accounts.forEach((a) => {
        if (a.realm === 'cn' && !a.skip_tasks && !a.needs_relogin) {
          if (a.checkin_today) already += 1;
          else {
            a.checkin_today = Math.floor(Date.now() / 1000);
            a.credits = (a.credits ?? 0) + 30;
            succeeded += 1;
          }
        }
      });
      return { total: succeeded, succeeded, already, skipped: 1, skip_tasks: 1 };
    }
    return client.request('POST', '/api/accounts/checkin-all' + groupQs(upstreamId), { timeoutMs: 120000 });
  },
  async refreshCredits(force = true, upstreamId?: number | null, file?: string): Promise<{
    total: number;
    succeeded: number;
    credits: Record<string, number | null>;
    meta: Record<string, CreditsMeta>;
    failed: string[];
  }> {
    if (client.isLocal()) return localEngine.refreshCredits(file);
    if (client.isDemo()) {
      await wait(350);
      const credits: Record<string, number | null> = {};
      const meta: Record<string, CreditsMeta> = {};
      demoState.accounts.forEach((a) => {
        credits[a.uid] = a.credits ?? null;
        meta[a.uid] = {
          cached: false,
          cache_age: 0,
          expiries: a.credits
            ? [{ at: Math.floor(Date.now() / 1000) + 86400 * 5, amount: Math.round(a.credits * 0.25) }]
            : [],
        };
      });
      return { total: demoState.accounts.length, succeeded: demoState.accounts.length - 1, credits, meta, failed: ['过期警示号'] };
    }
    return client.request('POST', '/api/accounts/refresh-credits', {
      params: { force: force ? 'true' : 'false', upstream_id: upstreamId ?? undefined, file },
      timeoutMs: 90000,
    });
  },
  async test(file: string, upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) return localEngine.testAccount(file);
    if (client.isDemo()) {
      await wait(300);
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc?.needs_relogin) return { ok: false, message: '凭据失效 (401)，需重新登录' };
      return { ok: true, message: '连通正常，Token 有效 (182ms)' };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/test${groupQs(upstreamId)}`);
  },
  async refresh(file: string, upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) return localEngine.refreshToken(file);
    if (client.isDemo()) {
      await wait(300);
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) {
        acc.expires_at = Math.floor(Date.now() / 1000) + 86400 * 30;
        acc.remain_seconds = 86400 * 30;
        acc.is_expired = false;
      }
      return { ok: true, message: 'Token 续期成功，有效期重置为 30 天' };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/refresh${groupQs(upstreamId)}`);
  },
  async refreshAllTokens(upstreamId?: number | null): Promise<{ total: number; succeeded: number; failed: string[] }> {
    if (client.isLocal()) return localEngine.refreshAllTokens();
    if (client.isDemo()) {
      await wait(500);
      return { total: demoState.accounts.length, succeeded: demoState.accounts.length - 1, failed: ['过期警示号'] };
    }
    return client.request('POST', `/api/accounts/refresh-tokens${groupQs(upstreamId)}`, { timeoutMs: 120000 });
  },
  async setDisabled(file: string, disabled: boolean, upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.manual_disabled = disabled;
        return disabled ? '已临时停用' : '已重新启用';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) {
        acc.manual_disabled = disabled;
        acc.disabled_by_panel = disabled;
        acc.healthy = !disabled && !acc.cooling && !acc.is_expired;
      }
      return { ok: true, message: disabled ? '已临时停用' : '已重新启用' };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/disabled${groupQs(upstreamId)}`, {
      body: { disabled },
    });
  },
  async clearCooling(file: string, upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.cooling_until = null;
        return '已清除本地冷却';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) {
        acc.cooling = false;
        acc.cool_remaining_sec = null;
        acc.rate_limited_models = [];
        acc.healthy = !acc.disabled && !acc.manual_disabled;
      }
      return { ok: true, message: '已清除冷却与模型限流' };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/clear-cooling${groupQs(upstreamId)}`);
  },
  async forceCooling(file: string, durationSeconds: number, reason: string, upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.cooling_until = Math.floor(Date.now() / 1000) + durationSeconds;
        return `已强制冷却 ${Math.round(durationSeconds / 60)} 分钟`;
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) {
        acc.cooling = true;
        acc.cool_remaining_sec = durationSeconds;
        acc.healthy = false;
      }
      return { ok: true, message: `已强制冷却 ${Math.round(durationSeconds / 60)} 分钟` };
    }
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/force-cooling${groupQs(upstreamId)}`, {
      body: { duration_seconds: durationSeconds, reason },
    });
  },
  async setNote(file: string, note: string, upstreamId?: number | null): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.note = note;
        return '已保存备注';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) acc.note = note;
      return { ok: true };
    }
    return client.request('PUT', `/api/accounts/${encodeURIComponent(file)}/note${groupQs(upstreamId)}`, { body: { note } });
  },
  async setWeight(file: string, weight: number, upstreamId?: number | null): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.weight = weight || 1;
        return '已保存权重';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) acc.weight = weight;
      return { ok: true };
    }
    return client.request('PUT', `/api/accounts/${encodeURIComponent(file)}/weight${groupQs(upstreamId)}`, { body: { weight } });
  },
  async setProxy(file: string, proxy: string, upstreamId?: number | null): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.proxy = proxy;
        return '已保存代理标记';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) acc.proxy = proxy;
      return { ok: true };
    }
    return client.request('PUT', `/api/accounts/${encodeURIComponent(file)}/proxy${groupQs(upstreamId)}`, { body: { proxy } });
  },
  async setSkipTasks(file: string, enabled: boolean, upstreamId?: number | null): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateAccount(file, (a) => {
        a.skip_tasks = enabled;
        return enabled ? '已设为跳过任务' : '已恢复参与任务';
      });
    }
    if (client.isDemo()) {
      const acc = demoState.accounts.find((a) => a.file === file);
      if (acc) acc.skip_tasks = enabled;
      return { ok: true };
    }
    return client.request('POST', '/api/accounts/skip-tasks', { body: { file, enabled, upstream_id: upstreamId ?? undefined } });
  },
  async move(file: string, toUpstreamId: number, upstreamId?: number | null): Promise<{ ok: boolean }> {
    if (client.isLocal() || client.isDemo()) return { ok: true };
    return client.request('POST', `/api/accounts/${encodeURIComponent(file)}/move${groupQs(upstreamId)}`, {
      body: { to_upstream_id: toUpstreamId },
    });
  },
  async remove(file: string, upstreamId?: number | null): Promise<{ success: boolean }> {
    if (client.isLocal()) return localEngine.removeAccount(file);
    if (client.isDemo()) {
      demoState.accounts = demoState.accounts.filter((a) => a.file !== file);
      return { success: true };
    }
    return client.request('DELETE', `/api/accounts/${encodeURIComponent(file)}${groupQs(upstreamId)}`);
  },
  async restart(upstreamId?: number | null): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      await localEngine.refreshCredits();
      return { ok: true, message: '本机直连号池已刷新同步' };
    }
    if (client.isDemo()) {
      await wait(400);
      return { ok: true, message: '上游重载已触发' };
    }
    return client.request('POST', '/api/restart' + groupQs(upstreamId));
  },
  async refreshPlan(): Promise<RefreshPlan> {
    if (client.isLocal()) return localEngine.readDb((db) => db.refreshPlan);
    if (client.isDemo()) return demoState.refreshPlan;
    return client.request('GET', '/api/accounts/refresh-plan');
  },
  async saveRefreshPlan(enabled: boolean, intervalDays: number, hour: number): Promise<RefreshPlan> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.refreshPlan = { ...db.refreshPlan, enabled, interval_days: intervalDays, hour };
        return db.refreshPlan;
      });
    }
    if (client.isDemo()) {
      demoState.refreshPlan = { ...demoState.refreshPlan, enabled, interval_days: intervalDays, hour };
      return demoState.refreshPlan;
    }
    return client.request('PUT', '/api/accounts/refresh-plan', { body: { enabled, interval_days: intervalDays, hour } });
  },
  async dailyPlan(): Promise<DailyPlan> {
    if (client.isLocal()) return localEngine.readDb((db) => db.dailyPlan);
    if (client.isDemo()) return demoState.dailyPlan;
    return client.request('GET', '/api/accounts/daily-plan');
  },
  async saveDailyPlan(plan: DailyPlan): Promise<DailyPlan> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.dailyPlan = plan;
        return plan;
      });
    }
    if (client.isDemo()) {
      demoState.dailyPlan = plan;
      return plan;
    }
    return client.request('PUT', '/api/accounts/daily-plan', { body: plan });
  },
  async runDailyTask(task: DailyTask): Promise<{ ok: boolean; message: string; plan: DailyPlan }> {
    if (client.isLocal()) return localEngine.runDailyTask(task);
    if (client.isDemo()) {
      await wait(350);
      return { ok: true, message: `已触发每日任务：${task}`, plan: demoState.dailyPlan };
    }
    return client.request('POST', '/api/accounts/daily-plan/run', { body: { task } });
  },
  async checkinLogs(limit = 30, offset = 0, realm?: Realm): Promise<CheckinLogPage> {
    if (client.isLocal()) return localEngine.getCheckinLogs();
    if (client.isDemo()) return getDemoCheckinLogs();
    return client.request('GET', '/api/checkin-logs', { params: { limit, offset, realm } });
  },
  async taskLogs(limit = 30, offset = 0, kind?: string, realm?: Realm): Promise<TaskLogResponse> {
    if (client.isLocal()) return localEngine.getTaskLogs();
    if (client.isDemo()) return getDemoTaskLogs();
    return client.request('GET', '/api/task-logs', { params: { limit, offset, kind, realm } });
  },
  async collectTaskLogs(): Promise<{ ok: boolean; parsed: number; added: number }> {
    if (client.isLocal()) {
      const r = await localEngine.refreshCredits();
      return { ok: true, parsed: r.total, added: r.succeeded };
    }
    if (client.isDemo()) return { ok: true, parsed: 128, added: 2 };
    return client.request('POST', '/api/task-logs/collect');
  },
  async taskRunStatus(): Promise<TaskRunStatus> {
    if (client.isLocal()) {
      return {
        running: false,
        mode: 'claim',
        target: 'ALL',
        started_at: 0,
        finished_at: 0,
        exit_code: 0,
        timed_out: false,
        error: '',
        lines: ['本机独立模式已内置直连签到、活动补偿领取与积分刷新能力。点击上方「一键领奖」可直接尝试为本机账号领取活动补偿。'],
        available: true,
        unavailable_reason: '',
        schedule: { enabled: false, hours: [] },
      };
    }
    if (client.isDemo()) return getDemoTaskRunStatus();
    return client.request('GET', '/api/task-run');
  },
  async taskRunStart(mode: 'preview' | 'claim' | 'full', target = 'ALL', confirm = false): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) {
      const r = await localEngine.runDailyTask(mode === 'claim' ? 'compensation' : 'checkin');
      return { ok: true, message: r.message };
    }
    if (client.isDemo()) {
      await wait(300);
      return { ok: true, message: `成长任务 (${mode}) 已启动` };
    }
    return client.request('POST', '/api/task-run', { body: { mode, target, confirm } });
  },
  async taskRunStop(): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal() || client.isDemo()) return { ok: true, message: '已停止任务执行' };
    return client.request('POST', '/api/task-run/stop');
  },
};

/* ── API Keys ───────────────────────────────────────── */
export const keyApi = {
  async list(): Promise<ApiKey[]> {
    if (client.isLocal()) return localEngine.listKeys();
    if (client.isDemo()) {
      await wait(100);
      return demoState.keys.map((k) => ({ ...k, key: undefined }));
    }
    return client.request('GET', '/api/keys');
  },
  async create(body: Partial<ApiKey>): Promise<ApiKey> {
    if (client.isLocal()) return localEngine.createKey(body);
    if (client.isDemo()) return createDemoKey(body);
    return client.request('POST', '/api/keys', { body });
  },
  async update(id: number, body: Partial<ApiKey>): Promise<ApiKey> {
    if (client.isLocal()) return localEngine.updateKey(id, body);
    if (client.isDemo()) {
      const target = demoState.keys.find((k) => k.id === id);
      if (target) Object.assign(target, body);
      return target ?? demoState.keys[0];
    }
    return client.request('PATCH', `/api/keys/${id}`, { body });
  },
  async remove(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) return localEngine.removeKey(id);
    if (client.isDemo()) {
      demoState.keys = demoState.keys.filter((k) => k.id !== id);
      return { ok: true };
    }
    return client.request('DELETE', `/api/keys/${id}`);
  },
  async resetUsage(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      await localEngine.updateKey(id, { used_tokens: 0, used_credit: 0, daily_used_tokens: 0 });
      return { ok: true };
    }
    if (client.isDemo()) {
      const k = demoState.keys.find((x) => x.id === id);
      if (k) {
        k.used_tokens = 0;
        k.used_credit = 0;
        k.daily_used_tokens = 0;
      }
      return { ok: true };
    }
    return client.request('POST', `/api/keys/${id}/reset-usage`);
  },
  async reveal(id: number): Promise<{ id: number; name: string; prefix: string; key: string }> {
    if (client.isLocal()) return localEngine.revealKey(id);
    if (client.isDemo()) {
      const k = demoState.keys.find((x) => x.id === id);
      return { id, name: k?.name ?? '', prefix: k?.prefix ?? '', key: k?.key ?? `${k?.prefix ?? 'wbk_demo'}_plaintext_secret` };
    }
    return client.request('POST', `/api/keys/${id}/reveal`);
  },
};

/* ── Stats & Logs ───────────────────────────────────── */
export const statsApi = {
  async summary(realm?: Realm): Promise<StatsSummary> {
    if (client.isLocal()) return localEngine.getStatsSummary();
    if (client.isDemo()) return getDemoStatsSummary();
    return client.request('GET', '/api/stats/summary', { params: { realm } });
  },
  async realtime(days = 1): Promise<StatsRealtime> {
    if (client.isLocal()) return localEngine.getStatsRealtime();
    if (client.isDemo()) return getDemoRealtime();
    return client.request('GET', '/api/stats/realtime', { params: { days } });
  },
  async daily(days = 7, realm?: Realm): Promise<UsagePoint[]> {
    if (client.isLocal()) return localEngine.getStatsDaily(days);
    if (client.isDemo()) return getDemoDaily(days);
    return client.request('GET', '/api/stats/daily', { params: { days, realm } });
  },
  async hourly(day?: string, realm?: Realm): Promise<UsageHourPoint[]> {
    if (client.isLocal()) return localEngine.getStatsHourly();
    if (client.isDemo()) return getDemoHourly();
    return client.request('GET', '/api/stats/hourly', { params: { day, realm } });
  },
  async creditsFlow(days = 7, realm?: Realm): Promise<CreditsFlow> {
    if (client.isLocal()) return localEngine.getCreditsFlow(days);
    if (client.isDemo()) return getDemoCreditsFlow(days);
    return client.request('GET', '/api/stats/credits', { params: { days, realm } });
  },
  async byModel(days = 7, realm?: Realm): Promise<UsageBreakdown[]> {
    if (client.isLocal()) return localEngine.getByModel();
    if (client.isDemo()) return getDemoByModel();
    return client.request('GET', '/api/stats/by-model', { params: { days, realm } });
  },
  async byKey(days = 7, realm?: Realm): Promise<UsageBreakdown[]> {
    if (client.isLocal()) return localEngine.getByKey();
    if (client.isDemo()) return getDemoByKey();
    return client.request('GET', '/api/stats/by-key', { params: { days, realm } });
  },
  async byAccount(days = 7, realm?: Realm): Promise<AccountUsageResponse> {
    if (client.isLocal()) return localEngine.getByAccount();
    if (client.isDemo()) return getDemoByAccount();
    return client.request('GET', '/api/stats/by-account', { params: { days, realm } });
  },
};

export const logApi = {
  async list(params: Record<string, unknown>): Promise<Page<RequestLog>> {
    if (client.isLocal()) return localEngine.getLogs(params);
    if (client.isDemo()) return getDemoLogs(params);
    return client.request('GET', '/api/logs', { params });
  },
  async clear(): Promise<{ ok: boolean }> {
    if (client.isLocal()) return localEngine.clearLogs();
    if (client.isDemo()) return { ok: true };
    return client.request('POST', '/api/logs/clear');
  },
};

/* ── Models & Playground ────────────────────────────── */
export const modelApi = {
  async catalog(realm: Realm = 'cn', force = false): Promise<ModelCatalog> {
    if (client.isLocal()) return localEngine.getCatalog(realm, force);
    if (client.isDemo()) return getDemoCatalog(realm);
    return client.request('GET', '/api/model-catalog', { params: { realm, force } });
  },
};

export const playgroundApi = {
  async models(realm: Realm = 'cn'): Promise<PlaygroundModels> {
    if (client.isLocal()) return localEngine.getPlaygroundModels(realm);
    if (client.isDemo()) return getDemoPlaygroundModels(realm);
    return client.request('GET', '/api/playground/models', { params: { realm } });
  },
  async chat(body: {
    model: string;
    messages: { role: string; content: string }[];
    reasoning_effort?: string;
    realm: Realm;
    temperature?: number;
  }): Promise<{ content: string; reasoning?: string; usage?: { prompt_tokens?: number; completion_tokens?: number; credit?: number } }> {
    if (client.isLocal()) return localEngine.chatPlayground(body);
    if (client.isDemo()) {
      await wait(600);
      const last = body.messages[body.messages.length - 1]?.content ?? '';
      return {
        reasoning: `分析用户请求「${last.slice(0, 40)}」，当前使用 ${body.model}（${body.realm === 'global' ? '国际版' : '国内版'}）生成回复。`,
        content: `你好！这是 **WorkBuddy Mobile 演示模式** 下由 \`${body.model}\` 返回的模拟回复。\n\n你刚刚发送了：\n> ${last}\n\n切回「本机独立运行」并在账号池扫码添加真实账号后，手机将直接调用腾讯官方接口返回真实 AI 回答并记录用量！`,
        usage: { prompt_tokens: 128, completion_tokens: 94, credit: 0.12 },
      };
    }
    const resp = await client.request<{
      choices?: { message?: { content?: string; reasoning_content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; credit?: number };
    }>('POST', '/api/playground/chat', {
      body: { ...body, stream: false },
      timeoutMs: 120000,
    });
    const msg = resp.choices?.[0]?.message;
    return {
      content: msg?.content ?? '',
      reasoning: msg?.reasoning_content,
      usage: resp.usage,
    };
  },
};

/* ── Trace Tap ──────────────────────────────────────── */
export const tapApi = {
  async config(): Promise<TapConfigResponse> {
    if (client.isLocal()) return localEngine.getTapConfig();
    if (client.isDemo()) return getDemoTapConfig();
    return client.request('GET', '/api/tap/config');
  },
  async saveConfig(body: Partial<{ enabled: boolean; max_body: number; retention_days: number; max_sessions: number }>): Promise<TapConfigResponse> {
    if (client.isLocal()) return localEngine.setTapEnabled(body.enabled ?? true);
    if (client.isDemo()) {
      if (body.enabled !== undefined) demoState.tapEnabled = body.enabled;
      return getDemoTapConfig();
    }
    return client.request('PUT', '/api/tap/config', { body });
  },
  async sessions(params?: Record<string, unknown>): Promise<{ total: number; items: TapSession[] }> {
    if (client.isLocal()) return localEngine.listTapSessions();
    if (client.isDemo()) return getDemoTapSessions();
    return client.request('GET', '/api/tap/sessions', { params });
  },
  async session(id: number): Promise<TapSessionDetail> {
    if (client.isLocal()) return localEngine.getTapSession(id);
    if (client.isDemo()) return getDemoTapSessionDetail(id);
    return client.request('GET', `/api/tap/sessions/${id}`);
  },
  async turn(id: number): Promise<TapTurn> {
    if (client.isLocal()) return localEngine.getTapTurn(id);
    if (client.isDemo()) return getDemoTapTurn(id);
    return client.request('GET', `/api/tap/turns/${id}`);
  },
  async diff(before: number, after: number): Promise<TapDiff> {
    if (client.isLocal()) return localEngine.getTapDiff(before, after);
    if (client.isDemo()) return getDemoTapDiff(before, after);
    return client.request('GET', '/api/tap/diff', { params: { before, after } });
  },
  async remove(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.tapSessions = db.tapSessions.filter((s) => s.id !== id);
        return { ok: true };
      });
    }
    if (client.isDemo()) return { ok: true };
    return client.request('DELETE', `/api/tap/sessions/${id}`);
  },
  async clear(): Promise<{ ok: boolean; turns: number }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.tapSessions = [];
        db.tapTurns = {};
        return { ok: true, turns: 0 };
      });
    }
    if (client.isDemo()) return { ok: true, turns: 0 };
    return client.request('POST', '/api/tap/clear');
  },
};

/* ── Red Packets ────────────────────────────────────── */
export const redPacketApi = {
  async list(): Promise<RedPacket[]> {
    if (client.isLocal()) return localEngine.listRedPackets();
    if (client.isDemo()) return demoState.redPackets;
    return client.request('GET', '/api/red-packets');
  },
  async detail(id: number): Promise<RedPacketDetail> {
    if (client.isLocal()) return localEngine.getRedPacketDetail(id);
    if (client.isDemo()) return getDemoRedPacketDetail(id);
    return client.request('GET', `/api/red-packets/${id}`);
  },
  async create(body: {
    title: string;
    quota_kind: RedPacketKind;
    total_amount: number;
    shares: number;
    mode: RedPacketMode;
    ttl_days: number | null;
    models: string[];
  }): Promise<CreatedRedPacket> {
    if (client.isLocal()) return localEngine.createRedPacket(body);
    if (client.isDemo()) return createDemoRedPacket(body);
    return client.request('POST', '/api/red-packets', { body });
  },
  async revoke(id: number): Promise<{ revoked: number }> {
    if (client.isLocal()) return localEngine.revokeRedPacket(id);
    if (client.isDemo()) {
      const p = demoState.redPackets.find((r) => r.id === id);
      if (p) p.revoked = true;
      return { revoked: p?.shares ?? 0 };
    }
    return client.request('POST', `/api/red-packets/${id}/revoke`);
  },
};

/* ── Security & Audit ───────────────────────────────── */
export const securityApi = {
  async config(): Promise<SecurityConfig> {
    if (client.isLocal()) return localEngine.readDb((db) => db.securityConfig);
    if (client.isDemo()) return demoState.securityConfig;
    return client.request('GET', '/api/security/config');
  },
  async saveConfig(body: SecurityConfig): Promise<SecurityConfig> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.securityConfig = body;
        return body;
      });
    }
    if (client.isDemo()) {
      demoState.securityConfig = body;
      return body;
    }
    return client.request('POST', '/api/security/config', { body });
  },
  async rules(): Promise<IpRule[]> {
    if (client.isLocal()) return localEngine.readDb((db) => db.ipRules);
    if (client.isDemo()) return demoState.ipRules;
    return client.request('GET', '/api/security/rules');
  },
  async addRule(body: { kind: 'allow' | 'deny'; cidr: string; note?: string }): Promise<IpRule> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const id = Math.max(0, ...db.ipRules.map((r) => r.id)) + 1;
        const item: IpRule = { id, kind: body.kind, cidr: body.cidr, note: body.note ?? '', created_at: Math.floor(Date.now() / 1000) };
        db.ipRules.unshift(item);
        return item;
      });
    }
    if (client.isDemo()) {
      const id = Math.max(0, ...demoState.ipRules.map((r) => r.id)) + 1;
      const item: IpRule = { id, kind: body.kind, cidr: body.cidr, note: body.note ?? '', created_at: Math.floor(Date.now() / 1000) };
      demoState.ipRules.unshift(item);
      return item;
    }
    return client.request('POST', '/api/security/rules', { body });
  },
  async removeRule(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.ipRules = db.ipRules.filter((r) => r.id !== id);
        return { ok: true };
      });
    }
    if (client.isDemo()) {
      demoState.ipRules = demoState.ipRules.filter((r) => r.id !== id);
      return { ok: true };
    }
    return client.request('DELETE', `/api/security/rules/${id}`);
  },
  async logs(limit = 100): Promise<IpAccessLog[]> {
    if (client.isLocal()) return localEngine.readDb((db) => db.ipLogs.slice(0, limit));
    if (client.isDemo()) return getDemoIpLogs();
    return client.request('GET', '/api/security/logs', { params: { limit } });
  },
  async logsClear(): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.ipLogs = [];
        return { ok: true };
      });
    }
    if (client.isDemo()) return { ok: true };
    return client.request('POST', '/api/security/logs/clear');
  },
};

/* ── Admin API Tokens ───────────────────────────────── */
export const tokenApi = {
  async list(): Promise<ApiToken[]> {
    if (client.isLocal()) return localEngine.readDb((db) => db.apiTokens);
    if (client.isDemo()) return demoState.apiTokens;
    return client.request('GET', '/api/tokens');
  },
  async create(body: { name: string; scope: 'readonly' | 'admin'; expires_at: number | null }): Promise<CreatedApiToken> {
    if (client.isLocal()) return localEngine.createToken(body);
    if (client.isDemo()) return createDemoToken(body);
    return client.request('POST', '/api/tokens', { body });
  },
  async update(id: number, body: { enabled?: boolean; name?: string }): Promise<ApiToken> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const t = db.apiTokens.find((x) => x.id === id);
        if (t) Object.assign(t, body);
        return t ?? db.apiTokens[0];
      });
    }
    if (client.isDemo()) {
      const t = demoState.apiTokens.find((x) => x.id === id);
      if (t) Object.assign(t, body);
      return t ?? demoState.apiTokens[0];
    }
    return client.request('PATCH', `/api/tokens/${id}`, { body });
  },
  async remove(id: number): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.apiTokens = db.apiTokens.filter((x) => x.id !== id);
        return { ok: true };
      });
    }
    if (client.isDemo()) {
      demoState.apiTokens = demoState.apiTokens.filter((x) => x.id !== id);
      return { ok: true };
    }
    return client.request('DELETE', `/api/tokens/${id}`);
  },
};

/* ── Proxy Routes & Settings ────────────────────────── */
export const proxyApi = {
  async routes(): Promise<ProxyRouteList> {
    if (client.isLocal()) {
      return localEngine.readDb((db) => ({
        routes: db.proxyRoutes,
        default: db.proxyRoutes[0]?.name || '',
        schemes: ['http', 'https', 'socks5'],
        bound_total: 0,
        pool: {
          enabled: false,
          strategy: 'round_robin',
          interval_seconds: 300,
          strategies: ['priority', 'round_robin', 'random', 'least_connections'],
          routes_total: db.proxyRoutes.length,
          routes_enabled: db.proxyRoutes.filter((r) => r.enabled).length,
        },
      }));
    }
    if (client.isDemo()) return getDemoProxyRoutes();
    return client.request('GET', '/api/proxy-routes');
  },
  async create(name: string, url: string, weight = 10): Promise<unknown> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.proxyRoutes.push({
          name,
          scheme: url.startsWith('socks') ? 'socks5' : 'http',
          host: url.replace(/^https?:\/\/|^socks5?:\/\//, '').split(':')[0] || 'proxy',
          port: 8080,
          has_auth: url.includes('@'),
          masked: url,
          bound: 0,
          enabled: true,
          weight,
          bound_names: [],
          probe: null,
        });
        return { ok: true };
      });
    }
    if (client.isDemo()) {
      demoState.proxyRoutes.push({
        name,
        scheme: url.startsWith('socks') ? 'socks5' : 'http',
        host: url.replace(/^https?:\/\/|^socks5?:\/\//, '').split(':')[0] || 'proxy',
        port: 8080,
        has_auth: url.includes('@'),
        masked: url,
        bound: 0,
        enabled: true,
        weight,
        bound_names: [],
        probe: null,
      });
      return { ok: true };
    }
    return client.request('POST', '/api/proxy-routes', { body: { name, url, weight, enabled: true } });
  },
  async remove(name: string): Promise<{ name: string; bound_cleared: number }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.proxyRoutes = db.proxyRoutes.filter((r) => r.name !== name);
        return { name, bound_cleared: 0 };
      });
    }
    if (client.isDemo()) {
      demoState.proxyRoutes = demoState.proxyRoutes.filter((r) => r.name !== name);
      return { name, bound_cleared: 0 };
    }
    return client.request('DELETE', `/api/proxy-routes/${encodeURIComponent(name)}?force=1`);
  },
  async probe(name: string): Promise<ProxyProbe> {
    if (client.isLocal()) return { ok: true, ms: 0, exit_info: '手机直连模式走本机系统网络/VPN 出口' };
    if (client.isDemo()) {
      await wait(350);
      return { ok: true, ms: 68, exit_ip: '203.188.41.12' };
    }
    return client.request('POST', '/api/proxy-routes/probe', { body: { name } });
  },
  async settings(): Promise<ProxySettings> {
    if (client.isLocal()) return localEngine.readDb((db) => db.proxySettings);
    if (client.isDemo()) return demoState.proxySettings;
    return client.request('GET', '/api/settings/proxy');
  },
  async saveSettings(body: { http_proxy?: string; update_proxy?: string; global_proxy_enabled?: boolean }): Promise<ProxySettings> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.proxySettings = { ...db.proxySettings, ...body };
        return db.proxySettings;
      });
    }
    if (client.isDemo()) {
      demoState.proxySettings = { ...demoState.proxySettings, ...body };
      return demoState.proxySettings;
    }
    return client.request('PUT', '/api/settings/proxy', { body });
  },
};

/* ── Settings, Users, Backup, Watchdog, System ──────── */
export const settingsApi = {
  async upstream(): Promise<UpstreamConfig> {
    if (client.isLocal()) return localEngine.readDb((db) => db.upstreamConfig);
    if (client.isDemo()) return demoState.upstreamConfig;
    return client.request('GET', '/api/settings/upstream');
  },
  async saveUpstream(body: Record<string, unknown>): Promise<UpstreamConfig> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.upstreamConfig = { ...db.upstreamConfig, ...body };
        return db.upstreamConfig;
      });
    }
    if (client.isDemo()) {
      demoState.upstreamConfig = { ...demoState.upstreamConfig, ...body };
      return demoState.upstreamConfig;
    }
    return client.request('POST', '/api/settings/upstream', { body });
  },
  async modelMap(): Promise<Record<string, string>> {
    if (client.isLocal()) return localEngine.readDb((db) => db.modelMap);
    if (client.isDemo()) return demoState.modelMap;
    return client.request('GET', '/api/settings/model-map');
  },
  async saveModelMap(body: Record<string, string>): Promise<Record<string, string>> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.modelMap = body;
        return body;
      });
    }
    if (client.isDemo()) {
      demoState.modelMap = body;
      return body;
    }
    return client.request('POST', '/api/settings/model-map', { body });
  },
  async users(): Promise<UserItem[]> {
    if (client.isLocal()) return localEngine.readDb((db) => db.users);
    if (client.isDemo()) return demoState.users;
    return client.request('GET', '/api/users');
  },
  async addUser(body: { username: string; password: string; role: string }): Promise<UserItem> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const u: UserItem = { username: body.username, role: body.role as 'admin' | 'viewer' };
        db.users.push(u);
        return u;
      });
    }
    if (client.isDemo()) {
      const u: UserItem = { username: body.username, role: body.role as 'admin' | 'viewer' };
      demoState.users.push(u);
      return u;
    }
    return client.request('POST', '/api/users', { body });
  },
  async updateUser(username: string, body: { password?: string; role?: string }): Promise<UserItem> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        const u = db.users.find((x) => x.username === username);
        if (u && body.role) u.role = body.role as 'admin' | 'viewer';
        return u ?? db.users[0];
      });
    }
    if (client.isDemo()) {
      const u = demoState.users.find((x) => x.username === username);
      if (u && body.role) u.role = body.role as 'admin' | 'viewer';
      return u ?? demoState.users[0];
    }
    return client.request('PATCH', `/api/users/${encodeURIComponent(username)}`, { body });
  },
  async removeUser(username: string): Promise<{ ok: boolean }> {
    if (client.isLocal()) {
      return localEngine.mutateDb((db) => {
        db.users = db.users.filter((x) => x.username !== username);
        return { ok: true };
      });
    }
    if (client.isDemo()) {
      demoState.users = demoState.users.filter((x) => x.username !== username);
      return { ok: true };
    }
    return client.request('DELETE', `/api/users/${encodeURIComponent(username)}`);
  },
  async auditLogs(limit = 100): Promise<AuditLogPage> {
    if (client.isLocal()) {
      return localEngine.readDb((db) => ({ items: db.auditLogs.slice(0, limit), total: db.auditLogs.length }));
    }
    if (client.isDemo()) return getDemoAuditLogs();
    return client.request('GET', '/api/audit-logs', { params: { limit } });
  },
};

export const pgSyncApi = {
  async config(): Promise<{ config: PgSyncConfig; status: PgSyncStatus }> {
    if (client.isLocal() || client.isDemo()) return { config: demoState.pgConfig, status: getDemoPgStatus() };
    return client.request('GET', '/api/settings/pg-sync');
  },
  async save(body: Partial<PgSyncConfig>): Promise<{ config: PgSyncConfig }> {
    if (client.isLocal() || client.isDemo()) {
      demoState.pgConfig = { ...demoState.pgConfig, ...body };
      return { config: demoState.pgConfig };
    }
    return client.request('POST', '/api/settings/pg-sync', { body });
  },
  async test(body: Partial<PgSyncConfig>): Promise<{ ok: boolean; message: string; server_version?: string }> {
    if (client.isLocal()) return { ok: true, message: '本机独立模式请在「账号池 → 导出备份」使用 JSON 备份' };
    if (client.isDemo()) {
      await wait(350);
      return { ok: true, message: 'PostgreSQL 连接测试成功', server_version: 'PostgreSQL 16.4' };
    }
    return client.request('POST', '/api/settings/pg-sync/test', { body });
  },
  async exportData(): Promise<{ ok: boolean; message: string; status: PgSyncStatus }> {
    if (client.isLocal()) return { ok: true, message: '本机数据已持久化保存在手机本地存储', status: getDemoPgStatus() };
    if (client.isDemo()) {
      await wait(500);
      demoState.pgConfig.last_export_at = Math.floor(Date.now() / 1000);
      return { ok: true, message: '异地备份导出完成', status: getDemoPgStatus() };
    }
    return client.request('POST', '/api/settings/pg-sync/export');
  },
  async importData(): Promise<{ ok: boolean; message: string; status: PgSyncStatus }> {
    if (client.isLocal()) return { ok: true, message: '请在「账号池 → 导入 JSON」恢复账号备份', status: getDemoPgStatus() };
    if (client.isDemo()) {
      await wait(500);
      return { ok: true, message: '从 PostgreSQL 恢复完成', status: getDemoPgStatus() };
    }
    return client.request('POST', '/api/settings/pg-sync/import');
  },
};

export const maintenanceApi = {
  async database(): Promise<DatabaseStatus> {
    if (client.isLocal()) return localEngine.getDatabaseStatus();
    if (client.isDemo()) return getDemoDbStatus();
    return client.request('GET', '/api/maintenance/database');
  },
  async compact(): Promise<{ ok: boolean; before_bytes: number; after_bytes: number; saved_bytes: number; duration_ms: number }> {
    if (client.isLocal()) {
      const before = (await localEngine.getDatabaseStatus()).db_bytes;
      await localEngine.mutateDb((db) => {
        db.requestLogs = db.requestLogs.slice(0, 200);
        db.tapSessions = db.tapSessions.slice(0, 20);
      });
      const after = (await localEngine.getDatabaseStatus()).db_bytes;
      return { ok: true, before_bytes: before, after_bytes: after, saved_bytes: Math.max(0, before - after), duration_ms: 120 };
    }
    if (client.isDemo()) {
      await wait(600);
      return { ok: true, before_bytes: 28_410_240, after_bytes: 21_120_000, saved_bytes: 7_290_240, duration_ms: 580 };
    }
    return client.request('POST', '/api/maintenance/database/compact', { timeoutMs: 300000 });
  },
};

export const watchdogApi = {
  async status(): Promise<WatchdogStatus> {
    if (client.isLocal() || client.isDemo()) return getDemoWatchdog();
    return client.request('GET', '/api/watchdog/status');
  },
  async saveConfig(body: Record<string, unknown>): Promise<{ config: WatchdogStatus['config'] }> {
    if (client.isLocal() || client.isDemo()) {
      if (typeof body.enabled === 'boolean') demoState.watchdogEnabled = body.enabled;
      return { config: getDemoWatchdog().config };
    }
    return client.request('PUT', '/api/watchdog/config', { body });
  },
  async run(): Promise<{ ok: boolean; changed?: string[] }> {
    if (client.isLocal() || client.isDemo()) {
      await wait(400);
      return { ok: true, changed: [] };
    }
    return client.request('POST', '/api/watchdog/run', { body: {}, timeoutMs: 180000 });
  },
  async resetBaseline(): Promise<{ ok: boolean; cleared: number; message: string }> {
    if (client.isLocal() || client.isDemo()) return { ok: true, cleared: 2, message: '已重置 2 个目标基线' };
    return client.request('POST', '/api/watchdog/baseline', { body: {} });
  },
};

export const systemApi = {
  async versions(): Promise<Versions> {
    if (client.isLocal()) {
      const accs = await localEngine.listAccounts();
      return {
        manager: 'Mobile v1.2.0 (独立版 · 双协议+工具调用)',
        upstream_connected: true,
        upstream_accounts: accs.total,
        upstream_dir: 'On-Device Storage',
      };
    }
    if (client.isDemo()) return getDemoVersions();
    return client.request('GET', '/api/system/versions');
  },
  async checkUpdate(force = false): Promise<UpdateCheck> {
    if (client.isLocal() || client.isDemo()) return getDemoUpdateCheck();
    return client.request('GET', '/api/system/check-update', { params: { force } });
  },
  async updateStatus(): Promise<UpdateStatus> {
    if (client.isLocal() || client.isDemo()) return getDemoUpdateStatus();
    return client.request('GET', '/api/system/update-status');
  },
  async startUpdate(target: 'manager' | 'upstream' | 'both'): Promise<{ ok: boolean; message: string }> {
    if (client.isLocal()) return { ok: true, message: '本机独立模式已内置协议引擎，无需更新远程服务端' };
    if (client.isDemo()) return { ok: true, message: `已启动 ${target} 更新任务` };
    return client.request('POST', '/api/system/update', { body: { target, source: 'release' } });
  },
  async changelog(): Promise<Changelog> {
    if (client.isLocal() || client.isDemo()) return getDemoChangelog();
    return client.request('GET', '/api/system/changelog');
  },
};
