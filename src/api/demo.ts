import type {
  Account,
  AccountRiskEvent,
  AccountsResponse,
  AccountUsageResponse,
  ApiKey,
  ApiToken,
  AuditLogPage,
  AuthPollResult,
  AuthStartResult,
  CatalogModel,
  Changelog,
  CheckinLogPage,
  CreatedApiToken,
  CreatedRedPacket,
  CreditsFlow,
  DailyPlan,
  DatabaseStatus,
  IpAccessLog,
  IpRule,
  Me,
  ModelCatalog,
  Page,
  PgSyncConfig,
  PgSyncStatus,
  PlaygroundModels,
  ProxyRoute,
  ProxyRouteList,
  ProxySettings,
  Realm,
  RedPacket,
  RedPacketDetail,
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
  UsageBreakdown,
  UsageHourPoint,
  UsagePoint,
  UserItem,
  Versions,
  WatchdogStatus,
} from '@/types/api';

const nowSec = () => Math.floor(Date.now() / 1000);
const dayStr = (offsetDays: number) => {
  const d = new Date(Date.now() - offsetDays * 86400 * 1000);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Stateful in-memory store for interactive Demo Mode
export const demoState = {
  me: { username: 'admin', role: 'admin' } as Me,
  upstreams: [
    {
      id: null,
      name: '默认主池',
      base_url: 'http://127.0.0.1:7863',
      has_key: true,
      api_key_masked: 'wb_up_****9f2a',
      note: '国内主力生产账号池',
      enabled: true,
      is_default: true,
      auth_dir: '/app/data/auths',
      container: 'workbuddy2api',
      bound_keys: 4,
    },
    {
      id: 2,
      name: 'VIP 专属池',
      base_url: 'http://127.0.0.1:7865',
      has_key: true,
      api_key_masked: 'wb_up_****3c8e',
      note: '高优先级独立出口',
      enabled: true,
      is_default: false,
      auth_dir: '/app/data/auths-vip',
      container: 'workbuddy2api-vip',
      bound_keys: 2,
    },
  ] as UpstreamEndpoint[],
  accounts: [
    {
      file: 'workbuddy_882190a1.json',
      uid: '882190a1c4d2e990',
      nickname: '星辰开发者',
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 24,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 24,
      credits: 4820.5,
      healthy: true,
      disabled: false,
      in_flight: 2,
      cooling: false,
      note: '主力号 · 稳定',
      checkin_today: nowSec() - 7200,
      success_count: 1420,
      err_total: 8,
      last_used: nowSec() - 45,
      source: 'file',
      in_pool: true,
      realm: 'cn',
      checkin_supported: true,
      weight: 2,
      proxy: 'hk-edge-01',
      skip_tasks: false,
    },
    {
      file: 'workbuddy_773412b2.json',
      uid: '773412b2e91f0012',
      nickname: '极客小助手',
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 11,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 11,
      credits: 2195.0,
      healthy: true,
      disabled: false,
      in_flight: 1,
      cooling: false,
      note: '日常开发',
      checkin_today: null,
      success_count: 980,
      err_total: 12,
      last_used: nowSec() - 180,
      source: 'file',
      in_pool: true,
      realm: 'cn',
      checkin_supported: true,
      weight: 1,
      proxy: '',
      skip_tasks: false,
    },
    {
      file: 'workbuddy_551092c3.json',
      uid: '551092c3a81244fa',
      nickname: '云端架构师',
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 3,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 3,
      credits: 640.2,
      healthy: false,
      disabled: false,
      in_flight: 0,
      cooling: true,
      cool_remaining_sec: 420,
      note: '即将到期，记得续期',
      checkin_today: nowSec() - 10800,
      rate_limited_models: [
        { model: 'claude-4-sonnet', until: new Date(Date.now() + 420000).toISOString(), reason: '429 rate limit' },
      ],
      success_count: 615,
      err_total: 29,
      last_used: nowSec() - 500,
      source: 'file',
      in_pool: true,
      realm: 'cn',
      checkin_supported: true,
      weight: 1,
      proxy: 'jp-tokyo-02',
      skip_tasks: false,
    },
    {
      file: 'workbuddy_339011d4.json',
      uid: '339011d477bc1109',
      nickname: '测试备用号',
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 18,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 18,
      credits: 1280.0,
      healthy: false,
      disabled: false,
      manual_disabled: true,
      manual_reason: '手动摘除维护中',
      in_flight: 0,
      cooling: false,
      note: '临时维护停用',
      checkin_today: nowSec() - 3600,
      success_count: 302,
      err_total: 4,
      last_used: nowSec() - 86400,
      source: 'file',
      in_pool: true,
      realm: 'cn',
      checkin_supported: true,
      weight: 1,
      proxy: '',
      skip_tasks: true,
    },
    {
      file: 'workbuddy_119822e5.json',
      uid: '119822e5f0218821',
      nickname: '过期警示号',
      enterprise_id: '',
      expires_at: nowSec() - 3600,
      ttl_seconds: 86400 * 30,
      is_expired: true,
      remain_seconds: 0,
      credits: null,
      healthy: false,
      disabled: true,
      disabled_reason: '11140 request illegal，请重新扫码登录',
      needs_relogin: true,
      in_flight: 0,
      cooling: false,
      note: '需要微信重登',
      checkin_today: null,
      success_count: 890,
      err_total: 41,
      last_used: nowSec() - 7200,
      source: 'file',
      in_pool: true,
      realm: 'cn',
      checkin_supported: true,
      weight: 1,
      proxy: '',
      skip_tasks: false,
    },
    {
      file: 'workbuddy_global_9901.json',
      uid: '9901aa22cc33dd44',
      nickname: 'Global Dev Pro',
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 21,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 21,
      credits: 3540.0,
      healthy: true,
      disabled: false,
      in_flight: 1,
      cooling: false,
      note: '国际版 CodeBuddy 主力',
      checkin_today: null,
      success_count: 512,
      err_total: 3,
      last_used: nowSec() - 90,
      source: 'file',
      in_pool: true,
      realm: 'global',
      checkin_supported: false,
      weight: 1.5,
      proxy: 'sg-edge-01',
      skip_tasks: false,
    },
  ] as Account[],
  riskEvents: [
    {
      id: 'risk-1',
      uid: '119822e5f0218821',
      nickname: '过期警示号',
      group: '默认主池',
      realm: 'cn',
      operation: 'billing_credits',
      http_status: 401,
      ts: nowSec() - 1800,
      historical: false,
      acknowledged: false,
      paused: true,
      action_error: '',
      pause_until: nowSec() + 3600,
      needs_review: true,
      failures: 3,
      detail_cn: '连续 3 次 401 未授权，请重新扫码更新凭据',
      severity: 'critical',
    },
  ] as AccountRiskEvent[],
  keys: [
    {
      id: 1,
      name: 'Claude Code 日常开发',
      prefix: 'wbk_live_9a2f',
      enabled: true,
      expires_at: nowSec() + 86400 * 60,
      max_ips: 5,
      ip_allowlist: ['192.168.1.0/24'],
      models: ['claude-4-sonnet', 'deepseek-v3.2', 'glm-4.7'],
      realm: 'cn',
      quota: 50_000_000,
      used_tokens: 18_420_000,
      quota_credit: 2000,
      used_credit: 642.5,
      daily_quota: 5_000_000,
      daily_used_tokens: 1_240_000,
      upstream_id: null,
      packet_id: null,
      created_at: nowSec() - 86400 * 15,
      last_used_at: nowSec() - 60,
      key: 'wbk_live_9a2f8d4e1b7c3f0a5e2d9c8b7a6f5e4d',
    },
    {
      id: 2,
      name: 'Cursor / Codex 团队共用',
      prefix: 'wbk_live_4c1e',
      enabled: true,
      expires_at: null,
      max_ips: 10,
      ip_allowlist: [],
      models: [],
      realm: '',
      quota: null,
      used_tokens: 42_180_000,
      quota_credit: 5000,
      used_credit: 1890.2,
      daily_quota: 0,
      daily_used_tokens: 3_110_000,
      upstream_id: 2,
      packet_id: null,
      created_at: nowSec() - 86400 * 30,
      last_used_at: nowSec() - 25,
      key: 'wbk_live_4c1e7a9b2d3f4e5a6c7b8d9e0f1a2b3c',
    },
    {
      id: 3,
      name: '国际版测试 Key',
      prefix: 'wbk_live_7f88',
      enabled: false,
      expires_at: nowSec() + 86400 * 7,
      max_ips: 2,
      ip_allowlist: [],
      models: ['claude-4-opus', 'gpt-5.2'],
      realm: 'global',
      quota: 10_000_000,
      used_tokens: 2_310_000,
      quota_credit: 500,
      used_credit: 118.0,
      daily_quota: 2_000_000,
      daily_used_tokens: 0,
      upstream_id: null,
      packet_id: null,
      created_at: nowSec() - 86400 * 5,
      last_used_at: nowSec() - 43200,
      key: 'wbk_live_7f8822aa33bb44cc55dd66ee77ff8899',
    },
    {
      id: 4,
      name: '周末拼手气红包 #1',
      prefix: 'wbk_pkt_21aa',
      enabled: true,
      expires_at: nowSec() + 86400 * 5,
      max_ips: 3,
      ip_allowlist: [],
      models: [],
      realm: 'cn',
      quota: null,
      used_tokens: 680_000,
      quota_credit: 120,
      used_credit: 38.4,
      daily_quota: 0,
      daily_used_tokens: 210_000,
      upstream_id: null,
      packet_id: 1,
      created_at: nowSec() - 86400 * 2,
      last_used_at: nowSec() - 1800,
      key: 'wbk_pkt_21aa99bb88cc77dd66ee55ff44aa33bb',
    },
  ] as ApiKey[],
  redPackets: [
    {
      id: 1,
      title: '周末研发团建积分红包',
      quota_kind: 'credit',
      total_amount: 1000,
      shares: 10,
      mode: 'lucky',
      models: [],
      code: 'rp_demo_882199aabbcc',
      created_by: 'admin',
      created_at: nowSec() - 86400 * 2,
      expires_at: nowSec() + 86400 * 5,
      claimed: 7,
      revoked: false,
    },
    {
      id: 2,
      title: 'DeepSeek 体验 Token 包',
      quota_kind: 'token',
      total_amount: 20_000_000,
      shares: 5,
      mode: 'even',
      models: ['deepseek-v3.2', 'deepseek-r1'],
      code: 'rp_demo_551233ddeeff',
      created_by: 'admin',
      created_at: nowSec() - 86400 * 6,
      expires_at: nowSec() + 86400 * 1,
      claimed: 5,
      revoked: false,
    },
  ] as RedPacket[],
  securityConfig: { enabled: true, mode: 'blacklist' } as SecurityConfig,
  ipRules: [
    { id: 1, kind: 'deny', cidr: '45.142.212.0/24', note: '高频爆破扫描段', created_at: nowSec() - 86400 * 4 },
    { id: 2, kind: 'allow', cidr: '192.168.1.0/24', note: '办公室局域网', created_at: nowSec() - 86400 * 12 },
  ] as IpRule[],
  apiTokens: [
    {
      id: 1,
      name: 'Grafana 看板只读',
      prefix: 'wbt_ro_9a2f1',
      scope: 'readonly',
      enabled: true,
      expires_at: null,
      created_at: nowSec() - 86400 * 20,
      created_by: 'admin',
      last_used_at: nowSec() - 120,
      last_used_ip: '10.0.0.18',
    },
    {
      id: 2,
      name: 'CI 自动巡检脚本',
      prefix: 'wbt_ad_4d8c2',
      scope: 'admin',
      enabled: true,
      expires_at: nowSec() + 86400 * 90,
      created_at: nowSec() - 86400 * 8,
      created_by: 'admin',
      last_used_at: nowSec() - 3600,
      last_used_ip: '172.16.0.4',
    },
  ] as ApiToken[],
  users: [
    { username: 'admin', role: 'admin' },
    { username: 'ops_viewer', role: 'viewer' },
  ] as UserItem[],
  tapEnabled: true,
  dailyPlan: {
    checkin: { enabled: true, hour: 8, last_run: `${dayStr(0)}-08` },
    compensation: { enabled: true, hour: 10, last_run: `${dayStr(0)}-10` },
    claim: { enabled: true, hour: 21, last_run: `${dayStr(1)}-21` },
    full: { enabled: false, hour: 22, last_run: '' },
  } as DailyPlan,
  refreshPlan: {
    enabled: true,
    interval_days: 5,
    hour: 4,
    last_run: nowSec() - 86400 * 2,
    next_run: nowSec() + 86400 * 3,
  } as RefreshPlan,
  modelMap: {
    'gpt-4o': 'claude-4-sonnet',
    'claude-3-5-sonnet-20241022': 'claude-4-sonnet',
    'o3-mini': 'deepseek-r1',
  } as Record<string, string>,
  upstreamConfig: {
    available: true,
    config_path: '/app/data/config.json',
    listen: '127.0.0.1:7863',
    api_key_masked: 'wb_up_****9f2a',
    auth_dir: '/app/data/auths',
    reasoning_as_content: true,
    schedule: {
      checkin_enabled: true,
      checkin_hour: 8,
      keepalive_enabled: true,
      keepalive_hour: 3,
      travel_enabled: true,
      activity_enabled: true,
    },
    pool: {
      max_in_flight: 4,
      max_in_flight_global: 3,
      strategy: 'weighted_round_robin',
    },
    cooldown: {
      soft_rate_max: 600,
      breaker_threshold: 5,
    },
    admin: { enabled: true },
    global: { enabled: true },
  } as UpstreamConfig,
  proxyRoutes: [
    {
      name: 'hk-edge-01',
      scheme: 'http',
      host: 'hk01.proxy.internal',
      port: 8080,
      has_auth: true,
      masked: 'http://***@hk01.proxy.internal:8080',
      bound: 1,
      enabled: true,
      weight: 10,
      bound_names: ['星辰开发者'],
      probe: { ok: true, ms: 62, at: nowSec() - 600, exit_ip: '203.188.41.12' },
    },
    {
      name: 'jp-tokyo-02',
      scheme: 'socks5',
      host: 'jp02.proxy.internal',
      port: 1080,
      has_auth: false,
      masked: 'socks5://jp02.proxy.internal:1080',
      bound: 1,
      enabled: true,
      weight: 8,
      bound_names: ['云端架构师'],
      probe: { ok: true, ms: 84, at: nowSec() - 1200, exit_ip: '45.76.211.9' },
    },
    {
      name: 'sg-edge-01',
      scheme: 'http',
      host: 'sg01.proxy.internal',
      port: 8080,
      has_auth: true,
      masked: 'http://***@sg01.proxy.internal:8080',
      bound: 1,
      enabled: true,
      weight: 10,
      bound_names: ['Global Dev Pro'],
      probe: { ok: true, ms: 71, at: nowSec() - 900, exit_ip: '128.199.82.34' },
    },
  ] as ProxyRoute[],
  proxySettings: {
    http_proxy: '',
    update_proxy: 'http://127.0.0.1:7890',
    http_configured: false,
    update_configured: true,
    env_http_proxy: '',
    env_update_proxy: '',
    effective: '',
    source: 'panel',
    probe_url: 'https://www.tencent.com',
    global_proxy_enabled: false,
  } as ProxySettings,
  pgConfig: {
    enabled: true,
    host: 'pg-backup.internal.lan',
    port: 5432,
    dbname: 'workbuddy_backup',
    user: 'wb_sync',
    password: '********',
    sslmode: 'prefer',
    interval_minutes: 60,
    keep_local_backup: true,
    last_export_at: nowSec() - 2100,
    last_import_at: 0,
  } as PgSyncConfig,
  watchdogEnabled: true,
  qrPollCount: 0,
};

const CATALOG_MODELS: CatalogModel[] = [
  {
    id: 'claude-4-sonnet',
    name: 'Claude 4 Sonnet',
    context_length: 200_000,
    max_output_tokens: 64_000,
    efforts: ['low', 'medium', 'high', 'max'],
    description: '编程与复杂 Agent 任务首选，均衡速度与推理深度',
    credits: 'x1.0',
    vendor: 'anthropic',
    tags: ['推荐', '代码'],
    is_default: true,
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'medium',
    supports_images: true,
    native_modality: 'multimodal',
    series: 'Claude',
  },
  {
    id: 'claude-4-opus',
    name: 'Claude 4 Opus',
    context_length: 200_000,
    max_output_tokens: 32_000,
    efforts: ['medium', 'high', 'max'],
    description: '旗舰深度思考模型，适合架构设计与疑难排障',
    credits: 'x3.0',
    vendor: 'anthropic',
    tags: ['旗舰'],
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'high',
    supports_images: true,
    native_modality: 'multimodal',
    series: 'Claude',
  },
  {
    id: 'deepseek-v3.2',
    name: 'DeepSeek V3.2',
    context_length: 128_000,
    max_output_tokens: 16_000,
    efforts: ['low', 'high'],
    description: '极高性价比通用编码与中文对话模型',
    credits: 'x0.15',
    vendor: 'deepseek',
    tags: ['badge:低倍率'],
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'low',
    supports_images: false,
    native_modality: 'text',
    series: 'DeepSeek',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek R1',
    context_length: 128_000,
    max_output_tokens: 32_000,
    efforts: ['high', 'max'],
    description: '强推理模型，擅长数学逻辑与复杂算法推导',
    credits: 'x0.25',
    vendor: 'deepseek',
    tags: ['推理'],
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'high',
    supports_images: false,
    native_modality: 'text',
    series: 'DeepSeek',
  },
  {
    id: 'glm-4.7',
    name: 'GLM-4.7',
    context_length: 128_000,
    max_output_tokens: 16_000,
    efforts: ['low', 'medium', 'high'],
    description: '智谱新一代全能编码与工具调用模型',
    credits: 'x0.1',
    vendor: 'zhipu',
    tags: ['badge:限时免费'],
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'medium',
    supports_images: true,
    native_modality: 'multimodal',
    series: 'GLM',
  },
  {
    id: 'kimi-k2',
    name: 'Kimi K2',
    context_length: 256_000,
    max_output_tokens: 16_000,
    efforts: [],
    description: '超长上下文代码库理解与多工具编排',
    credits: 'x0.2',
    vendor: 'moonshot',
    tags: ['长上下文'],
    supports_reasoning: false,
    supports_tool_call: true,
    default_effort: '',
    supports_images: false,
    native_modality: 'text',
    series: 'Kimi',
  },
  {
    id: 'gpt-5.2',
    name: 'GPT-5.2',
    context_length: 256_000,
    max_output_tokens: 32_000,
    efforts: ['low', 'medium', 'high'],
    description: '国际版多模态旗舰推理模型',
    credits: 'x1.5',
    vendor: 'openai',
    tags: ['国际版'],
    supports_reasoning: true,
    supports_tool_call: true,
    default_effort: 'medium',
    supports_images: true,
    native_modality: 'multimodal',
    series: 'GPT',
  },
];

export function getDemoUpstreamStatus(): UpstreamStatus {
  const cn = demoState.accounts.filter((a) => (a.realm ?? 'cn') === 'cn');
  const gl = demoState.accounts.filter((a) => a.realm === 'global');
  const count = (list: Account[]) => ({
    total: list.length,
    healthy: list.filter((a) => a.healthy && !a.disabled && !a.manual_disabled && !a.disabled_by_panel).length,
    cooling: list.filter((a) => a.cooling).length,
    disabled: list.filter((a) => a.disabled || a.manual_disabled || a.disabled_by_panel).length,
    in_flight_full: 0,
  });
  const all = count(demoState.accounts);
  return {
    connected: true,
    ...all,
    realm_totals: { cn: count(cn), global: count(gl) },
    redis_mode: 'memory',
    sticky_sessions: 14,
  };
}

export function getDemoAccounts(upstreamId?: number | null): AccountsResponse {
  const up = demoState.upstreams.find((u) => u.id === (upstreamId ?? null)) ?? demoState.upstreams[0];
  return {
    total: demoState.accounts.length,
    accounts: demoState.accounts.map((a) => ({ ...a })),
    pool_synced: demoState.accounts.length,
    pool_available: true,
    upstream: { id: up.id, name: up.name, is_default: up.is_default },
    auth_dir: up.auth_dir,
    manageable: true,
  };
}

export function getDemoStatsSummary(): StatsSummary {
  return {
    today_requests: 1286,
    today_tokens: 9_482_100,
    today_credit: 214.6,
    week_credit: 1428.3,
    total_credit: 9842.7,
    today_cost: 18.42,
    week_cost: 124.85,
    total_cost: 892.3,
    today_unpriced: 184,
    week_unpriced: 1120,
    total_unpriced: 6420,
    cost_currency: 'CNY',
    week_requests: 8420,
    week_tokens: 61_204_000,
    total_requests: 54210,
    total_tokens: 392_410_000,
    active_keys: demoState.keys.filter((k) => k.enabled).length,
    top_model: 'claude-4-sonnet',
    usage_health: { ok: true, detail: '统计写入正常', logs_today: 1286 },
    failures: { today_4xx: 9, today_5xx: 3, week_4xx: 64, week_5xx: 18 },
  };
}

export function getDemoRealtime(): StatsRealtime {
  const t = nowSec();
  const rpmSeries = [12, 18, 15, 22, 27, 19, 24, 31, 28, 21, 25, 29, 34, 26, 23, 30, 27, 24];
  const concSeries = [2, 3, 2, 4, 5, 3, 4, 6, 5, 3, 4, 5, 6, 4, 3, 5, 4, 4];
  return {
    available: true,
    client_inflight: 4,
    days: 1,
    updated_at: t,
    rpm_60: 26,
    rpm_5m: 22.4,
    rpm_3m: 24.8,
    peaks: { concurrency: 9, rpm: 48, samples: 1286 },
    series: { window: 180, step: 10, start: t - 180, end: t, rpm: rpmSeries, concurrency: concSeries },
    inflight: 4,
    busy_accounts: 3,
    accounts_total: demoState.accounts.length,
    per_account_limit: 4,
    per_account_limit_global: 3,
    capacity: 18,
    full_accounts: 0,
    healthy: demoState.accounts.filter((a) => a.healthy).length,
    sticky: 14,
  };
}

export function getDemoDaily(days: number): UsagePoint[] {
  const count = Math.min(Math.max(days, 1), 30);
  const res: UsagePoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const seed = (i * 37 + 13) % 10;
    const reqs = 720 + seed * 95 + (i === 0 ? 140 : 0);
    const pt = reqs * 5400;
    const ct = reqs * 1650;
    res.push({
      day: dayStr(i),
      requests: reqs,
      prompt_tokens: pt,
      completion_tokens: ct,
      credit: Number((reqs * 0.165).toFixed(1)),
      cost: Number((reqs * 0.014).toFixed(2)),
      unpriced_requests: Math.round(reqs * 0.15),
      failed: 4 + (seed % 9),
      success: reqs - (4 + (seed % 9)),
    });
  }
  return res;
}

export function getDemoHourly(): UsageHourPoint[] {
  const today = dayStr(0);
  const curHour = new Date().getHours();
  return Array.from({ length: 24 }, (_, hour) => {
    if (hour > curHour) {
      return { day: today, hour, requests: 0, prompt_tokens: 0, completion_tokens: 0, credit: 0, failed: 0, success: 0 };
    }
    const wave = Math.round(25 + 65 * Math.abs(Math.sin((hour + 2) / 4)));
    return {
      day: today,
      hour,
      requests: wave,
      prompt_tokens: wave * 4800,
      completion_tokens: wave * 1400,
      credit: Number((wave * 0.17).toFixed(2)),
      failed: hour % 5 === 0 ? 2 : 0,
      success: wave - (hour % 5 === 0 ? 2 : 0),
    };
  });
}

export function getDemoCreditsFlow(days: number): CreditsFlow {
  const count = Math.min(Math.max(days, 1), 30);
  const daily = Array.from({ length: count }, (_, idx) => {
    const offset = count - 1 - idx;
    const income = 240 + ((offset * 19) % 120);
    const expense = 155 + ((offset * 29) % 140);
    return {
      day: dayStr(offset),
      income,
      expense,
      net: Number((income - expense).toFixed(1)),
    };
  });
  return {
    days: count,
    from: dayStr(count - 1),
    to: dayStr(0),
    today: { income: 320, expense: 214.6, net: 105.4 },
    week: { income: 1980, expense: 1428.3, net: 551.7 },
    total: {
      income: daily.reduce((s, d) => s + d.income, 0),
      expense: Number(daily.reduce((s, d) => s + d.expense, 0).toFixed(1)),
      net: Number(daily.reduce((s, d) => s + d.net, 0).toFixed(1)),
    },
    daily,
    granularity: 'day',
  };
}

export function getDemoByModel(): UsageBreakdown[] {
  return [
    { name: 'claude-4-sonnet', requests: 612, prompt_tokens: 4_820_000, completion_tokens: 1_240_000, credit: 142.5, cost: 11.2, unpriced_requests: 0, tokens_per_sec: 72.4, throughput_samples: 580 },
    { name: 'deepseek-v3.2', requests: 384, prompt_tokens: 2_310_000, completion_tokens: 680_000, credit: 28.4, cost: 4.18, unpriced_requests: 0, tokens_per_sec: 94.1, throughput_samples: 370 },
    { name: 'glm-4.7', requests: 162, prompt_tokens: 1_120_000, completion_tokens: 310_000, credit: 12.1, cost: null, unpriced_requests: 162, tokens_per_sec: 81.5, throughput_samples: 150 },
    { name: 'claude-4-opus', requests: 78, prompt_tokens: 890_000, completion_tokens: 260_000, credit: 26.8, cost: 2.34, unpriced_requests: 0, tokens_per_sec: 48.2, throughput_samples: 72 },
    { name: 'deepseek-r1', requests: 50, prompt_tokens: 342_100, completion_tokens: 190_000, credit: 4.8, cost: 0.7, unpriced_requests: 0, tokens_per_sec: 63.0, throughput_samples: 48 },
  ];
}

export function getDemoByKey(): UsageBreakdown[] {
  return [
    { name: 'Claude Code 日常开发', requests: 724, prompt_tokens: 5_410_000, completion_tokens: 1_420_000, credit: 126.4, cost: 10.6, unpriced_requests: 42 },
    { name: 'Cursor / Codex 团队共用', requests: 488, prompt_tokens: 3_620_000, completion_tokens: 960_000, credit: 78.2, cost: 6.9, unpriced_requests: 112 },
    { name: '周末拼手气红包 #1', requests: 74, prompt_tokens: 452_100, completion_tokens: 130_000, credit: 10.0, cost: 0.92, unpriced_requests: 30 },
  ];
}

export function getDemoByAccount(): AccountUsageResponse {
  return {
    total: 4,
    truncated: false,
    from: dayStr(6),
    to: dayStr(0),
    items: [
      { day: dayStr(0), account: '星辰开发者(882190a1)', nickname: '星辰开发者', uid8: '882190a1', requests: 540, tokens: 4_120_000, credit: 96.2, cost: 8.1 },
      { day: dayStr(0), account: '极客小助手(773412b2)', nickname: '极客小助手', uid8: '773412b2', requests: 412, tokens: 3_190_000, credit: 68.5, cost: 5.9 },
      { day: dayStr(0), account: '云端架构师(551092c3)', nickname: '云端架构师', uid8: '551092c3', requests: 186, tokens: 1_240_000, credit: 28.1, cost: 2.6 },
      { day: dayStr(0), account: 'Global Dev Pro(9901aa22)', nickname: 'Global Dev Pro', uid8: '9901aa22', requests: 148, tokens: 932_100, credit: 21.8, cost: 1.82 },
    ],
  };
}

export function getDemoLogs(params?: Record<string, unknown>): Page<RequestLog> {
  const t = nowSec();
  const base: RequestLog[] = [
    {
      id: 9012, ts: t - 18, key_id: 1, key_name: 'Claude Code 日常开发', ip: '192.168.1.42',
      model: 'claude-4-sonnet', mapped_model: 'claude-4-sonnet', effort: 'high', channel: 'cli',
      status: 200, prompt_tokens: 18420, completion_tokens: 1280, cost: 0.14, latency_ms: 4820,
      first_token_ms: 610, first_frame_ms: 280, cache_hit_tokens: 14200, cache_miss_tokens: 4220, cache_write_tokens: 1200,
      ua: 'claude-code/1.0.51', error: null, stream: true, credit: 0.85, account: '星辰开发者(882190a1)',
    },
    {
      id: 9011, ts: t - 52, key_id: 2, key_name: 'Cursor / Codex 团队共用', ip: '10.0.0.21',
      model: 'deepseek-v3.2', mapped_model: 'deepseek-v3.2', effort: 'low', channel: 'vscode',
      status: 200, prompt_tokens: 9120, completion_tokens: 640, cost: 0.03, latency_ms: 2150,
      first_token_ms: 340, first_frame_ms: 190, cache_hit_tokens: 6800, cache_miss_tokens: 2320, cache_write_tokens: 0,
      ua: 'Cursor/0.49', error: null, stream: true, credit: 0.14, account: '极客小助手(773412b2)',
    },
    {
      id: 9010, ts: t - 125, key_id: 1, key_name: 'Claude Code 日常开发', ip: '192.168.1.42',
      model: 'gpt-4o', mapped_model: 'claude-4-sonnet', effort: null, channel: 'api',
      status: 200, prompt_tokens: 5400, completion_tokens: 890, cost: 0.07, latency_ms: 3180,
      first_token_ms: 490, first_frame_ms: 230, cache_hit_tokens: 3200, cache_miss_tokens: 2200, cache_write_tokens: 400,
      ua: 'openai-python/1.68', error: null, stream: true, credit: 0.42, account: '星辰开发者(882190a1)',
    },
    {
      id: 9009, ts: t - 260, key_id: 2, key_name: 'Cursor / Codex 团队共用', ip: '10.0.0.88',
      model: 'claude-4-sonnet', mapped_model: 'claude-4-sonnet', effort: 'max', channel: 'codex',
      status: 429, prompt_tokens: 0, completion_tokens: 0, cost: null, latency_ms: 920,
      first_token_ms: null, first_frame_ms: null, cache_hit_tokens: null, cache_miss_tokens: null, cache_write_tokens: null,
      ua: 'codex-cli/0.14', error: 'upstream 429: rate limit exceeded, cooling 420s', stream: true, credit: null, account: '云端架构师(551092c3)',
    },
    {
      id: 9008, ts: t - 410, key_id: 4, key_name: '周末拼手气红包 #1', ip: '112.97.44.19',
      model: 'glm-4.7', mapped_model: 'glm-4.7', effort: 'medium', channel: 'web',
      status: 200, prompt_tokens: 3210, completion_tokens: 512, cost: null, latency_ms: 1940,
      first_token_ms: 310, first_frame_ms: 165, cache_hit_tokens: 1800, cache_miss_tokens: 1410, cache_write_tokens: 0,
      ua: 'Mozilla/5.0', error: null, stream: true, credit: 0.08, account: '极客小助手(773412b2)',
    },
    {
      id: 9007, ts: t - 720, key_id: null, key_name: null, ip: '127.0.0.1',
      model: 'claude-4-opus', mapped_model: 'claude-4-opus', effort: 'high', channel: 'wb',
      status: 200, prompt_tokens: 1240, completion_tokens: 460, cost: 0.11, latency_ms: 4120,
      first_token_ms: 780, first_frame_ms: 310, cache_hit_tokens: 0, cache_miss_tokens: 1240, cache_write_tokens: 1240,
      ua: 'WorkBuddy-Playground', error: null, stream: true, credit: 0.65, account: '星辰开发者(882190a1)',
    },
    {
      id: 9006, ts: t - 1150, key_id: 1, key_name: 'Claude Code 日常开发', ip: '192.168.1.42',
      model: 'deepseek-r1', mapped_model: 'deepseek-r1', effort: 'high', channel: 'cli',
      status: 502, prompt_tokens: 0, completion_tokens: 0, cost: null, latency_ms: 5020,
      first_token_ms: null, first_frame_ms: null, cache_hit_tokens: null, cache_miss_tokens: null, cache_write_tokens: null,
      ua: 'claude-code/1.0.51', error: 'upstream socket timeout after 5s', stream: true, credit: null, account: null,
    },
  ];

  const q = String(params?.q ?? '').toLowerCase();
  const statusFilter = String(params?.status ?? '');
  let items = base;
  if (q) {
    items = items.filter(
      (i) =>
        (i.model ?? '').toLowerCase().includes(q) ||
        (i.key_name ?? '').toLowerCase().includes(q) ||
        i.ip.includes(q) ||
        (i.account ?? '').toLowerCase().includes(q),
    );
  }
  if (statusFilter === '2xx') items = items.filter((i) => i.status >= 200 && i.status < 300);
  if (statusFilter === '4xx') items = items.filter((i) => i.status >= 400 && i.status < 500);
  if (statusFilter === '5xx') items = items.filter((i) => i.status >= 500);
  return { total: items.length, items };
}

export function getDemoCatalog(realm: Realm): ModelCatalog {
  const models = realm === 'global'
    ? CATALOG_MODELS.filter((m) => ['claude-4-sonnet', 'claude-4-opus', 'gpt-5.2'].includes(m.id))
    : CATALOG_MODELS.filter((m) => m.id !== 'gpt-5.2');
  return {
    models,
    source: 'tencent',
    source_label: '演示模式 · 模拟腾讯实时模型目录',
    via: '星辰开发者',
    errors: [],
    cached: true,
    cache_age: 42,
    summary: {
      total: models.length,
      reasoning: models.filter((m) => m.supports_reasoning).length,
      large_context: models.filter((m) => m.context_length >= 128_000).length,
      max_context: Math.max(...models.map((m) => m.context_length)),
      series: Array.from(new Set(models.map((m) => m.series))),
      unique_ids: models.length,
    },
  };
}

export function getDemoPlaygroundModels(realm: Realm): PlaygroundModels {
  const cat = getDemoCatalog(realm);
  return {
    models: cat.models.map((m) => ({ id: m.id, name: m.name, efforts: m.efforts, series: m.series })),
    source: cat.source,
    source_label: cat.source_label,
  };
}

export function getDemoTapConfig(): TapConfigResponse {
  return {
    config: { enabled: demoState.tapEnabled, max_body: 524288, retention_days: 7, max_sessions: 500 },
    stats: {
      sessions: 12,
      turns: 46,
      prompt_tokens: 482_100,
      completion_tokens: 94_200,
      first_at: nowSec() - 86400 * 2,
      last_at: nowSec() - 95,
    },
  };
}

export function getDemoTapSessions(): { total: number; items: TapSession[] } {
  const t = nowSec();
  return {
    total: 3,
    items: [
      {
        id: 101, fingerprint: 'fp_cc_9981', key_id: 1, key_name: 'Claude Code 日常开发',
        client: 'claude-code', client_ua: 'claude-code/1.0.51', kind: 'main', parent_id: null, aux_count: 1,
        protocol: 'anthropic', model: 'claude-4-sonnet', started_at: t - 900, updated_at: t - 95,
        turns: 3, prompt_tokens: 42600, completion_tokens: 4810,
      },
      {
        id: 102, fingerprint: 'fp_cur_2201', key_id: 2, key_name: 'Cursor / Codex 团队共用',
        client: 'vscode', client_ua: 'Cursor/0.49.2', kind: 'main', parent_id: null, aux_count: 0,
        protocol: 'chat', model: 'deepseek-v3.2', started_at: t - 3600, updated_at: t - 2800,
        turns: 2, prompt_tokens: 19400, completion_tokens: 2120,
      },
      {
        id: 103, fingerprint: 'fp_resp_7731', key_id: 2, key_name: 'Cursor / Codex 团队共用',
        client: 'codex', client_ua: 'codex-cli/0.14.0', kind: 'main', parent_id: null, aux_count: 0,
        protocol: 'responses', model: 'claude-4-opus', started_at: t - 7200, updated_at: t - 6900,
        turns: 1, prompt_tokens: 8900, completion_tokens: 1450,
      },
    ],
  };
}

export function getDemoTapSessionDetail(id: number): TapSessionDetail {
  const sess = getDemoTapSessions().items.find((s) => s.id === id) ?? getDemoTapSessions().items[0];
  const t = nowSec();
  return {
    ...sess,
    items: [
      {
        id: id * 10 + 1, seq: 1, ts: t - 880, status: 200, stream: true, latency_ms: 2840, first_token_ms: 480,
        model: 'claude-3-5-sonnet', mapped_model: sess.model, prompt_tokens: 12200, completion_tokens: 1320,
        cache_hit_tokens: 0, cache_miss_tokens: 12200, cost: 0.08, error: null, truncated: false,
        protocol: sess.protocol, request_bytes: 18420, response_bytes: 4920,
      },
      {
        id: id * 10 + 2, seq: 2, ts: t - 420, status: 200, stream: true, latency_ms: 3420, first_token_ms: 520,
        model: 'claude-3-5-sonnet', mapped_model: sess.model, prompt_tokens: 15100, completion_tokens: 1810,
        cache_hit_tokens: 12200, cache_miss_tokens: 2900, cost: 0.06, error: null, truncated: false,
        protocol: sess.protocol, request_bytes: 24910, response_bytes: 6180,
      },
      {
        id: id * 10 + 3, seq: 3, ts: t - 95, status: 200, stream: true, latency_ms: 4100, first_token_ms: 590,
        model: 'claude-3-5-sonnet', mapped_model: sess.model, prompt_tokens: 15300, completion_tokens: 1680,
        cache_hit_tokens: 14100, cache_miss_tokens: 1200, cost: 0.05, error: null, truncated: false,
        protocol: sess.protocol, request_bytes: 29100, response_bytes: 5840,
      },
    ],
  };
}

export function getDemoTapTurn(turnId: number): TapTurn {
  const seq = turnId % 10;
  return {
    id: turnId,
    session_id: Math.floor(turnId / 10),
    seq,
    ts: nowSec() - 120,
    status: 200,
    stream: true,
    latency_ms: 3420,
    first_token_ms: 520,
    model: 'claude-3-5-sonnet',
    mapped_model: 'claude-4-sonnet',
    prompt_tokens: 15100,
    completion_tokens: 1810,
    cache_hit_tokens: 12200,
    cache_miss_tokens: 2900,
    cost: 0.06,
    error: null,
    truncated: false,
    protocol: 'anthropic',
    path: '/v1/messages',
    request_ok: true,
    request_raw: null,
    request: {
      headers: { 'x-api-key': 'wbk_li***', 'anthropic-version': '2023-06-01', 'user-agent': 'claude-code/1.0.51' },
      body: {
        model: 'claude-3-5-sonnet',
        max_tokens: 8192,
        stream: true,
        messages: [
          { role: 'user', content: '请检查 server/routers/accounts.py 的签到并发锁逻辑是否存在竞态。' },
          ...(seq >= 2 ? [{ role: 'assistant', content: '已检查完毕，发现文件锁在 reload 阶段可以进一步收窄粒度。' }, { role: 'user', content: '给出精简修复方案并补充单元测试。' }] : []),
        ],
      },
      upstream_body: {
        model: 'cn:claude-4-sonnet',
        max_tokens: 8192,
        stream: true,
        stream_options: { include_usage: true },
        reasoning_effort: 'high',
      },
    },
    response: { id: 'msg_demo_01', stop_reason: 'end_turn' },
    response_ok: true,
    response_raw: null,
    recon: {
      reasoning: '先定位 server/routers/accounts.py 中 checkin 锁的持有区间，确认文件写入与上游热加载的先后顺序。',
      text: '建议将文件锁作用域缩小到仅包裹 JSON 落盘操作，上游热加载放到锁释放后异步触发，可避免并发签到阻塞。',
      tool_calls: [{ id: 'toolu_01', name: 'read_file', arguments: '{"path":"server/routers/accounts.py","start":120}' }],
      finish: 'end_turn',
      events: 84,
      done: true,
    },
    usage: { prompt_tokens: 15100, completion_tokens: 1810, cache_hit_tokens: 12200, credit: 0.62 },
    summary: { messages: seq >= 2 ? 3 : 1, roles: { user: seq >= 2 ? 2 : 1, assistant: seq >= 2 ? 1 : 0 }, tools: 4, system_chars: 6420, tool_names: ['read_file', 'edit_file', 'run_command', 'grep'] },
    upstream_response: { model: 'cn:claude-4-sonnet', usage: { credit: 0.62 } },
    upstream_response_ok: true,
    upstream_recon: {
      reasoning: '先定位 server/routers/accounts.py 中 checkin 锁的持有区间。',
      text: '建议将文件锁作用域缩小到仅包裹 JSON 落盘操作，上游热加载放到锁释放后异步触发。',
      tool_calls: [{ id: 'toolu_01', name: 'read_file', arguments: '{"path":"server/routers/accounts.py","start":120}' }],
      finish: 'stop',
    },
    client_response: { type: 'message', stop_reason: 'end_turn' },
    client_response_ok: true,
    client_response_raw: null,
    client_recon: null,
    passthrough: false,
    client_protocol: 'anthropic',
    trace_id: 'trc_9a82f1b4c3d0',
  };
}

export function getDemoTapDiff(beforeId: number, afterId: number): TapDiff {
  return {
    before: { id: beforeId, seq: beforeId % 10, ts: nowSec() - 880, model: 'claude-4-sonnet' },
    after: { id: afterId, seq: afterId % 10, ts: nowSec() - 420, model: 'claude-4-sonnet' },
    params: [{ key: 'max_tokens', before: '4096', after: '8192' }],
    system: { changed: false, before_chars: 6420, after_chars: 6420, before: '', after: '' },
    messages: {
      before_total: 1,
      after_total: 3,
      common: 1,
      added: [
        { index: 1, role: 'assistant', preview: '已检查完毕，发现文件锁在 reload 阶段可以进一步收窄粒度。', chars: 31 },
        { index: 2, role: 'user', preview: '给出精简修复方案并补充单元测试。', chars: 16 },
      ],
      removed: [],
      changed: [],
    },
    tools: { added: [], removed: [], changed: [] },
    summary: { params: 1, system: 0, added: 2, removed: 0, changed: 0, tools: 0 },
  };
}

export function getDemoRedPacketDetail(id: number): RedPacketDetail {
  const pkt = demoState.redPackets.find((p) => p.id === id) ?? demoState.redPackets[0];
  return {
    ...pkt,
    items: Array.from({ length: pkt.shares }, (_, idx) => ({
      key_id: 100 + idx,
      prefix: `wbk_pkt_${id}${idx}a9`,
      amount: Math.round(pkt.total_amount / pkt.shares),
      enabled: !pkt.revoked,
      used_tokens: idx < pkt.claimed ? 140_000 * (idx + 1) : 0,
      used_credit: idx < pkt.claimed ? Number((12.4 * (idx + 1)).toFixed(1)) : 0,
    })),
  };
}

export function getDemoCheckinLogs(): CheckinLogPage {
  const t = nowSec();
  return {
    total: 4,
    local_total: 2,
    auto_total: 2,
    items: [
      { id: 1, ts: t - 3600, uid: '882190a1c4d2e990', nickname: '星辰开发者', source: 'auto', kind: 'checkin', success: true, code: 0, message: '签到成功 +30 积分', auto: true },
      { id: 2, ts: t - 7200, uid: '551092c3a81244fa', nickname: '云端架构师', source: 'manual', kind: 'checkin', success: true, code: 0, message: '签到成功 +30 积分', auto: false },
      { id: 3, ts: t - 10800, uid: '339011d477bc1109', nickname: '测试备用号', source: 'auto', kind: 'keepalive', success: true, code: 0, message: '保活 Token 刷新成功', auto: true },
      { id: 4, ts: t - 14400, uid: '119822e5f0218821', nickname: '过期警示号', source: 'manual-batch', kind: 'checkin', success: false, code: 401, message: '登录态失效，请重登', auto: false },
    ],
  };
}

export function getDemoTaskLogs(): TaskLogResponse {
  const t = nowSec();
  return {
    total: 5,
    logs: [
      { id: 1, ts: t - 1800, uid: '882190a1', nickname: '星辰开发者', kind: 'travel', level: 'credit', credits: 80, message: 'cat travel reward claimed +80', message_cn: '猫猫旅行归来，领取 80 积分' },
      { id: 2, ts: t - 3600, uid: '882190a1', nickname: '星辰开发者', kind: 'checkin', level: 'credit', credits: 30, message: 'daily checkin ok +30', message_cn: '每日自动签到成功，+30 积分' },
      { id: 3, ts: t - 5400, uid: '773412b2', nickname: '极客小助手', kind: 'activity', level: 'credit', credits: 120, message: 'activity compensation +120', message_cn: '活动补偿领取成功，+120 积分' },
      { id: 4, ts: t - 9200, uid: '551092c3', nickname: '云端架构师', kind: 'keepalive', level: 'ok', credits: 0, message: 'token keepalive refreshed', message_cn: '凭据保活续期完成' },
      { id: 5, ts: t - 14000, uid: '119822e5', nickname: '过期警示号', kind: 'checkin', level: 'error', credits: 0, message: 'http 401 unauthorized', message_cn: '签到失败：登录态已过期 (401)' },
    ],
    stats: {
      total: 5,
      total_credits: 230,
      by_kind: {
        travel: { count: 1, credits: 80 },
        checkin: { count: 2, credits: 30 },
        activity: { count: 1, credits: 120 },
        keepalive: { count: 1, credits: 0 },
      },
    },
    kinds: { travel: '猫猫旅行', checkin: '每日签到', activity: '活跃/补偿', keepalive: '凭据保活' },
    collector: { at: t - 300, parsed: 128, added: 5 },
  };
}

export function getDemoTaskRunStatus(): TaskRunStatus {
  return {
    running: false,
    mode: 'claim',
    target: 'ALL',
    group: '',
    started_at: nowSec() - 7200,
    finished_at: nowSec() - 7165,
    exit_code: 0,
    timed_out: false,
    error: '',
    lines: [
      '[INFO] 开始扫描默认主池 5 个国内版账号...',
      '[OK] 星辰开发者: 已认领 2 项成长任务奖励 (+100 积分)',
      '[OK] 极客小助手: 已认领 1 项成长任务奖励 (+50 积分)',
      '[SKIP] 过期警示号: 凭据失效，已跳过',
      '[DONE] 执行完成，耗时 35s',
    ],
    tasks: [
      { code: 'Daily_Code_Task', state: 'claimed', line: '已领取 100 积分奖励', count: 2 },
      { code: 'Weekly_Streak', state: 'pending', line: '等待满足连续 3 天条件', count: 1 },
    ],
    available: true,
    unavailable_reason: '',
    schedule: { enabled: true, hours: [9, 21] },
  };
}

export function getDemoIpLogs(): IpAccessLog[] {
  const t = nowSec();
  return [
    { id: 1, ts: t - 210, ip: '45.142.212.18', path: '/v1/chat/completions', blocked: true, ua: 'python-requests/2.31', reason: 'ip_blocked' },
    { id: 2, ts: t - 940, ip: '185.220.101.4', path: '/v1/models', blocked: true, ua: 'curl/8.4.0', reason: 'invalid_key' },
    { id: 3, ts: t - 3100, ip: '192.168.1.42', path: '/v1/messages', blocked: false, ua: 'claude-code/1.0.51', reason: null },
  ];
}

export function getDemoAuditLogs(): AuditLogPage {
  const t = nowSec();
  return {
    total: 4,
    items: [
      { id: 1, ts: t - 600, actor: 'admin', action: 'reveal_key', target: 'Claude Code 日常开发', detail: '管理员查看明文密钥', ip: '192.168.1.42' },
      { id: 2, ts: t - 2400, actor: 'admin', action: 'checkin_all', target: '默认主池', detail: '批量签到 4/5 成功', ip: '192.168.1.42' },
      { id: 3, ts: t - 5400, actor: 'admin', action: 'login', target: 'admin', detail: '来源 192.168.1.42', ip: '192.168.1.42' },
      { id: 4, ts: t - 86400, actor: 'admin', action: 'create_red_packet', target: '周末研发团建积分红包', detail: '1000 积分 / 10 份', ip: '192.168.1.42' },
    ],
  };
}

export function getDemoProxyRoutes(): ProxyRouteList {
  return {
    routes: demoState.proxyRoutes,
    default: 'hk-edge-01',
    schemes: ['http', 'https', 'socks5'],
    bound_total: 3,
    pool: {
      enabled: true,
      strategy: 'round_robin',
      interval_seconds: 300,
      strategies: ['priority', 'round_robin', 'random', 'least_connections'],
      routes_total: demoState.proxyRoutes.length,
      routes_enabled: demoState.proxyRoutes.filter((r) => r.enabled).length,
    },
  };
}

export function getDemoPgStatus(): PgSyncStatus {
  return {
    running: false,
    kind: 'export',
    ok: true,
    step: '同步完成',
    percent: 100,
    tables_total: 11,
    tables_done: 11,
    rows: 18420,
    logs: [
      { ts: nowSec() - 2105, level: 'info', text: '连接 PostgreSQL 16.4 成功' },
      { ts: nowSec() - 2100, level: 'info', text: '全量推送 11 张表共 18,420 行完成' },
    ],
    started_at: nowSec() - 2110,
    finished_at: nowSec() - 2100,
  };
}

export function getDemoDbStatus(): DatabaseStatus {
  return {
    db_bytes: 28_410_240,
    wal_bytes: 1_240_000,
    shm_bytes: 32_768,
    tables: {
      request_logs: 14820,
      tap_turns: 46,
      checkin_logs: 312,
      account_risk_events: 8,
      task_logs: 590,
    },
    last: {
      kind: 'prune',
      at: nowSec() - 10800,
      ok: true,
      before_bytes: 34_200_000,
      after_bytes: 28_410_240,
      saved_bytes: 5_789_760,
      duration_ms: 420,
    },
  };
}

export function getDemoWatchdog(): WatchdogStatus {
  return {
    config: {
      enabled: demoState.watchdogEnabled,
      interval_minutes: 30,
      targets: [
        { name: 'CodeBuddy 官网活动页', url: 'https://copilot.tencent.com', kind: 'assets', enabled: true },
        { name: 'WorkBuddy 定价与公告', url: 'https://www.codebuddy.cn', kind: 'html', enabled: true },
      ],
      notify_on: 'claimable',
      scan_compensation: true,
      auto_claim: false,
      llm: { enabled: true, base_url: 'http://127.0.0.1:7864/v1', api_key: '********', model: 'deepseek-v3.2', timeout_seconds: 60 },
      mail: { enabled: false, host: 'smtp.qq.com', port: 465, security: 'ssl', username: '', password: '', from: '', to: [], subject_prefix: '[WorkBuddy]' },
      qq: { enabled: true, base_url: 'http://127.0.0.1:6185', api_key: '********', umo: 'qq_official:GroupMessage:demo', timeout_seconds: 15 },
    },
    state: {
      last_run_at: nowSec() - 1400,
      last_result: {
        ok: true,
        trigger: 'schedule',
        changed: [],
        targets: [
          { name: 'CodeBuddy 官网活动页', url: 'https://copilot.tencent.com', status: 'unchanged', lines: 1842 },
          { name: 'WorkBuddy 定价与公告', url: 'https://www.codebuddy.cn', status: 'unchanged', lines: 612 },
        ],
      },
    },
    due: false,
    next_run_at: nowSec() + 400,
  };
}

export function getDemoVersions(): Versions {
  return {
    manager: 'v2.12.4',
    upstream_connected: true,
    upstream_accounts: demoState.accounts.length,
    upstream_dir: '/app/upstream',
  };
}

export function getDemoUpdateCheck(): UpdateCheck {
  return {
    checked_at: nowSec() - 600,
    cached: true,
    manager: {
      current: 'v2.12.4',
      latest: 'v2.12.4',
      has_update: false,
      error: '',
      url: 'https://github.com/ithtelab/workbuddy-manager/releases',
      release_notes: '优化移动端接口响应、新增数据库维护与调用轨迹对比功能。',
      published_at: new Date(Date.now() - 86400 * 2 * 1000).toISOString(),
    },
    upstream: {
      current: 'a91f20c',
      latest: 'a91f20c',
      has_update: false,
      error: '',
      date: dayStr(2),
      subject: 'fix: improve rate-limit cooldown accuracy',
    },
    has_any: false,
  };
}

export function getDemoUpdateStatus(): UpdateStatus {
  return {
    available: true,
    in_container: true,
    can_update_upstream: false,
    running: false,
    ok: true,
    step: '空闲',
    logs: [],
    version: 'v2.12.4',
  };
}

export function getDemoChangelog(): Changelog {
  return {
    available: true,
    current: 'v2.12.4',
    versions: [
      {
        version: 'v2.12.4',
        date: dayStr(2),
        unreleased: false,
        sections: [
          {
            title: '新增',
            items: [
              { level: 0, text: '新增数据库周期维护与手动在线压缩（SQLite VACUUM）' },
              { level: 0, text: '调用轨迹新增客户端视角与网关改写视角切换及逐轮 Diff' },
            ],
          },
          {
            title: '修复',
            items: [{ level: 0, text: '修复 401 失效账号的积分快照残留显示问题' }],
          },
        ],
      },
      {
        version: 'v2.12.0',
        date: dayStr(12),
        unreleased: false,
        sections: [
          {
            title: '新增',
            items: [
              { level: 0, text: '支持多上游账号池分组与密钥分组绑定' },
              { level: 0, text: '支持页面改版监控（Watchdog）与 QQ / 邮件通知' },
            ],
          },
        ],
      },
    ],
  };
}

export function startDemoQr(realm: Realm, uid?: string): AuthStartResult {
  demoState.qrPollCount = 0;
  const targetAcc = uid ? demoState.accounts.find((a) => a.uid === uid) : undefined;
  return {
    state: `demo_state_${Date.now()}`,
    authUrl: `https://copilot.tencent.com/login/qr?demo_state=${Date.now()}&realm=${realm}`,
    realm,
    target: targetAcc
      ? {
          uid: targetAcc.uid,
          nickname: targetAcc.nickname,
          realm: targetAcc.realm ?? 'cn',
          file: targetAcc.file,
          panel_disabled: !!targetAcc.disabled_by_panel,
        }
      : undefined,
  };
}

export function pollDemoQr(realm: Realm): AuthPollResult {
  demoState.qrPollCount += 1;
  if (demoState.qrPollCount >= 3) {
    const newUid = `${Math.floor(10000000 + Math.random() * 89999999)}abcd`;
    const newAcc: Account = {
      file: `workbuddy_${newUid.slice(0, 8)}.json`,
      uid: newUid,
      nickname: `新扫码账号 ${newUid.slice(0, 4)}`,
      enterprise_id: '',
      expires_at: nowSec() + 86400 * 30,
      ttl_seconds: 86400 * 30,
      is_expired: false,
      remain_seconds: 86400 * 30,
      credits: 1000,
      healthy: true,
      disabled: false,
      in_flight: 0,
      cooling: false,
      checkin_today: nowSec(),
      success_count: 0,
      err_total: 0,
      source: 'file',
      in_pool: true,
      realm,
      checkin_supported: realm === 'cn',
      weight: 1,
    };
    demoState.accounts.unshift(newAcc);
    return {
      status: 'success',
      uid: newAcc.uid,
      nickname: newAcc.nickname,
      updated: false,
      realm,
    };
  }
  return { status: 'waiting' };
}

export function createDemoKey(body: Partial<ApiKey>): ApiKey {
  const id = Math.max(0, ...demoState.keys.map((k) => k.id)) + 1;
  const rand = Math.random().toString(16).slice(2, 10);
  const fullKey = `wbk_live_${rand}${Math.random().toString(16).slice(2, 18)}`;
  const item: ApiKey = {
    id,
    name: body.name || `新建密钥 #${id}`,
    prefix: fullKey.slice(0, 13),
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
    key: fullKey,
  };
  demoState.keys.unshift(item);
  return item;
}

export function createDemoToken(body: { name: string; scope: 'readonly' | 'admin'; expires_at: number | null }): CreatedApiToken {
  const id = Math.max(0, ...demoState.apiTokens.map((t) => t.id)) + 1;
  const token = `wbt_${body.scope === 'admin' ? 'ad' : 'ro'}_${Math.random().toString(16).slice(2, 18)}`;
  const created: CreatedApiToken = {
    id,
    name: body.name,
    prefix: token.slice(0, 12),
    scope: body.scope,
    enabled: true,
    expires_at: body.expires_at,
    created_at: nowSec(),
    created_by: 'admin',
    last_used_at: null,
    last_used_ip: null,
    token,
  };
  demoState.apiTokens.unshift(created);
  return created;
}

export function createDemoRedPacket(body: {
  title: string;
  quota_kind: 'credit' | 'token';
  total_amount: number;
  shares: number;
  mode: 'lucky' | 'even';
  ttl_days: number | null;
  models: string[];
}): CreatedRedPacket {
  const id = Math.max(0, ...demoState.redPackets.map((r) => r.id)) + 1;
  const code = `rp_demo_${Math.random().toString(16).slice(2, 14)}`;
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
    created_by: 'admin',
    created_at: nowSec(),
    expires_at,
    claimed: 0,
    revoked: false,
  };
  demoState.redPackets.unshift(pkt);
  const keys: ApiKey[] = Array.from({ length: body.shares }, (_, idx) => {
    const raw = `wbk_pkt_${Math.random().toString(16).slice(2, 18)}`;
    return {
      id: 500 + id * 10 + idx,
      name: `${body.title} #${idx + 1}`,
      prefix: raw.slice(0, 13),
      enabled: true,
      expires_at,
      max_ips: 3,
      ip_allowlist: [],
      models: body.models,
      realm: 'cn',
      quota: body.quota_kind === 'token' ? Math.round(body.total_amount / body.shares) : null,
      used_tokens: 0,
      quota_credit: body.quota_kind === 'credit' ? Math.round(body.total_amount / body.shares) : 0,
      used_credit: 0,
      daily_quota: 0,
      daily_used_tokens: 0,
      packet_id: id,
      created_at: nowSec(),
      last_used_at: null,
      key: raw,
    };
  });
  return {
    id,
    title: body.title,
    quota_kind: body.quota_kind,
    total_amount: body.total_amount,
    shares: body.shares,
    mode: body.mode,
    models: body.models,
    code,
    created_at: pkt.created_at,
    expires_at,
    keys,
  };
}
