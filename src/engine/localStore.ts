/**
 * On-device persistent standalone database & WorkBuddy pool engine.
 * Runs 100% locally on the phone — zero PC or remote server required.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureGet, secureSet } from '@/utils/storage';
import {
  nativeGetPersistentValue,
  nativeSavePersistentValue,
  scheduleNativeDailyCheckin,
} from './nativePrefs';
import type {
  Account,
  AccountRiskEvent,
  AccountsResponse,
  AccountUsageResponse,
  ApiKey,
  ApiToken,
  AuditLog,
  AuditLogPage,
  AuthPollResult,
  AuthStartResult,
  CatalogModel,
  CheckinLog,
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
  ModelCatalog,
  Page,
  PlaygroundModels,
  ProxyRoute,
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
  TaskLog,
  TaskLogResponse,
  UpstreamConfig,
  UpstreamEndpoint,
  UpstreamStatus,
  UsageBreakdown,
  UsageHourPoint,
  UsagePoint,
  UserItem,
} from '@/types/api';
import {
  resolveRealm,
  tencentChat,
  tencentCheckin,
  tencentClaimCompensation,
  tencentFetchCredits,
  tencentFetchModels,
  tencentPollLogin,
  tencentProbeAccount,
  tencentRefreshToken,
  tencentStartLogin,
  type ChatStreamDelta,
  type OpenAiMessageInput,
  type OpenAiToolCall,
  type StoredAccountAuth,
} from './tencent';

const STORAGE_KEY = 'wb_mobile_standalone_db_v1';
const AUTO_KEY_PERSIST_KEY = 'wb_lite_auto_api_key_v1';
const ACCOUNTS_BACKUP_KEY = 'wb_lite_accounts_backup_v1';

export interface DailyCheckinStatus {
  enabled: boolean;
  hour: number;
  lastRunDate: string;
  checkedInCount: number;
  eligibleCount: number;
  lastMessage: string;
}

export interface StandaloneDB {
  accounts: StoredAccountAuth[];
  riskEvents: AccountRiskEvent[];
  keys: ApiKey[];
  redPackets: RedPacket[];
  requestLogs: RequestLog[];
  checkinLogs: CheckinLog[];
  taskLogs: TaskLog[];
  auditLogs: AuditLog[];
  ipLogs: IpAccessLog[];
  ipRules: IpRule[];
  securityConfig: SecurityConfig;
  apiTokens: ApiToken[];
  users: UserItem[];
  upstreams: UpstreamEndpoint[];
  modelMap: Record<string, string>;
  proxyRoutes: ProxyRoute[];
  proxySettings: ProxySettings;
  dailyPlan: DailyPlan;
  refreshPlan: RefreshPlan;
  upstreamConfig: UpstreamConfig;
  tapEnabled: boolean;
  tapSessions: TapSessionDetail[];
  tapTurns: Record<string, TapTurn>;
  cachedCatalog: Partial<Record<Realm, { at: number; models: CatalogModel[]; via: string }>>;
  nextId: number;
}

const nowSec = () => Math.floor(Date.now() / 1000);
const todayStr = (offsetDays = 0) => {
  const d = new Date(Date.now() - offsetDays * 86400 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const FALLBACK_CATALOG_MODELS: CatalogModel[] = [
  {
    id: 'claude-4-sonnet',
    name: 'Claude 4 Sonnet',
    context_length: 200_000,
    max_output_tokens: 64_000,
    efforts: ['low', 'medium', 'high', 'max'],
    description: '编程与复杂 Agent 任务首选（扫码添加账号后可拉取实时目录）',
    credits: 'x1.0',
    vendor: 'anthropic',
    is_default: true,
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'medium',
    supports_images: true,
    series: 'Claude',
  },
  {
    id: 'deepseek-v3.2',
    name: 'DeepSeek V3.2',
    context_length: 128_000,
    max_output_tokens: 16_000,
    efforts: ['low', 'high'],
    description: '高性价比中文与代码模型',
    credits: 'x0.15',
    vendor: 'deepseek',
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'low',
    supports_images: false,
    series: 'DeepSeek',
  },
  {
    id: 'glm-5.2',
    name: 'GLM-5.2',
    context_length: 128_000,
    max_output_tokens: 16_000,
    efforts: ['high', 'xhigh'],
    description: '智谱新一代多模态编码模型',
    credits: 'x0.1',
    vendor: 'zhipu',
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'high',
    supports_images: true,
    series: '智谱 GLM',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek R1',
    context_length: 128_000,
    max_output_tokens: 32_000,
    efforts: ['high', 'max'],
    description: '深度思考推理模型',
    credits: 'x0.25',
    vendor: 'deepseek',
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'high',
    supports_images: false,
    series: 'DeepSeek',
  },
];

function createEmptyDB(): StandaloneDB {
  return {
    accounts: [],
    riskEvents: [],
    keys: [],
    redPackets: [],
    requestLogs: [],
    checkinLogs: [],
    taskLogs: [],
    auditLogs: [],
    ipLogs: [],
    ipRules: [],
    securityConfig: { enabled: false, mode: 'blacklist' },
    apiTokens: [],
    users: [{ username: '本机管理员', role: 'admin' }],
    upstreams: [
      {
        id: null,
        name: '本机直连号池',
        base_url: 'direct://tencent-codebuddy',
        has_key: true,
        api_key_masked: 'on-device',
        note: '手机直连腾讯 CodeBuddy / WorkBuddy 接口（脱离电脑运行）',
        enabled: true,
        is_default: true,
        auth_dir: 'AsyncStorage://accounts',
        container: '',
        bound_keys: 0,
      },
    ],
    modelMap: {
      'gpt-4o': 'claude-4-sonnet',
    },
    proxyRoutes: [],
    proxySettings: {
      http_proxy: '',
      update_proxy: '',
      http_configured: false,
      update_configured: false,
      env_http_proxy: '',
      env_update_proxy: '',
      effective: '',
      source: 'none',
      probe_url: 'https://www.codebuddy.cn',
      global_proxy_enabled: false,
    },
    dailyPlan: {
      checkin: { enabled: true, hour: 8, last_run: '' },
      compensation: { enabled: true, hour: 10, last_run: '' },
      claim: { enabled: false, hour: 21, last_run: '' },
      full: { enabled: false, hour: 22, last_run: '' },
    },
    refreshPlan: {
      enabled: true,
      interval_days: 5,
      hour: 4,
      last_run: 0,
      next_run: null,
    },
    upstreamConfig: {
      available: true,
      config_path: 'On-Device Local Engine',
      listen: 'Standalone Mobile',
      reasoning_as_content: true,
      schedule: { checkin_enabled: true, keepalive_enabled: true, travel_enabled: false, activity_enabled: false },
      pool: { max_in_flight: 4, max_in_flight_global: 3 },
      cooldown: { soft_rate_max: 600 },
      admin: { enabled: true },
      global: { enabled: true },
    },
    tapEnabled: false,
    tapSessions: [],
    tapTurns: {},
    cachedCatalog: {},
    nextId: 100,
  };
}

class LocalStandaloneEngine {
  private db: StandaloneDB | null = null;
  private initPromise: Promise<StandaloneDB> | null = null;
  private autoCheckinPromise: Promise<{
    ran: boolean;
    succeeded: number;
    already: number;
    skipped: number;
    message: string;
  }> | null = null;
  private lastCheckinMessage = '';

  private trimForLowPower(db: StandaloneDB): void {
    db.tapEnabled = false;
    if (db.tapSessions.length > 0) db.tapSessions = [];
    if (Object.keys(db.tapTurns).length > 0) db.tapTurns = {};
    if (db.requestLogs.length > 30) db.requestLogs.length = 30;
    if (db.checkinLogs.length > 30) db.checkinLogs.length = 30;
    if (db.auditLogs.length > 20) db.auditLogs.length = 20;
    if (db.taskLogs.length > 30) db.taskLogs.length = 30;
  }

  private generateRawAutoKey(): string {
    const chars = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < 24; i += 1) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return `wbk_auto_${out}`;
  }

  private async persistAutoKeyToAllStores(key: ApiKey): Promise<void> {
    const payload = JSON.stringify(key);
    await Promise.all([
      nativeSavePersistentValue(AUTO_KEY_PERSIST_KEY, payload).catch(() => false),
      secureSet(AUTO_KEY_PERSIST_KEY, payload).catch(() => {}),
      AsyncStorage.setItem(AUTO_KEY_PERSIST_KEY, payload).catch(() => {}),
    ]);
  }

  private async readAutoKeyFromBackupStores(): Promise<ApiKey | null> {
    const sources: (() => Promise<string | null>)[] = [
      () => nativeGetPersistentValue(AUTO_KEY_PERSIST_KEY),
      () => secureGet(AUTO_KEY_PERSIST_KEY),
      () => AsyncStorage.getItem(AUTO_KEY_PERSIST_KEY),
    ];
    for (const read of sources) {
      try {
        const raw = await read();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<ApiKey>;
        if (parsed && typeof parsed.key === 'string' && parsed.key.trim().length > 0) {
          return {
            id: typeof parsed.id === 'number' ? parsed.id : 1,
            name: parsed.name || '默认自动密钥',
            prefix: parsed.prefix || parsed.key.slice(0, 14),
            enabled: parsed.enabled ?? true,
            expires_at: null,
            max_ips: parsed.max_ips ?? 0,
            ip_allowlist: Array.isArray(parsed.ip_allowlist) ? parsed.ip_allowlist : [],
            models: Array.isArray(parsed.models) ? parsed.models : [],
            realm: parsed.realm ?? '',
            quota: null,
            used_tokens: parsed.used_tokens ?? 0,
            quota_credit: 0,
            used_credit: parsed.used_credit ?? 0,
            daily_quota: 0,
            daily_used_tokens: parsed.daily_used_tokens ?? 0,
            upstream_id: null,
            packet_id: null,
            created_at: parsed.created_at ?? nowSec(),
            last_used_at: parsed.last_used_at ?? null,
            key: parsed.key.trim(),
          };
        }
      } catch {
        // try next backup store
      }
    }
    return null;
  }

  private async restoreAccountsFromBackupIfEmpty(db: StandaloneDB): Promise<void> {
    if (db.accounts.length > 0) return;
    const sources: (() => Promise<string | null>)[] = [
      () => nativeGetPersistentValue(ACCOUNTS_BACKUP_KEY),
      () => AsyncStorage.getItem(ACCOUNTS_BACKUP_KEY),
    ];
    for (const read of sources) {
      try {
        const raw = await read();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          db.accounts = parsed as StoredAccountAuth[];
          return;
        }
      } catch {
        // try next backup store
      }
    }
  }

  async ensureLoaded(): Promise<StandaloneDB> {
    if (this.db) return this.db;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        try {
          const raw = await AsyncStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<StandaloneDB>;
            this.db = { ...createEmptyDB(), ...parsed };
          } else {
            this.db = createEmptyDB();
          }
        } catch {
          this.db = createEmptyDB();
        }
        await this.restoreAccountsFromBackupIfEmpty(this.db);
        this.trimForLowPower(this.db);
        return this.db;
      })();
    }
    return this.initPromise;
  }

  private async persist(): Promise<void> {
    if (!this.db) return;
    this.trimForLowPower(this.db);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.db));
    } catch {
      // ignore quota error
    }
    try {
      const accountsJson = JSON.stringify(this.db.accounts);
      await Promise.all([
        nativeSavePersistentValue(ACCOUNTS_BACKUP_KEY, accountsJson).catch(() => false),
        AsyncStorage.setItem(ACCOUNTS_BACKUP_KEY, accountsJson).catch(() => {}),
      ]);
    } catch {
      // ignore backup error
    }
  }

  private allocId(db: StandaloneDB): number {
    db.nextId = (db.nextId || 100) + 1;
    return db.nextId;
  }

  private addAudit(db: StandaloneDB, action: string, target: string, detail: string) {
    db.auditLogs.unshift({
      id: this.allocId(db),
      ts: nowSec(),
      actor: '本机管理员',
      action,
      target,
      detail,
      ip: '127.0.0.1 (本机)',
    });
    if (db.auditLogs.length > 20) db.auditLogs.length = 20;
  }

  private toPublicAccount(a: StoredAccountAuth): Account {
    const now = nowSec();
    const remain = Math.max(0, (a.expires_at || 0) - now);
    const isExpired = remain <= 0;
    const coolRemain = a.cooling_until && a.cooling_until > now ? a.cooling_until - now : null;
    const cooling = coolRemain != null && coolRemain > 0;
    const healthy = !isExpired && !a.disabled && !a.manual_disabled && !a.needs_relogin && !cooling;

    // Check if checkin_today is from today
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const checkinToday = a.checkin_today && a.checkin_today * 1000 >= startOfToday.getTime() ? a.checkin_today : null;

    return {
      file: a.file,
      uid: a.uid,
      nickname: a.nickname || a.uid.slice(0, 8),
      enterprise_id: a.enterprise_id || '',
      expires_at: a.expires_at,
      ttl_seconds: a.ttl_seconds ?? 86400 * 30,
      issued_at: a.issued_at ?? a.added_at,
      added_at: a.added_at,
      is_expired: isExpired,
      remain_seconds: remain,
      credits: a.needs_relogin ? null : (a.credits ?? null),
      healthy,
      disabled: !!a.disabled,
      disabled_reason: a.disabled_reason || null,
      in_flight: 0,
      cooling,
      cool_remaining_sec: coolRemain,
      note: a.note || '',
      checkin_today: checkinToday,
      success_count: a.success_count || 0,
      err_total: a.err_total || 0,
      last_used: a.last_used ?? null,
      source: 'file',
      in_pool: true,
      needs_relogin: !!a.needs_relogin,
      manual_disabled: !!a.manual_disabled,
      disabled_by_panel: !!a.manual_disabled,
      realm: a.realm || 'cn',
      checkin_supported: (a.realm || 'cn') !== 'global',
      domain: a.domain || '',
      weight: a.weight || 1,
      proxy: a.proxy || '',
      skip_tasks: !!a.skip_tasks,
    };
  }

  /* ── Import / Export standard workbuddy-*.json ── */
  async importAccountsJson(rawText: string): Promise<{ imported: number; updated: number; errors: string[] }> {
    const db = await this.ensureLoaded();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('JSON 格式无效，请粘贴标准的 workbuddy-*.json 或导出备份内容');
    }

    const candidates: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { accounts?: unknown[] }).accounts)
        ? (parsed as { accounts: unknown[] }).accounts
        : [parsed];

    let imported = 0;
    let updated = 0;
    const errors: string[] = [];

    for (const item of candidates) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const acct = (obj.account && typeof obj.account === 'object' ? obj.account : obj) as Record<string, unknown>;
      const auth = (obj.auth && typeof obj.auth === 'object' ? obj.auth : obj) as Record<string, unknown>;

      const uid = String(acct.uid || obj.uid || '').trim();
      const accessToken = String(auth.accessToken || auth.access_token || '').trim();
      if (!uid || !accessToken) {
        errors.push('跳过一条缺少 uid 或 accessToken 的记录');
        continue;
      }

      const domain = String(auth.domain || '');
      const realm = resolveRealm(String(auth.realm || ''), domain);
      const expiresAt = Number(auth.expiresAt || auth.expires_at || nowSec() + 86400 * 30);
      const record: StoredAccountAuth = {
        file: `workbuddy-${uid}.json`,
        uid,
        nickname: String(acct.nickname || uid.slice(0, 8)),
        enterprise_id: String(acct.enterpriseId || acct.enterprise_id || ''),
        access_token: accessToken,
        refresh_token: String(auth.refreshToken || auth.refresh_token || ''),
        expires_at: expiresAt,
        domain,
        realm,
        device_token: obj.device_token ? String(obj.device_token) : undefined,
        proxy: obj.proxy ? String(obj.proxy) : '',
        weight: typeof obj.weight === 'number' && obj.weight > 0 ? obj.weight : 1,
        skip_tasks: obj.skip_tasks === true,
        note: typeof obj.note === 'string' ? obj.note : '',
        added_at: nowSec(),
        credits: typeof obj.credits === 'number' ? obj.credits : null,
        success_count: 0,
        err_total: 0,
      };

      const idx = db.accounts.findIndex((a) => a.uid === uid);
      if (idx >= 0) {
        db.accounts[idx] = { ...db.accounts[idx], ...record, needs_relogin: false, disabled: false };
        updated += 1;
      } else {
        db.accounts.unshift(record);
        imported += 1;
      }
    }

    if (imported + updated > 0) {
      this.addAudit(db, 'import_accounts', `${imported + updated} 账号`, `新增 ${imported}，更新 ${updated}`);
      await this.persist();
    }
    return { imported, updated, errors };
  }

  async exportAccountsJson(): Promise<string> {
    const db = await this.ensureLoaded();
    const list = db.accounts.map((a) => ({
      account: {
        uid: a.uid,
        enterpriseId: a.enterprise_id,
        nickname: a.nickname,
      },
      auth: {
        accessToken: a.access_token,
        refreshToken: a.refresh_token,
        expiresAt: a.expires_at,
        domain: a.domain,
        realm: a.realm,
      },
      ...(a.device_token ? { device_token: a.device_token } : {}),
      ...(a.proxy ? { proxy: a.proxy } : {}),
      ...(a.weight && a.weight !== 1 ? { weight: a.weight } : {}),
      ...(a.skip_tasks ? { skip_tasks: true } : {}),
      ...(a.note ? { note: a.note } : {}),
    }));
    return JSON.stringify(list, null, 2);
  }

  async clearAllLocalData(): Promise<void> {
    this.db = createEmptyDB();
    await this.persist();
  }

  /* ── Upstream Status ── */
  async getUpstreamStatus(): Promise<UpstreamStatus> {
    const db = await this.ensureLoaded();
    const list = db.accounts.map((a) => this.toPublicAccount(a));
    const count = (arr: Account[]) => ({
      total: arr.length,
      healthy: arr.filter((a) => a.healthy).length,
      cooling: arr.filter((a) => a.cooling).length,
      disabled: arr.filter((a) => a.disabled || a.manual_disabled || a.needs_relogin).length,
      in_flight_full: 0,
    });
    const cn = list.filter((a) => (a.realm ?? 'cn') === 'cn');
    const gl = list.filter((a) => a.realm === 'global');
    return {
      connected: true,
      ...count(list),
      realm_totals: { cn: count(cn), global: count(gl) },
      redis_mode: 'on-device',
      sticky_sessions: 0,
    };
  }

  /* ── Accounts CRUD & Tencent Live Operations ── */
  async listAccounts(): Promise<AccountsResponse> {
    const db = await this.ensureLoaded();
    return {
      total: db.accounts.length,
      accounts: db.accounts.map((a) => this.toPublicAccount(a)),
      pool_synced: db.accounts.length,
      pool_available: true,
      upstream: { id: null, name: '本机直连号池', is_default: true },
      auth_dir: 'On-Device Storage',
      manageable: true,
    };
  }

  async startQr(realm: Realm = 'cn', uid?: string): Promise<AuthStartResult> {
    const db = await this.ensureLoaded();
    const res = await tencentStartLogin(realm, uid);
    const targetAcc = uid ? db.accounts.find((a) => a.uid === uid) : undefined;
    return {
      state: res.state,
      authUrl: res.authUrl,
      realm: res.realm,
      target: targetAcc
        ? {
            uid: targetAcc.uid,
            nickname: targetAcc.nickname,
            realm: targetAcc.realm,
            file: targetAcc.file,
            panel_disabled: !!targetAcc.manual_disabled,
          }
        : undefined,
    };
  }

  async pollQr(state: string, realm?: Realm): Promise<AuthPollResult> {
    const db = await this.ensureLoaded();
    const res = await tencentPollLogin(state, realm);
    if (res.status !== 'ready') return res;

    if (res.targetUid && res.uid !== res.targetUid) {
      const exp = db.accounts.find((a) => a.uid === res.targetUid);
      return {
        status: 'account_mismatch',
        expected_uid: res.targetUid,
        expected_name: exp?.nickname || res.targetUid,
      };
    }

    const idx = db.accounts.findIndex((a) => a.uid === res.uid);
    const updated = idx >= 0;
    const baseRec: StoredAccountAuth = {
      file: updated ? db.accounts[idx].file : `workbuddy-${res.uid}.json`,
      uid: res.uid,
      nickname: res.nickname || res.uid.slice(0, 8),
      enterprise_id: res.enterprise_id,
      access_token: res.access_token,
      refresh_token: res.refresh_token,
      expires_at: res.expires_at,
      ttl_seconds: Math.max(3600, res.expires_at - nowSec()),
      issued_at: nowSec(),
      domain: res.domain,
      realm: res.realm,
      added_at: updated ? db.accounts[idx].added_at : nowSec(),
      note: updated ? db.accounts[idx].note : '',
      weight: updated ? db.accounts[idx].weight : 1,
      proxy: updated ? db.accounts[idx].proxy : '',
      skip_tasks: updated ? db.accounts[idx].skip_tasks : false,
      success_count: updated ? db.accounts[idx].success_count : 0,
      err_total: updated ? db.accounts[idx].err_total : 0,
      credits: updated ? db.accounts[idx].credits : null,
      needs_relogin: false,
      disabled: false,
      disabled_reason: '',
    };

    if (updated) db.accounts[idx] = baseRec;
    else db.accounts.unshift(baseRec);

    this.addAudit(db, updated ? 'relogin_account' : 'add_account', baseRec.nickname, `UID ${baseRec.uid.slice(0, 8)} (${baseRec.realm})`);
    await this.persist();

    // Auto checkin & fetch credits right after login
    if (baseRec.realm === 'cn') {
      tencentCheckin(baseRec).then(async (ck) => {
        if (ck.code === 0 || ck.code === 10001) {
          baseRec.checkin_today = nowSec();
          await this.persist();
        }
      }).catch(() => {});
    }
    tencentFetchCredits(baseRec).then(async (cr) => {
      if (cr.ok) {
        baseRec.credits = cr.credits;
        baseRec.expiries = cr.expiries;
        await this.persist();
      }
    }).catch(() => {});

    return {
      status: 'success',
      uid: baseRec.uid,
      nickname: baseRec.nickname,
      updated,
      realm: baseRec.realm,
    };
  }

  private findAccount(db: StandaloneDB, file: string): StoredAccountAuth {
    const acc = db.accounts.find((a) => a.file === file || a.uid === file);
    if (!acc) throw new Error(`未找到账号 ${file}`);
    return acc;
  }

  async checkinAccount(file: string): Promise<{ code: number; message: string; already?: boolean; credits?: number | null }> {
    const db = await this.ensureLoaded();
    const acc = this.findAccount(db, file);
    const res = await tencentCheckin(acc);
    const ok = res.code === 0 || res.code === 10001;
    if (ok) acc.checkin_today = nowSec();

    db.checkinLogs.unshift({
      id: this.allocId(db),
      ts: nowSec(),
      uid: acc.uid,
      nickname: acc.nickname,
      source: 'manual',
      kind: 'checkin',
      success: ok,
      code: res.code,
      message: res.message,
      auto: false,
    });
    if (db.checkinLogs.length > 30) db.checkinLogs.length = 30;

    if (res.code === 0) {
      const cr = await tencentFetchCredits(acc);
      if (cr.ok) {
        const delta = acc.credits != null && cr.credits != null ? cr.credits - acc.credits : 0;
        acc.credits = cr.credits;
        acc.expiries = cr.expiries;
        if (delta > 0) {
          db.taskLogs.unshift({
            id: this.allocId(db),
            ts: nowSec(),
            uid: acc.uid,
            nickname: acc.nickname,
            kind: 'checkin',
            level: 'credit',
            credits: delta,
            message: `checkin +${delta}`,
            message_cn: `本机签到到账 +${delta} 积分`,
          });
        }
      }
    }
    await this.persist();
    return { ...res, credits: acc.credits };
  }

  async checkinAll(): Promise<{ total: number; succeeded: number; already: number; skipped: number; skip_tasks: number }> {
    const db = await this.ensureLoaded();
    let total = 0;
    let succeeded = 0;
    let already = 0;
    let skipped = 0;
    let skip_tasks = 0;

    for (const acc of db.accounts) {
      if (acc.realm === 'global') {
        skipped += 1;
        continue;
      }
      if (acc.skip_tasks || acc.manual_disabled || acc.needs_relogin) {
        skip_tasks += 1;
        continue;
      }
      const res = await tencentCheckin(acc);
      if (res.already) {
        already += 1;
        acc.checkin_today = nowSec();
      } else {
        total += 1;
        if (res.code === 0) {
          succeeded += 1;
          acc.checkin_today = nowSec();
        }
      }
      db.checkinLogs.unshift({
        id: this.allocId(db),
        ts: nowSec(),
        uid: acc.uid,
        nickname: acc.nickname,
        source: 'manual-batch',
        kind: 'checkin',
        success: res.code === 0 || res.code === 10001,
        code: res.code,
        message: res.message,
        auto: false,
      });
    }
    await this.persist();
    return { total, succeeded, already, skipped, skip_tasks };
  }

  async refreshCredits(file?: string): Promise<{
    total: number;
    succeeded: number;
    credits: Record<string, number | null>;
    meta: Record<string, CreditsMeta>;
    failed: string[];
  }> {
    const db = await this.ensureLoaded();
    const targets = file ? [this.findAccount(db, file)] : db.accounts;
    const credits: Record<string, number | null> = {};
    const meta: Record<string, CreditsMeta> = {};
    const failed: string[] = [];
    let succeeded = 0;

    for (const acc of targets) {
      const r = await tencentFetchCredits(acc);
      if (r.ok) {
        succeeded += 1;
        const prev = acc.credits;
        acc.credits = r.credits;
        acc.expiries = r.expiries;
        acc.needs_relogin = false;
        credits[acc.uid] = r.credits;
        meta[acc.uid] = { cached: false, cache_age: 0, message: r.message, expiries: r.expiries };
        if (prev != null && r.credits != null && r.credits > prev) {
          const delta = Number((r.credits - prev).toFixed(2));
          db.taskLogs.unshift({
            id: this.allocId(db),
            ts: nowSec(),
            uid: acc.uid,
            nickname: acc.nickname,
            kind: 'credit',
            level: 'credit',
            credits: delta,
            message: `balance +${delta}`,
            message_cn: `积分余额增加 +${delta}（${prev} → ${r.credits}）`,
          });
        }
      } else {
        failed.push(acc.nickname);
        if (r.message.includes('code=401')) {
          acc.needs_relogin = true;
          this.recordRisk(db, acc, 'billing_credits', 401, r.message);
        }
        credits[acc.uid] = null;
        meta[acc.uid] = { cached: false, cache_age: 0, message: r.message };
      }
    }
    await this.persist();
    return { total: targets.length, succeeded, credits, meta, failed };
  }

  async testAccount(file: string): Promise<{ ok: boolean; message: string }> {
    const db = await this.ensureLoaded();
    const acc = this.findAccount(db, file);
    const res = await tencentProbeAccount(acc);
    if (res.ok) acc.success_count += 1;
    else acc.err_total += 1;
    await this.persist();
    return res;
  }

  async refreshToken(file: string): Promise<{ ok: boolean; message: string }> {
    const db = await this.ensureLoaded();
    const acc = this.findAccount(db, file);
    const res = await tencentRefreshToken(acc);
    if (res.ok && res.patch) {
      Object.assign(acc, res.patch);
      db.checkinLogs.unshift({
        id: this.allocId(db),
        ts: nowSec(),
        uid: acc.uid,
        nickname: acc.nickname,
        source: 'manual',
        kind: 'keepalive',
        success: true,
        code: 0,
        message: res.message,
      });
    }
    await this.persist();
    return { ok: res.ok, message: res.message };
  }

  async refreshAllTokens(): Promise<{ total: number; succeeded: number; failed: string[] }> {
    const db = await this.ensureLoaded();
    let succeeded = 0;
    const failed: string[] = [];
    for (const acc of db.accounts) {
      const r = await tencentRefreshToken(acc);
      if (r.ok && r.patch) {
        Object.assign(acc, r.patch);
        succeeded += 1;
      } else {
        failed.push(acc.nickname);
      }
    }
    await this.persist();
    return { total: db.accounts.length, succeeded, failed };
  }

  async mutateAccount(file: string, fn: (acc: StoredAccountAuth) => string): Promise<{ ok: boolean; message: string }> {
    const db = await this.ensureLoaded();
    const acc = this.findAccount(db, file);
    const msg = fn(acc);
    await this.persist();
    return { ok: true, message: msg };
  }

  async removeAccount(file: string): Promise<{ success: boolean }> {
    const db = await this.ensureLoaded();
    const acc = db.accounts.find((a) => a.file === file);
    db.accounts = db.accounts.filter((a) => a.file !== file);
    if (acc) this.addAudit(db, 'delete_account', acc.nickname, `删除本地账号 ${acc.file}`);
    await this.persist();
    return { success: true };
  }

  private recordRisk(db: StandaloneDB, acc: StoredAccountAuth, op: string, status: number, detail: string) {
    const id = `risk_${acc.uid}_${op}`;
    const existing = db.riskEvents.find((e) => e.id === id);
    if (existing) {
      existing.failures += 1;
      existing.ts = nowSec();
      existing.acknowledged = false;
      existing.detail_cn = detail;
    } else {
      db.riskEvents.unshift({
        id,
        uid: acc.uid,
        nickname: acc.nickname,
        group: '本机直连号池',
        realm: acc.realm,
        operation: op,
        http_status: status,
        ts: nowSec(),
        historical: false,
        acknowledged: false,
        paused: false,
        action_error: '',
        pause_until: 0,
        needs_review: true,
        failures: 1,
        detail_cn: detail,
        severity: status === 401 ? 'critical' : 'warning',
      });
    }
  }

  async listRisks(realm: string): Promise<{ items: AccountRiskEvent[]; total: number }> {
    const db = await this.ensureLoaded();
    const items = db.riskEvents.filter((e) => !e.acknowledged && e.realm === realm);
    return { items, total: items.length };
  }

  async ackRisk(id: string): Promise<{ ok: boolean }> {
    const db = await this.ensureLoaded();
    const ev = db.riskEvents.find((e) => e.id === id);
    if (ev) ev.acknowledged = true;
    await this.persist();
    return { ok: true };
  }

  /* ── Models Catalog & Direct On-Device AI Chat ── */
  async getCatalog(realm: Realm, force = false): Promise<ModelCatalog> {
    const db = await this.ensureLoaded();
    const cached = db.cachedCatalog[realm];
    const age = cached ? Math.max(0, nowSec() - cached.at) : 0;
    if (!force && cached && age < 300 && cached.models.length > 0) {
      return this.buildCatalogResponse(cached.models, 'tencent', `本机直连腾讯目录（已缓存 ${age}s）`, cached.via, true, age);
    }

    const alive = db.accounts
      .filter((a) => (a.realm || 'cn') === realm && !a.manual_disabled && !a.needs_relogin && a.expires_at > nowSec())
      .sort((a, b) => b.expires_at - a.expires_at);

    for (const acc of alive.slice(0, 3)) {
      const res = await tencentFetchModels(acc);
      if (res.ok && res.models.length > 0) {
        db.cachedCatalog[realm] = { at: nowSec(), models: res.models, via: acc.nickname };
        await this.persist();
        return this.buildCatalogResponse(res.models, 'tencent', '本机直连腾讯实时模型目录', acc.nickname, false, 0);
      }
    }

    return this.buildCatalogResponse(
      FALLBACK_CATALOG_MODELS,
      'upstream',
      alive.length === 0 ? '内置默认目录（请先在「账号池」扫码或导入账号）' : '内置回退目录（直连拉取失败）',
      'builtin',
      false,
      0,
    );
  }

  private buildCatalogResponse(
    models: CatalogModel[],
    source: 'tencent' | 'upstream' | 'none',
    source_label: string,
    via: string,
    cached: boolean,
    cache_age: number,
  ): ModelCatalog {
    return {
      models,
      source,
      source_label,
      via,
      errors: [],
      cached,
      cache_age,
      summary: {
        total: models.length,
        reasoning: models.filter((m) => m.supports_reasoning || m.efforts.length > 0).length,
        large_context: models.filter((m) => m.context_length >= 128_000).length,
        max_context: Math.max(0, ...models.map((m) => m.context_length)),
        series: Array.from(new Set(models.map((m) => m.series))),
        unique_ids: models.length,
      },
    };
  }

  async getPlaygroundModels(realm: Realm): Promise<PlaygroundModels> {
    const cat = await this.getCatalog(realm, false);
    return {
      models: cat.models.map((m) => ({ id: m.id, name: m.name, efforts: m.efforts, series: m.series })),
      source: cat.source,
      source_label: cat.source_label,
    };
  }

  async chatPlayground(body: {
    model: string;
    messages: { role: string; content: string }[];
    reasoning_effort?: string;
    realm: Realm;
  }): Promise<{ content: string; reasoning?: string; usage?: { prompt_tokens?: number; completion_tokens?: number; credit?: number } }> {
    const db = await this.ensureLoaded();
    const mappedModel = db.modelMap[body.model] || body.model;
    const now = nowSec();
    const candidates = db.accounts
      .filter(
        (a) =>
          (a.realm || 'cn') === body.realm &&
          !a.manual_disabled &&
          !a.disabled &&
          !a.needs_relogin &&
          a.expires_at > now &&
          (!a.cooling_until || a.cooling_until <= now),
      )
      .sort((a, b) => (b.weight || 1) - (a.weight || 1) || (a.last_used || 0) - (b.last_used || 0));

    if (candidates.length === 0) {
      throw new Error(
        `本机 ${body.realm === 'cn' ? '国内版' : '国际版'} 账号池暂无可用健康账号，请先前往「账号池」扫码添加或导入账号 JSON`,
      );
    }

    let lastErr = '调用失败';
    for (const acc of candidates.slice(0, 3)) {
      const res = await tencentChat(acc, {
        model: mappedModel,
        messages: body.messages,
        reasoning_effort: body.reasoning_effort,
      });

      acc.last_used = nowSec();
      const logId = this.allocId(db);
      db.requestLogs.unshift({
        id: logId,
        ts: nowSec(),
        key_id: null,
        key_name: '手机演练场',
        ip: '127.0.0.1',
        model: body.model,
        mapped_model: mappedModel,
        effort: body.reasoning_effort || null,
        channel: 'mobile',
        status: res.status,
        prompt_tokens: res.usage.prompt_tokens,
        completion_tokens: res.usage.completion_tokens,
        cost: null,
        latency_ms: res.latencyMs,
        first_token_ms: Math.min(res.latencyMs, Math.round(res.latencyMs * 0.25)),
        first_frame_ms: Math.min(res.latencyMs, Math.round(res.latencyMs * 0.15)),
        cache_hit_tokens: res.usage.cache_hit_tokens ?? null,
        cache_miss_tokens: res.usage.cache_hit_tokens != null ? Math.max(0, res.usage.prompt_tokens - res.usage.cache_hit_tokens) : null,
        cache_write_tokens: 0,
        ua: 'WorkBuddy-Mobile/1.0',
        error: res.ok ? null : res.error || null,
        stream: true,
        credit: res.usage.credit ?? null,
        account: `${acc.nickname}(${acc.uid.slice(0, 8)})`,
      });
      if (db.requestLogs.length > 30) db.requestLogs.length = 30;

      if (res.ok) {
        acc.success_count += 1;
        if (db.tapEnabled) {
          this.recordLocalTrace(db, body, mappedModel, res);
        }
        await this.persist();
        return {
          content: res.content,
          reasoning: res.reasoning || undefined,
          usage: res.usage,
        };
      }

      acc.err_total += 1;
      lastErr = res.error || `HTTP ${res.status}`;
      if (res.status === 429) {
        acc.cooling_until = nowSec() + 300;
      } else if (res.status === 401) {
        acc.needs_relogin = true;
        this.recordRisk(db, acc, 'chat', 401, lastErr);
      }
      await this.persist();
    }

    throw new Error(lastErr);
  }

  private recordLocalTrace(
    db: StandaloneDB,
    req: {
      model: string;
      messages: { role: string; content: string }[];
      reasoning_effort?: string;
      tools?: unknown[];
      protocol?: 'chat' | 'messages';
    },
    mappedModel: string,
    res: Awaited<ReturnType<typeof tencentChat>>,
  ) {
    const firstUser = req.messages.find((m) => m.role === 'user')?.content?.slice(0, 40) || 'chat';
    const fp = `local_${firstUser}`;
    const proto = req.protocol || 'chat';
    const toolNames = Array.isArray(req.tools)
      ? req.tools
          .map((t) => {
            if (!t || typeof t !== 'object') return '';
            const obj = t as Record<string, unknown>;
            const fn = obj.function as Record<string, unknown> | undefined;
            return String(fn?.name || obj.name || '');
          })
          .filter(Boolean)
      : [];
    const reconTools = (res.toolCalls || []).map((tc) => ({
      id: tc.id,
      name: tc.function.name,
      arguments: tc.function.arguments,
    }));
    let sess = db.tapSessions.find((s) => s.fingerprint === fp);
    if (!sess) {
      sess = {
        id: this.allocId(db),
        fingerprint: fp,
        key_id: null,
        key_name: '手机网关',
        client: 'mobile',
        client_ua: 'WorkBuddy-Mobile/1.2',
        kind: 'main',
        parent_id: null,
        protocol: proto,
        model: mappedModel,
        started_at: nowSec(),
        updated_at: nowSec(),
        turns: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        items: [],
      };
      db.tapSessions.unshift(sess);
      if (db.tapSessions.length > 50) db.tapSessions.length = 50;
    }

    const turnId = this.allocId(db);
    const seq = sess.items.length + 1;
    sess.turns = seq;
    sess.updated_at = nowSec();
    sess.prompt_tokens += res.usage.prompt_tokens;
    sess.completion_tokens += res.usage.completion_tokens;

    const reqStr = JSON.stringify(req);
    const respStr = JSON.stringify({ content: res.content, reasoning: res.reasoning, tool_calls: reconTools });
    sess.items.push({
      id: turnId,
      seq,
      ts: nowSec(),
      status: res.status,
      stream: true,
      latency_ms: res.latencyMs,
      first_token_ms: res.firstTokenMs ?? Math.round(res.latencyMs * 0.25),
      model: req.model,
      mapped_model: mappedModel,
      prompt_tokens: res.usage.prompt_tokens,
      completion_tokens: res.usage.completion_tokens,
      cache_hit_tokens: res.usage.cache_hit_tokens ?? null,
      cache_miss_tokens: null,
      cost: null,
      error: res.error || null,
      truncated: false,
      protocol: proto,
      request_bytes: reqStr.length,
      response_bytes: respStr.length,
    });

    db.tapTurns[String(turnId)] = {
      id: turnId,
      session_id: sess.id,
      seq,
      ts: nowSec(),
      status: res.status,
      stream: true,
      latency_ms: res.latencyMs,
      first_token_ms: res.firstTokenMs ?? Math.round(res.latencyMs * 0.25),
      model: req.model,
      mapped_model: mappedModel,
      prompt_tokens: res.usage.prompt_tokens,
      completion_tokens: res.usage.completion_tokens,
      cache_hit_tokens: res.usage.cache_hit_tokens ?? null,
      cache_miss_tokens: null,
      cost: null,
      error: res.error || null,
      truncated: false,
      protocol: proto,
      path: proto === 'messages' ? '/v1/messages' : '/v2/chat/completions',
      request_ok: true,
      request_raw: null,
      request: { body: req, upstream_body: res.upstreamBody },
      response: { content: res.content, reasoning: res.reasoning, tool_calls: reconTools, usage: res.usage },
      response_ok: true,
      response_raw: null,
      recon: { text: res.content, reasoning: res.reasoning, tool_calls: reconTools, finish: res.finishReason || 'stop' },
      usage: res.usage as Record<string, unknown>,
      summary: {
        messages: req.messages.length,
        roles: { user: req.messages.filter((m) => m.role === 'user').length },
        tools: toolNames.length,
        system_chars: 0,
        tool_names: toolNames,
      },
      upstream_response: res.usage,
      upstream_response_ok: true,
      upstream_recon: { text: res.content, reasoning: res.reasoning, tool_calls: reconTools },
      client_response: { content: res.content, tool_calls: reconTools },
      client_response_ok: true,
      client_response_raw: null,
      client_recon: null,
      passthrough: req.model === mappedModel,
      client_protocol: proto,
      trace_id: res.traceId,
    };
  }

  /* ── Local Stats, Logs, Traces Aggregation ── */
  async getStatsSummary(): Promise<StatsSummary> {
    const db = await this.ensureLoaded();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayTs = Math.floor(todayStart.getTime() / 1000);
    const weekTs = todayTs - 6 * 86400;

    const sumLogs = (list: RequestLog[]) => ({
      reqs: list.filter((l) => l.status >= 200 && l.status < 300).length,
      tokens: list.reduce((s, l) => s + l.prompt_tokens + l.completion_tokens, 0),
      credit: Number(list.reduce((s, l) => s + (l.credit ?? 0), 0).toFixed(2)),
      f4: list.filter((l) => l.status >= 400 && l.status < 500).length,
      f5: list.filter((l) => l.status >= 500).length,
    });

    const today = sumLogs(db.requestLogs.filter((l) => l.ts >= todayTs));
    const week = sumLogs(db.requestLogs.filter((l) => l.ts >= weekTs));
    const all = sumLogs(db.requestLogs);

    const modelCounts: Record<string, number> = {};
    db.requestLogs.forEach((l) => {
      const m = l.mapped_model || l.model;
      if (m) modelCounts[m] = (modelCounts[m] || 0) + 1;
    });
    const topModel = Object.entries(modelCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    return {
      today_requests: today.reqs,
      today_tokens: today.tokens,
      today_credit: today.credit,
      week_credit: week.credit,
      total_credit: all.credit,
      today_cost: null,
      week_cost: null,
      total_cost: null,
      today_unpriced: today.reqs,
      week_unpriced: week.reqs,
      total_unpriced: all.reqs,
      cost_currency: 'CNY',
      week_requests: week.reqs,
      week_tokens: week.tokens,
      total_requests: all.reqs,
      total_tokens: all.tokens,
      active_keys: db.keys.filter((k) => k.enabled).length,
      top_model: topModel,
      usage_health: { ok: true, detail: '本机统计正常', logs_today: today.reqs },
      failures: { today_4xx: today.f4, today_5xx: today.f5, week_4xx: week.f4, week_5xx: week.f5 },
    };
  }

  async getStatsRealtime(): Promise<StatsRealtime> {
    const db = await this.ensureLoaded();
    const now = nowSec();
    const last60 = db.requestLogs.filter((l) => l.ts >= now - 60).length;
    const buckets = Array.from({ length: 12 }, (_, idx) => {
      const start = now - (12 - idx) * 15;
      const end = start + 15;
      return db.requestLogs.filter((l) => l.ts >= start && l.ts < end).length;
    });
    const healthy = db.accounts.filter((a) => this.toPublicAccount(a).healthy).length;
    return {
      available: true,
      client_inflight: 0,
      days: 1,
      updated_at: now,
      rpm_60: last60,
      rpm_5m: Number((db.requestLogs.filter((l) => l.ts >= now - 300).length / 5).toFixed(1)),
      rpm_3m: Number((db.requestLogs.filter((l) => l.ts >= now - 180).length / 3).toFixed(1)),
      peaks: { concurrency: 1, rpm: Math.max(last60, ...buckets), samples: db.requestLogs.length },
      series: { window: 180, step: 15, start: now - 180, end: now, rpm: buckets, concurrency: buckets.map((v) => Math.min(v, 2)) },
      inflight: 0,
      busy_accounts: 0,
      accounts_total: db.accounts.length,
      capacity: healthy * 4,
      healthy,
      sticky: 0,
    };
  }

  async getStatsDaily(days: number): Promise<UsagePoint[]> {
    const db = await this.ensureLoaded();
    const count = Math.min(Math.max(days, 1), 30);
    const map = new Map<string, UsagePoint>();
    for (let i = count - 1; i >= 0; i--) {
      const d = todayStr(i);
      map.set(d, { day: d, requests: 0, prompt_tokens: 0, completion_tokens: 0, credit: 0, cost: null, unpriced_requests: 0, failed: 0, success: 0 });
    }
    for (const log of db.requestLogs) {
      const dt = new Date(log.ts * 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      const key = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
      const pt = map.get(key);
      if (!pt) continue;
      if (log.status >= 200 && log.status < 300) {
        pt.requests += 1;
        pt.success = (pt.success || 0) + 1;
      } else {
        pt.failed = (pt.failed || 0) + 1;
      }
      pt.prompt_tokens += log.prompt_tokens;
      pt.completion_tokens += log.completion_tokens;
      pt.credit = Number((pt.credit + (log.credit ?? 0)).toFixed(2));
    }
    return Array.from(map.values());
  }

  async getStatsHourly(): Promise<UsageHourPoint[]> {
    const db = await this.ensureLoaded();
    const today = todayStr(0);
    const arr: UsageHourPoint[] = Array.from({ length: 24 }, (_, hour) => ({
      day: today,
      hour,
      requests: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      credit: 0,
      failed: 0,
      success: 0,
    }));
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startTs = Math.floor(start.getTime() / 1000);
    for (const log of db.requestLogs) {
      if (log.ts < startTs) continue;
      const h = new Date(log.ts * 1000).getHours();
      const pt = arr[h];
      if (log.status >= 200 && log.status < 300) pt.requests += 1;
      else pt.failed += 1;
      pt.prompt_tokens += log.prompt_tokens;
      pt.completion_tokens += log.completion_tokens;
      pt.credit = Number((pt.credit + (log.credit ?? 0)).toFixed(2));
    }
    return arr;
  }

  async getCreditsFlow(days: number): Promise<CreditsFlow> {
    const db = await this.ensureLoaded();
    const count = Math.min(Math.max(days, 1), 30);
    const map = new Map<string, { day: string; income: number; expense: number; net: number }>();
    for (let i = count - 1; i >= 0; i--) {
      const d = todayStr(i);
      map.set(d, { day: d, income: 0, expense: 0, net: 0 });
    }
    const fmt = (ts: number) => {
      const dt = new Date(ts * 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    };
    for (const t of db.taskLogs) {
      const pt = map.get(fmt(t.ts));
      if (pt && t.credits > 0) pt.income = Number((pt.income + t.credits).toFixed(2));
    }
    for (const l of db.requestLogs) {
      const pt = map.get(fmt(l.ts));
      if (pt && l.credit) pt.expense = Number((pt.expense + l.credit).toFixed(2));
    }
    const daily = Array.from(map.values()).map((d) => ({ ...d, net: Number((d.income - d.expense).toFixed(2)) }));
    const totalInc = Number(daily.reduce((s, d) => s + d.income, 0).toFixed(2));
    const totalExp = Number(daily.reduce((s, d) => s + d.expense, 0).toFixed(2));
    const todayPt = daily[daily.length - 1] ?? { income: 0, expense: 0, net: 0 };
    return {
      days: count,
      from: todayStr(count - 1),
      to: todayStr(0),
      today: { income: todayPt.income, expense: todayPt.expense, net: todayPt.net },
      week: { income: totalInc, expense: totalExp, net: Number((totalInc - totalExp).toFixed(2)) },
      total: { income: totalInc, expense: totalExp, net: Number((totalInc - totalExp).toFixed(2)) },
      daily,
      granularity: 'day',
    };
  }

  async getByModel(): Promise<UsageBreakdown[]> {
    const db = await this.ensureLoaded();
    const map = new Map<string, UsageBreakdown>();
    for (const l of db.requestLogs) {
      const name = l.mapped_model || l.model || 'unknown';
      const cur = map.get(name) ?? { name, requests: 0, prompt_tokens: 0, completion_tokens: 0, credit: 0, cost: null, unpriced_requests: 0 };
      cur.requests += 1;
      cur.prompt_tokens += l.prompt_tokens;
      cur.completion_tokens += l.completion_tokens;
      cur.credit = Number((cur.credit + (l.credit ?? 0)).toFixed(2));
      map.set(name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.requests - a.requests);
  }

  async getByKey(): Promise<UsageBreakdown[]> {
    const db = await this.ensureLoaded();
    const map = new Map<string, UsageBreakdown>();
    for (const l of db.requestLogs) {
      const name = l.key_name || '手机演练场';
      const cur = map.get(name) ?? { name, requests: 0, prompt_tokens: 0, completion_tokens: 0, credit: 0, cost: null, unpriced_requests: 0 };
      cur.requests += 1;
      cur.prompt_tokens += l.prompt_tokens;
      cur.completion_tokens += l.completion_tokens;
      cur.credit = Number((cur.credit + (l.credit ?? 0)).toFixed(2));
      map.set(name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.requests - a.requests);
  }

  async getByAccount(): Promise<AccountUsageResponse> {
    const db = await this.ensureLoaded();
    const map = new Map<string, { day: string; account: string; nickname: string; uid8: string; requests: number; tokens: number; credit: number; cost: number | null }>();
    for (const l of db.requestLogs) {
      if (!l.account) continue;
      const cur = map.get(l.account) ?? {
        day: todayStr(0),
        account: l.account,
        nickname: l.account.split('(')[0],
        uid8: l.account.slice(-9, -1),
        requests: 0,
        tokens: 0,
        credit: 0,
        cost: null,
      };
      cur.requests += 1;
      cur.tokens += l.prompt_tokens + l.completion_tokens;
      cur.credit = Number((cur.credit + (l.credit ?? 0)).toFixed(2));
      map.set(l.account, cur);
    }
    const items = Array.from(map.values()).sort((a, b) => b.requests - a.requests);
    return { items, total: items.length, truncated: false, from: todayStr(6), to: todayStr(0) };
  }

  async getLogs(params?: Record<string, unknown>): Promise<Page<RequestLog>> {
    const db = await this.ensureLoaded();
    const q = String(params?.q ?? '').toLowerCase();
    const st = String(params?.status ?? '');
    let items = db.requestLogs;
    if (q) {
      items = items.filter(
        (l) =>
          (l.model || '').toLowerCase().includes(q) ||
          (l.key_name || '').toLowerCase().includes(q) ||
          (l.account || '').toLowerCase().includes(q),
      );
    }
    if (st === '2xx') items = items.filter((l) => l.status >= 200 && l.status < 300);
    if (st === '4xx') items = items.filter((l) => l.status >= 400 && l.status < 500);
    if (st === '5xx') items = items.filter((l) => l.status >= 500);
    return { total: items.length, items: items.slice(0, 100) };
  }

  async clearLogs(): Promise<{ ok: boolean }> {
    const db = await this.ensureLoaded();
    db.requestLogs = [];
    await this.persist();
    return { ok: true };
  }

  /* ── Local Traces ── */
  async getTapConfig(): Promise<TapConfigResponse> {
    const db = await this.ensureLoaded();
    const turns = Object.values(db.tapTurns);
    return {
      config: { enabled: db.tapEnabled, max_body: 524288, retention_days: 7, max_sessions: 50 },
      stats: {
        sessions: db.tapSessions.length,
        turns: turns.length,
        prompt_tokens: turns.reduce((s, t) => s + (t.prompt_tokens || 0), 0),
        completion_tokens: turns.reduce((s, t) => s + (t.completion_tokens || 0), 0),
        first_at: db.tapSessions[db.tapSessions.length - 1]?.started_at ?? null,
        last_at: db.tapSessions[0]?.updated_at ?? null,
      },
    };
  }

  async setTapEnabled(enabled: boolean): Promise<TapConfigResponse> {
    const db = await this.ensureLoaded();
    db.tapEnabled = enabled;
    await this.persist();
    return this.getTapConfig();
  }

  async listTapSessions(): Promise<{ total: number; items: TapSession[] }> {
    const db = await this.ensureLoaded();
    return { total: db.tapSessions.length, items: db.tapSessions };
  }

  async getTapSession(id: number): Promise<TapSessionDetail> {
    const db = await this.ensureLoaded();
    const s = db.tapSessions.find((x) => x.id === id);
    if (!s) throw new Error('未找到轨迹会话');
    return s;
  }

  async getTapTurn(id: number): Promise<TapTurn> {
    const db = await this.ensureLoaded();
    const t = db.tapTurns[String(id)];
    if (!t) throw new Error('未找到轮次详情');
    return t;
  }

  async getTapDiff(beforeId: number, afterId: number): Promise<TapDiff> {
    const db = await this.ensureLoaded();
    const b = db.tapTurns[String(beforeId)];
    const a = db.tapTurns[String(afterId)];
    const bMsgs = ((b?.request?.body as { messages?: { role: string; content: string }[] } | undefined)?.messages) || [];
    const aMsgs = ((a?.request?.body as { messages?: { role: string; content: string }[] } | undefined)?.messages) || [];
    const added = aMsgs.slice(bMsgs.length).map((m, i) => ({
      index: bMsgs.length + i,
      role: m.role,
      preview: String(m.content || '').slice(0, 120),
      chars: String(m.content || '').length,
    }));
    return {
      before: { id: beforeId, seq: b?.seq || 1, ts: b?.ts || 0, model: b?.model || null },
      after: { id: afterId, seq: a?.seq || 2, ts: a?.ts || 0, model: a?.model || null },
      params: [],
      system: { changed: false, before_chars: 0, after_chars: 0, before: '', after: '' },
      messages: { before_total: bMsgs.length, after_total: aMsgs.length, common: bMsgs.length, added, removed: [], changed: [] },
      tools: { added: [], removed: [], changed: [] },
      summary: { params: 0, system: 0, added: added.length, removed: 0, changed: 0, tools: 0 },
    };
  }

  /* ── Local Keys, Red Packets, Tasks, Security, Settings ── */
  async listKeys(): Promise<ApiKey[]> {
    const db = await this.ensureLoaded();
    return db.keys.map((k) => ({ ...k, key: undefined }));
  }

  async createKey(body: Partial<ApiKey>): Promise<ApiKey> {
    const db = await this.ensureLoaded();
    const id = this.allocId(db);
    const rawKey = `wbk_local_${Math.random().toString(16).slice(2, 10)}${Math.random().toString(16).slice(2, 18)}`;
    const item: ApiKey = {
      id,
      name: body.name || `密钥 #${id}`,
      prefix: rawKey.slice(0, 14),
      enabled: body.enabled ?? true,
      expires_at: body.expires_at ?? null,
      max_ips: body.max_ips ?? 0,
      ip_allowlist: body.ip_allowlist ?? [],
      models: body.models ?? [],
      realm: body.realm ?? 'cn',
      quota: body.quota ?? null,
      used_tokens: 0,
      quota_credit: body.quota_credit ?? 0,
      used_credit: 0,
      daily_quota: body.daily_quota ?? 0,
      daily_used_tokens: 0,
      upstream_id: body.upstream_id ?? null,
      packet_id: null,
      created_at: nowSec(),
      last_used_at: null,
      key: rawKey,
    };
    db.keys.unshift(item);
    this.addAudit(db, 'create_key', item.name, `创建本地密钥 ${item.prefix}`);
    await this.persist();
    return item;
  }

  async updateKey(id: number, body: Partial<ApiKey>): Promise<ApiKey> {
    const db = await this.ensureLoaded();
    const k = db.keys.find((x) => x.id === id);
    if (!k) throw new Error('未找到密钥');
    Object.assign(k, body);
    await this.persist();
    return k;
  }

  async removeKey(id: number): Promise<{ ok: boolean }> {
    const db = await this.ensureLoaded();
    db.keys = db.keys.filter((x) => x.id !== id);
    await this.persist();
    return { ok: true };
  }

  async revealKey(id: number): Promise<{ id: number; name: string; prefix: string; key: string }> {
    const db = await this.ensureLoaded();
    const k = db.keys.find((x) => x.id === id);
    if (!k) throw new Error('未找到密钥');
    this.addAudit(db, 'reveal_key', k.name, '查看明文密钥');
    await this.persist();
    return { id: k.id, name: k.name, prefix: k.prefix, key: k.key || `${k.prefix}***` };
  }

  async listRedPackets(): Promise<RedPacket[]> {
    const db = await this.ensureLoaded();
    return db.redPackets;
  }

  async getRedPacketDetail(id: number): Promise<RedPacketDetail> {
    const db = await this.ensureLoaded();
    const p = db.redPackets.find((x) => x.id === id);
    if (!p) throw new Error('未找到红包');
    const items = db.keys
      .filter((k) => k.packet_id === id)
      .map((k) => ({
        key_id: k.id,
        prefix: k.prefix,
        amount: p.quota_kind === 'credit' ? k.quota_credit : (k.quota || 0),
        enabled: k.enabled,
        used_tokens: k.used_tokens,
        used_credit: k.used_credit,
      }));
    return { ...p, items };
  }

  async createRedPacket(body: {
    title: string;
    quota_kind: RedPacketKind;
    total_amount: number;
    shares: number;
    mode: RedPacketMode;
    ttl_days: number | null;
    models: string[];
  }): Promise<CreatedRedPacket> {
    const db = await this.ensureLoaded();
    const id = this.allocId(db);
    const code = `rp_${Math.random().toString(16).slice(2, 14)}`;
    const expires_at = nowSec() + 86400 * (body.ttl_days || 7);
    const pkt: RedPacket = {
      id,
      title: body.title,
      quota_kind: body.quota_kind,
      total_amount: body.total_amount,
      shares: body.shares,
      mode: body.mode,
      models: body.models,
      code,
      created_by: '本机管理员',
      created_at: nowSec(),
      expires_at,
      claimed: 0,
      revoked: false,
    };
    db.redPackets.unshift(pkt);
    const per = Math.max(1, Math.round(body.total_amount / Math.max(1, body.shares)));
    const keys: ApiKey[] = Array.from({ length: body.shares }, (_, idx) => {
      const rawKey = `wbk_pkt_${Math.random().toString(16).slice(2, 18)}`;
      const k: ApiKey = {
        id: this.allocId(db),
        name: `${body.title} #${idx + 1}`,
        prefix: rawKey.slice(0, 14),
        enabled: true,
        expires_at,
        max_ips: 3,
        ip_allowlist: [],
        models: body.models,
        realm: 'cn',
        quota: body.quota_kind === 'token' ? per : null,
        used_tokens: 0,
        quota_credit: body.quota_kind === 'credit' ? per : 0,
        used_credit: 0,
        daily_quota: 0,
        daily_used_tokens: 0,
        packet_id: id,
        created_at: nowSec(),
        last_used_at: null,
        key: rawKey,
      };
      db.keys.unshift(k);
      return k;
    });
    await this.persist();
    return { ...pkt, keys };
  }

  async revokeRedPacket(id: number): Promise<{ revoked: number }> {
    const db = await this.ensureLoaded();
    const p = db.redPackets.find((x) => x.id === id);
    if (p) p.revoked = true;
    let revoked = 0;
    db.keys.forEach((k) => {
      if (k.packet_id === id && k.enabled) {
        k.enabled = false;
        revoked += 1;
      }
    });
    await this.persist();
    return { revoked };
  }

  async runDailyTask(task: DailyTask): Promise<{ ok: boolean; message: string; plan: DailyPlan }> {
    const db = await this.ensureLoaded();
    if (task === 'checkin') {
      const r = await this.checkinAll();
      db.dailyPlan.checkin.last_run = `${todayStr(0)}-${new Date().getHours()}`;
      await this.persist();
      return { ok: true, message: `本机签到完成：新签 ${r.succeeded}，今日已签 ${r.already}`, plan: db.dailyPlan };
    }
    if (task === 'compensation') {
      let claimed = 0;
      let totalCredit = 0;
      for (const acc of db.accounts) {
        if (acc.realm !== 'cn' || acc.manual_disabled || acc.needs_relogin) continue;
        const r = await tencentClaimCompensation(acc);
        if (r.status === 'claimed') {
          claimed += 1;
          totalCredit += r.credit;
          db.taskLogs.unshift({
            id: this.allocId(db),
            ts: nowSec(),
            uid: acc.uid,
            nickname: acc.nickname,
            kind: 'activity',
            level: 'credit',
            credits: r.credit,
            message: r.message,
            message_cn: r.message,
          });
        }
      }
      db.dailyPlan.compensation.last_run = `${todayStr(0)}-${new Date().getHours()}`;
      await this.persist();
      return {
        ok: true,
        message: claimed > 0 ? `成功领取 ${claimed} 个账号补偿，共 +${totalCredit} 积分` : '检查完毕，当前暂无可领活动补偿',
        plan: db.dailyPlan,
      };
    }
    return { ok: true, message: `任务 ${task} 仅在服务端脚本环境可用（本机支持签到与活动补偿直连）`, plan: db.dailyPlan };
  }

  async getCheckinLogs(): Promise<CheckinLogPage> {
    const db = await this.ensureLoaded();
    return { items: db.checkinLogs, total: db.checkinLogs.length, local_total: db.checkinLogs.length, auto_total: 0 };
  }

  async getTaskLogs(): Promise<TaskLogResponse> {
    const db = await this.ensureLoaded();
    const totalCredits = db.taskLogs.reduce((s, l) => s + (l.credits || 0), 0);
    return {
      logs: db.taskLogs,
      total: db.taskLogs.length,
      stats: { total: db.taskLogs.length, total_credits: totalCredits, by_kind: {} },
      kinds: { checkin: '每日签到', activity: '活动补偿', credit: '积分入账', keepalive: '令牌续期' },
      collector: { at: nowSec(), parsed: db.taskLogs.length, added: 0 },
    };
  }

  async getDatabaseStatus(): Promise<DatabaseStatus> {
    const db = await this.ensureLoaded();
    const size = JSON.stringify(db).length;
    return {
      db_bytes: size,
      wal_bytes: 0,
      shm_bytes: 0,
      tables: {
        request_logs: db.requestLogs.length,
        tap_turns: Object.keys(db.tapTurns).length,
        checkin_logs: db.checkinLogs.length,
        account_risk_events: db.riskEvents.length,
        task_logs: db.taskLogs.length,
      },
      last: null,
    };
  }

  async mutateDb<T>(fn: (db: StandaloneDB) => T): Promise<T> {
    const db = await this.ensureLoaded();
    const out = fn(db);
    await this.persist();
    return out;
  }

  async readDb<T>(fn: (db: StandaloneDB) => T): Promise<T> {
    const db = await this.ensureLoaded();
    return fn(db);
  }

  async createToken(body: { name: string; scope: 'readonly' | 'admin'; expires_at: number | null }): Promise<CreatedApiToken> {
    return this.mutateDb((db) => {
      const id = this.allocId(db);
      const token = `wbt_local_${Math.random().toString(16).slice(2, 18)}`;
      const item: CreatedApiToken = {
        id,
        name: body.name,
        prefix: token.slice(0, 12),
        scope: body.scope,
        enabled: true,
        expires_at: body.expires_at,
        created_at: nowSec(),
        created_by: '本机管理员',
        last_used_at: null,
        last_used_ip: null,
        token,
      };
      db.apiTokens.unshift(item);
      return item;
    });
  }

  /* ── Persistent Auto API Key & Low-Power Daily Auto Check-In ── */
  async ensureAutoKey(): Promise<{ key: ApiKey; created: boolean }> {
    const db = await this.ensureLoaded();
    let found = db.keys.find((k) => k.enabled && typeof k.key === 'string' && k.key.trim().length > 0);
    let created = false;

    if (!found) {
      const recovered = await this.readAutoKeyFromBackupStores();
      if (recovered) {
        const existingIdx = db.keys.findIndex((k) => k.key === recovered.key || k.id === recovered.id);
        if (existingIdx >= 0) {
          db.keys[existingIdx] = { ...db.keys[existingIdx], ...recovered, enabled: true };
          found = db.keys[existingIdx];
        } else {
          db.keys.unshift(recovered);
          found = recovered;
        }
        await this.persist();
      }
    }

    if (!found) {
      const id = this.allocId(db);
      const rawKey = this.generateRawAutoKey();
      found = {
        id,
        name: '默认自动密钥',
        prefix: rawKey.slice(0, 14),
        enabled: true,
        expires_at: null,
        max_ips: 0,
        ip_allowlist: [],
        models: [],
        realm: '',
        quota: null,
        used_tokens: 0,
        quota_credit: 0,
        used_credit: 0,
        daily_quota: 0,
        daily_used_tokens: 0,
        upstream_id: null,
        packet_id: null,
        created_at: nowSec(),
        last_used_at: null,
        key: rawKey,
      };
      db.keys.unshift(found);
      created = true;
      this.addAudit(db, 'auto_create_key', found.name, `自动生成持久密钥 ${found.prefix}`);
      await this.persist();
    }

    await this.persistAutoKeyToAllStores(found);
    return { key: { ...found }, created };
  }

  async resetAutoKey(): Promise<ApiKey> {
    const db = await this.ensureLoaded();
    const id = this.allocId(db);
    const rawKey = this.generateRawAutoKey();
    const item: ApiKey = {
      id,
      name: '默认自动密钥',
      prefix: rawKey.slice(0, 14),
      enabled: true,
      expires_at: null,
      max_ips: 0,
      ip_allowlist: [],
      models: [],
      realm: '',
      quota: null,
      used_tokens: 0,
      quota_credit: 0,
      used_credit: 0,
      daily_quota: 0,
      daily_used_tokens: 0,
      upstream_id: null,
      packet_id: null,
      created_at: nowSec(),
      last_used_at: null,
      key: rawKey,
    };
    db.keys = [item, ...db.keys.filter((k) => k.name !== '默认自动密钥')];
    this.addAudit(db, 'reset_auto_key', item.name, `手动重置持久密钥 ${item.prefix}`);
    await this.persist();
    await this.persistAutoKeyToAllStores(item);
    return { ...item };
  }

  async getDailyCheckinStatus(): Promise<DailyCheckinStatus> {
    const db = await this.ensureLoaded();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const eligible = db.accounts.filter(
      (a) =>
        (a.realm || 'cn') === 'cn' &&
        !a.skip_tasks &&
        !a.manual_disabled &&
        !a.needs_relogin &&
        a.expires_at > nowSec(),
    );
    const checkedInCount = eligible.filter(
      (a) => a.checkin_today != null && a.checkin_today * 1000 >= todayMs,
    ).length;
    return {
      enabled: db.dailyPlan.checkin.enabled,
      hour: db.dailyPlan.checkin.hour ?? 8,
      lastRunDate: db.dailyPlan.checkin.last_run || '',
      checkedInCount,
      eligibleCount: eligible.length,
      lastMessage: this.lastCheckinMessage,
    };
  }

  async updateDailyCheckinConfig(enabled: boolean, hour: number): Promise<DailyCheckinStatus> {
    const db = await this.ensureLoaded();
    const safeHour = Math.max(0, Math.min(23, Math.round(hour)));
    db.dailyPlan.checkin.enabled = enabled;
    db.dailyPlan.checkin.hour = safeHour;
    await this.persist();
    await scheduleNativeDailyCheckin(enabled, safeHour);
    return this.getDailyCheckinStatus();
  }

  async maybeRunDailyAutoCheckin(force = false): Promise<{
    ran: boolean;
    succeeded: number;
    already: number;
    skipped: number;
    message: string;
  }> {
    if (this.autoCheckinPromise) return this.autoCheckinPromise;

    const run = async () => {
      const db = await this.ensureLoaded();
      const cfg = db.dailyPlan.checkin;
      if (!force && !cfg.enabled) {
        return { ran: false, succeeded: 0, already: 0, skipped: 0, message: '每日自动签到已关闭' };
      }

      const today = todayStr(0);
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const todayMs = startOfToday.getTime();
      const nowHour = new Date().getHours();

      if (!force && (cfg.hour ?? 8) > 0 && nowHour < (cfg.hour ?? 8)) {
        return { ran: false, succeeded: 0, already: 0, skipped: 0, message: `未到设定签到时间（${cfg.hour}:00）` };
      }

      const eligible = db.accounts.filter(
        (a) =>
          (a.realm || 'cn') === 'cn' &&
          !a.skip_tasks &&
          !a.manual_disabled &&
          !a.needs_relogin &&
          a.expires_at > nowSec(),
      );
      if (eligible.length === 0) {
        return { ran: false, succeeded: 0, already: 0, skipped: 0, message: '暂无可签到的国内版账号' };
      }

      const pending = eligible.filter(
        (a) => !(a.checkin_today != null && a.checkin_today * 1000 >= todayMs),
      );
      if (!force && pending.length === 0 && cfg.last_run === today) {
        return {
          ran: false,
          succeeded: 0,
          already: eligible.length,
          skipped: 0,
          message: `今日已全部签到（${eligible.length}/${eligible.length}）`,
        };
      }
      if (!force && pending.length === 0) {
        cfg.last_run = today;
        await this.persist();
        return {
          ran: false,
          succeeded: 0,
          already: eligible.length,
          skipped: 0,
          message: `今日已全部签到（${eligible.length}/${eligible.length}）`,
        };
      }

      const targets = force ? eligible : pending;
      let succeeded = 0;
      let already = force ? 0 : eligible.length - pending.length;
      let skipped = 0;

      for (const acc of targets) {
        try {
          const res = await tencentCheckin(acc);
          if (res.already || res.code === 10001) {
            already += 1;
            acc.checkin_today = nowSec();
          } else if (res.code === 0) {
            succeeded += 1;
            acc.checkin_today = nowSec();
            const cr = await tencentFetchCredits(acc).catch(() => null);
            if (cr && cr.ok) {
              acc.credits = cr.credits;
              acc.expiries = cr.expiries;
            }
          } else {
            skipped += 1;
          }
          db.checkinLogs.unshift({
            id: this.allocId(db),
            ts: nowSec(),
            uid: acc.uid,
            nickname: acc.nickname,
            source: force ? 'manual' : 'auto',
            kind: 'checkin',
            success: res.code === 0 || res.code === 10001,
            code: res.code,
            message: res.message,
            auto: !force,
          });
        } catch {
          skipped += 1;
        }
      }

      if (pending.length === 0 || succeeded + already >= eligible.length || force) {
        cfg.last_run = today;
      }
      const msg =
        succeeded > 0
          ? `签到完成：新签 ${succeeded} 个，今日已签 ${already} 个`
          : already > 0
            ? `今日已全部签到（${already}/${eligible.length}）`
            : `签到未完成，失败/跳过 ${skipped} 个`;
      this.lastCheckinMessage = msg;
      await this.persist();
      return { ran: true, succeeded, already, skipped, message: msg };
    };

    this.autoCheckinPromise = run().finally(() => {
      this.autoCheckinPromise = null;
    });
    return this.autoCheckinPromise;
  }

  /* ── Local Built-in OpenAI HTTP Gateway Methods ── */
  async gatewayHealth(): Promise<{
    ok: boolean;
    accounts_total: number;
    accounts_healthy: number;
    keys_total: number;
    keys_enabled: number;
  }> {
    const db = await this.ensureLoaded();
    const accounts = db.accounts.map((a) => this.toPublicAccount(a));
    return {
      ok: true,
      accounts_total: accounts.length,
      accounts_healthy: accounts.filter((a) => a.healthy).length,
      keys_total: db.keys.length,
      keys_enabled: db.keys.filter((k) => k.enabled).length,
    };
  }

  private resolveGatewayKey(db: StandaloneDB, rawKey: string): { key?: ApiKey; status?: number; error?: string; code?: string } {
    const token = rawKey.trim();
    if (!token) {
      return {
        status: 401,
        code: 'missing_api_key',
        error: '未提供 API Key。请先在 WorkBuddy App「密钥」页面新建并复制密钥，然后在客户端填写 API Key。',
      };
    }
    const found = db.keys.find((k) => k.key === token);
    if (!found) {
      return {
        status: 401,
        code: 'invalid_api_key',
        error: '无效的 API Key。请检查客户端填写的密钥是否与 WorkBuddy App「密钥」页面中的明文一致。',
      };
    }
    if (!found.enabled) {
      return { status: 403, code: 'key_disabled', error: `密钥「${found.name}」已被停用` };
    }
    if (found.expires_at != null && found.expires_at < nowSec()) {
      return { status: 403, code: 'key_expired', error: `密钥「${found.name}」已过期` };
    }
    if (found.quota != null && found.quota > 0 && found.used_tokens >= found.quota) {
      return { status: 429, code: 'quota_exceeded', error: `密钥「${found.name}」总 Token 额度已用尽` };
    }
    if (found.daily_quota > 0 && found.daily_used_tokens >= found.daily_quota) {
      return { status: 429, code: 'daily_quota_exceeded', error: `密钥「${found.name}」当日 Token 额度已用尽` };
    }
    if (found.quota_credit > 0 && found.used_credit >= found.quota_credit) {
      return { status: 429, code: 'credit_quota_exceeded', error: `密钥「${found.name}」积分额度已用尽` };
    }
    return { key: found };
  }

  async gatewayListModels(rawKey?: string): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    code?: string;
    models?: { id: string; object: 'model'; created: number; owned_by: string }[];
  }> {
    const db = await this.ensureLoaded();
    let matchedKey: ApiKey | undefined;
    if (rawKey && rawKey.trim()) {
      const check = this.resolveGatewayKey(db, rawKey);
      if (!check.key) {
        return { ok: false, status: check.status || 401, error: check.error, code: check.code };
      }
      matchedKey = check.key;
    }

    const realms: Realm[] = matchedKey?.realm === 'cn' || matchedKey?.realm === 'global'
      ? [matchedKey.realm]
      : ['cn', 'global'];

    const map = new Map<string, CatalogModel>();
    for (const r of realms) {
      try {
        const cat = await this.getCatalog(r, false);
        for (const m of cat.models || []) {
          if (!map.has(m.id)) map.set(m.id, m);
        }
      } catch {
        // ignore single realm failure
      }
    }
    if (map.size === 0) {
      for (const m of FALLBACK_CATALOG_MODELS) map.set(m.id, m);
    }

    let list = Array.from(map.values());
    if (matchedKey && matchedKey.models && matchedKey.models.length > 0) {
      const allow = new Set(matchedKey.models);
      const filtered = list.filter((m) => allow.has(m.id));
      for (const id of matchedKey.models) {
        if (!filtered.some((m) => m.id === id)) {
          filtered.push({
            id,
            name: id,
            context_length: 128_000,
            max_output_tokens: 16_000,
            efforts: [],
            default_effort: '',
            supports_images: null,
            vendor: 'workbuddy',
            series: '自定义',
          });
        }
      }
      list = filtered;
    }

    const created = nowSec();
    const models = list.map((m) => ({
      id: m.id,
      object: 'model' as const,
      created,
      owned_by: m.vendor || 'workbuddy',
    }));
    // Also expose model aliases from db.modelMap if allowed
    for (const alias of Object.keys(db.modelMap || {})) {
      if (!models.some((m) => m.id === alias)) {
        if (!matchedKey || !matchedKey.models?.length || matchedKey.models.includes(alias)) {
          models.push({ id: alias, object: 'model', created, owned_by: 'workbuddy-alias' });
        }
      }
    }
    return { ok: true, status: 200, models };
  }

  async gatewayChat(opts: {
    apiKey: string;
    model: string;
    messages: OpenAiMessageInput[];
    stream?: boolean;
    reasoning_effort?: string;
    max_tokens?: number;
    temperature?: number;
    top_p?: number;
    stop?: string | string[];
    tools?: unknown[];
    tool_choice?: unknown;
    parallel_tool_calls?: boolean;
    response_format?: unknown;
    protocol?: 'chat' | 'messages';
    remoteIp: string;
    userAgent: string;
    onStreamOpen?: () => void;
    onDelta?: (delta: ChatStreamDelta) => void;
  }): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    code?: string;
    streamStarted?: boolean;
    content?: string;
    reasoning?: string;
    toolCalls?: OpenAiToolCall[];
    finishReason?: string;
    model?: string;
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number; credit?: number };
  }> {
    const db = await this.ensureLoaded();
    const check = this.resolveGatewayKey(db, opts.apiKey);
    if (!check.key) {
      return { ok: false, status: check.status || 401, error: check.error, code: check.code };
    }
    const key = check.key;

    const reqModel = (opts.model || '').trim() || 'claude-4-sonnet';
    const mappedModel = db.modelMap[reqModel] || reqModel;
    if (key.models && key.models.length > 0 && !key.models.includes(reqModel) && !key.models.includes(mappedModel)) {
      return {
        ok: false,
        status: 403,
        code: 'model_not_allowed',
        error: `模型「${reqModel}」不在密钥「${key.name}」的允许模型列表中`,
      };
    }

    const now = nowSec();
    const targetRealm = key.realm === 'cn' || key.realm === 'global' ? key.realm : null;
    const candidates = db.accounts
      .filter(
        (a) =>
          (targetRealm == null || (a.realm || 'cn') === targetRealm) &&
          !a.manual_disabled &&
          !a.disabled &&
          !a.needs_relogin &&
          a.expires_at > now &&
          (!a.cooling_until || a.cooling_until <= now),
      )
      .sort((a, b) => (b.weight || 1) - (a.weight || 1) || (a.last_used || 0) - (b.last_used || 0));

    if (candidates.length === 0) {
      const realmLabel = targetRealm === 'global' ? '国际版' : targetRealm === 'cn' ? '国内版' : '本机';
      return {
        ok: false,
        status: 503,
        code: 'no_healthy_account',
        error: `${realmLabel}账号池暂无可用健康账号，请先在 WorkBuddy App「账号池」扫码添加或导入账号`,
      };
    }

    let lastStatus = 502;
    let lastErr = '上游调用失败';
    let streamStarted = false;

    for (const acc of candidates.slice(0, 3)) {
      let localOpened = false;
      const res = await tencentChat(acc, {
        model: mappedModel,
        messages: opts.messages,
        reasoning_effort: opts.reasoning_effort,
        max_tokens: opts.max_tokens,
        temperature: opts.temperature,
        top_p: opts.top_p,
        stop: opts.stop,
        tools: opts.tools,
        tool_choice: opts.tool_choice,
        parallel_tool_calls: opts.parallel_tool_calls,
        response_format: opts.response_format,
        onStreamOpen: opts.stream
          ? () => {
              localOpened = true;
              streamStarted = true;
              opts.onStreamOpen?.();
            }
          : undefined,
        onDelta: opts.stream ? opts.onDelta : undefined,
      });

      acc.last_used = nowSec();
      const totalTokens = (res.usage.prompt_tokens || 0) + (res.usage.completion_tokens || 0);
      const logId = this.allocId(db);
      db.requestLogs.unshift({
        id: logId,
        ts: nowSec(),
        key_id: key.id,
        key_name: key.name,
        ip: opts.remoteIp || '127.0.0.1',
        model: reqModel,
        mapped_model: mappedModel,
        effort: opts.reasoning_effort || null,
        channel: opts.protocol === 'messages' ? 'anthropic' : 'gateway',
        status: res.status,
        prompt_tokens: res.usage.prompt_tokens,
        completion_tokens: res.usage.completion_tokens,
        cost: null,
        latency_ms: res.latencyMs,
        first_token_ms: res.firstTokenMs ?? Math.min(res.latencyMs, Math.round(res.latencyMs * 0.25)),
        first_frame_ms: res.firstTokenMs ?? Math.min(res.latencyMs, Math.round(res.latencyMs * 0.15)),
        cache_hit_tokens: res.usage.cache_hit_tokens ?? null,
        cache_miss_tokens:
          res.usage.cache_hit_tokens != null
            ? Math.max(0, res.usage.prompt_tokens - res.usage.cache_hit_tokens)
            : null,
        cache_write_tokens: 0,
        ua: opts.userAgent || (opts.protocol === 'messages' ? 'Anthropic-Client' : 'OpenAI-Client'),
        error: res.ok ? null : res.error || null,
        stream: Boolean(opts.stream),
        credit: res.usage.credit ?? null,
        account: `${acc.nickname}(${acc.uid.slice(0, 8)})`,
      });
      if (db.requestLogs.length > 30) db.requestLogs.length = 30;

      if (res.ok) {
        acc.success_count += 1;
        key.last_used_at = nowSec();
        key.used_tokens = (key.used_tokens || 0) + totalTokens;
        key.daily_used_tokens = (key.daily_used_tokens || 0) + totalTokens;
        if (typeof res.usage.credit === 'number') {
          key.used_credit = Number(((key.used_credit || 0) + res.usage.credit).toFixed(4));
        }
        if (db.tapEnabled) {
          const simpleMsgs = opts.messages.map((m) => ({
            role: m.role || 'user',
            content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
          }));
          this.recordLocalTrace(
            db,
            {
              model: reqModel,
              messages: simpleMsgs,
              reasoning_effort: opts.reasoning_effort,
              tools: opts.tools,
              protocol: opts.protocol || 'chat',
            },
            mappedModel,
            res,
          );
        }
        await this.persist();
        return {
          ok: true,
          status: 200,
          streamStarted,
          content: res.content,
          reasoning: res.reasoning || undefined,
          toolCalls: res.toolCalls,
          finishReason: res.finishReason,
          model: reqModel,
          usage: {
            prompt_tokens: res.usage.prompt_tokens || 0,
            completion_tokens: res.usage.completion_tokens || 0,
            total_tokens: totalTokens,
            credit: res.usage.credit,
          },
        };
      }

      acc.err_total += 1;
      lastStatus = res.status || 502;
      lastErr = res.error || `HTTP ${res.status}`;
      if (res.status === 429) {
        acc.cooling_until = nowSec() + 300;
      } else if (res.status === 401) {
        acc.needs_relogin = true;
        this.recordRisk(db, acc, 'gateway_chat', 401, lastErr);
      }
      await this.persist();
      if (localOpened) break;
    }

    return { ok: false, status: lastStatus, error: lastErr, streamStarted };
  }
}

export const localEngine = new LocalStandaloneEngine();
