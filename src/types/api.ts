export type Role = 'admin' | 'viewer';
export type Realm = 'cn' | 'global';
export type AuthMode = 'local' | 'session' | 'token' | 'demo';

export interface ServerProfile {
  id: string;
  name: string;
  baseUrl: string;
  authMode: AuthMode;
  username?: string;
  apiToken?: string;
  sessionCookie?: string;
  lastUsedAt: number;
}

export interface Me {
  username: string;
  role: Role;
}

export interface RefreshRisk {
  until: number;
  last_failure_at: number;
  failures: number;
  needs_review: boolean;
  retry_after_sec: number;
  paused: boolean;
}

export interface AccountRateLimit {
  model: string;
  until?: string;
  reset_at?: string;
  reason?: string;
}

export interface Account {
  added_at?: number | null;
  refresh_risk?: RefreshRisk | null;
  proxy?: string;
  weight?: number;
  skip_tasks?: boolean;
  ttl_seconds?: number | null;
  issued_at?: number | null;
  file: string;
  uid: string;
  nickname: string;
  enterprise_id: string;
  expires_at: number;
  is_expired: boolean;
  remain_seconds: number;
  credits?: number | null;
  healthy?: boolean | null;
  disabled?: boolean | null;
  disabled_reason?: string | null;
  in_flight?: number | null;
  cooling?: boolean | null;
  cool_remaining_sec?: number | null;
  note?: string;
  checkin_today?: number | null;
  rate_limited_models?: AccountRateLimit[];
  success_count?: number | null;
  err_total?: number | null;
  breaker_fails?: number | null;
  degrade_until?: string | null;
  consecutive_fails?: number | null;
  last_success?: string | null;
  last_used?: number | null;
  source: 'file' | 'pool';
  in_pool?: boolean;
  poolUnknown?: boolean;
  invalid_reason?: string;
  needs_relogin?: boolean;
  disabled_by_panel?: boolean;
  manual_disabled?: boolean | null;
  manual_reason?: string;
  realm?: Realm;
  checkin_supported?: boolean;
  domain?: string;
}

export interface AccountsResponse {
  total: number;
  accounts: Account[];
  pool_synced?: number;
  pool_available?: boolean;
  upstream?: { id: number | null; name: string; is_default: boolean };
  auth_dir?: string;
  manageable?: boolean;
}

export interface AccountRiskEvent {
  id: string;
  uid: string;
  nickname: string;
  note?: string;
  group: string;
  realm: string;
  operation: string;
  http_status: number;
  ts: number;
  historical: boolean;
  acknowledged: boolean;
  paused: boolean | null;
  action_error: string;
  pause_until: number;
  needs_review: boolean;
  failures: number;
  detail?: string;
  detail_cn?: string;
  severity?: 'critical' | 'warning' | 'info';
}

export interface AuthStartResult {
  state: string;
  authUrl: string;
  realm: Realm;
  target?: {
    uid: string;
    nickname: string;
    realm: Realm;
    file: string;
    panel_disabled: boolean;
  };
}

export interface AuthPollResult {
  status: 'waiting' | 'success' | 'expired' | 'invalid' | 'realm_mismatch' | 'account_mismatch';
  uid?: string;
  nickname?: string;
  updated?: boolean;
  realm?: Realm;
  region_note?: string;
  expected?: Realm;
  got?: Realm;
  expected_uid?: string;
  expected_name?: string;
  revive?: {
    attempted: boolean;
    ok: boolean;
    still_disabled?: boolean | null;
    pending?: boolean;
    message?: string;
  };
}

export interface CreditExpiry {
  at: number;
  amount: number;
}

export interface CreditsMeta {
  cached: boolean;
  cache_age: number | null;
  message?: string;
  expiries?: CreditExpiry[];
}

export interface PoolCounts {
  total: number;
  healthy: number;
  cooling: number;
  disabled: number;
  in_flight_full: number;
}

export interface UpstreamStatus {
  connected: boolean;
  accounts?: Record<string, unknown>[];
  cooling?: number;
  disabled?: number;
  healthy?: number;
  total?: number;
  in_flight_full?: number;
  realm_totals?: Record<string, PoolCounts>;
  redis_mode?: string;
  sticky_sessions?: number;
  error?: string;
}

export interface UpstreamEndpoint {
  id: number | null;
  name: string;
  base_url: string;
  has_key: boolean;
  api_key_masked: string;
  note: string;
  enabled: boolean;
  is_default: boolean;
  auth_dir: string;
  container: string;
  bound_keys: number;
  created_at?: number | null;
  updated_at?: number | null;
}

export interface UpstreamWrite {
  name: string;
  base_url: string;
  api_key?: string;
  note?: string;
  enabled?: boolean;
  auth_dir?: string;
  container?: string;
}

export interface ApiKey {
  id: number;
  name: string;
  prefix: string;
  enabled: boolean;
  expires_at: number | null;
  max_ips: number;
  ip_allowlist: string[];
  models: string[];
  realm: 'cn' | 'global' | '';
  quota: number | null;
  used_tokens: number;
  quota_credit: number;
  used_credit: number;
  daily_quota: number;
  daily_used_tokens: number;
  upstream_id?: number | null;
  packet_id: number | null;
  created_at: number;
  last_used_at: number | null;
  key?: string;
}

export interface ApiToken {
  id: number;
  name: string;
  prefix: string;
  scope: 'readonly' | 'admin';
  enabled: boolean;
  expires_at: number | null;
  created_at: number;
  created_by: string;
  last_used_at: number | null;
  last_used_ip: string | null;
}

export interface CreatedApiToken extends ApiToken {
  token: string;
}

export interface RequestLog {
  id: number;
  ts: number;
  key_id: number | null;
  key_name: string | null;
  ip: string;
  model: string | null;
  mapped_model: string | null;
  effort: string | null;
  channel: string | null;
  status: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost: number | null;
  latency_ms: number;
  first_token_ms: number | null;
  first_frame_ms: number | null;
  cache_hit_tokens: number | null;
  cache_miss_tokens: number | null;
  cache_write_tokens: number | null;
  ua: string | null;
  error: string | null;
  stream: boolean;
  credit: number | null;
  account: string | null;
}

export interface Page<T> {
  total: number;
  items: T[];
}

export interface UsagePoint {
  day: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  credit: number;
  cost: number | null;
  unpriced_requests: number;
  failed?: number;
  success?: number;
}

export interface UsageHourPoint {
  day: string;
  hour: number;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  credit: number;
  failed: number;
  success?: number;
}

export interface CreditsFlowPoint {
  day: string;
  income: number;
  expense: number;
  net: number;
}

export interface CreditsFlow {
  days: number;
  from: string;
  to: string;
  today: { income: number; expense: number; net: number };
  week: { income: number; expense: number; net: number };
  total: { income: number; expense: number; net: number };
  daily: CreditsFlowPoint[];
  granularity?: 'day' | 'hour';
}

export interface UsageBreakdown {
  name: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  credit: number;
  cost: number | null;
  unpriced_requests: number;
  tokens_per_sec?: number | null;
  throughput_samples?: number;
}

export interface AccountUsageRow {
  day: string;
  account: string;
  nickname: string;
  uid8: string;
  requests: number;
  tokens: number;
  credit: number;
  cost: number | null;
}

export interface AccountUsageResponse {
  items: AccountUsageRow[];
  total: number;
  truncated: boolean;
  from: string;
  to: string;
}

export interface StatsRealtime {
  available: boolean;
  client_inflight?: number;
  error?: string;
  days: number;
  updated_at: number;
  rpm_60: number;
  rpm_5m: number;
  rpm_3m: number;
  peaks: { concurrency: number; rpm: number; samples: number };
  series: {
    window: number;
    step: number;
    start: number;
    end: number;
    rpm: number[];
    concurrency: number[];
  };
  inflight?: number;
  busy_accounts?: number;
  accounts_total?: number;
  per_account_limit?: number;
  per_account_limit_global?: number;
  capacity?: number | null;
  full_accounts?: number;
  healthy?: number;
  sticky?: number;
}

export interface StatsSummary {
  today_requests: number;
  today_tokens: number;
  today_credit: number;
  week_credit: number;
  total_credit: number;
  today_cost: number | null;
  week_cost: number | null;
  total_cost: number | null;
  today_unpriced: number;
  week_unpriced: number;
  total_unpriced: number;
  cost_currency: string;
  week_requests: number;
  week_tokens: number;
  total_requests: number;
  total_tokens: number;
  active_keys: number;
  top_model: string | null;
  usage_health?: { ok: boolean; detail: string; logs_today?: number };
  failures?: {
    today_4xx: number;
    today_5xx: number;
    week_4xx: number;
    week_5xx: number;
  };
}

export interface CatalogModel {
  id: string;
  name: string;
  context_length: number;
  max_output_tokens: number;
  efforts: string[];
  description?: string;
  credits?: string;
  vendor?: string;
  tags?: string[];
  is_default?: boolean;
  supports_reasoning?: boolean;
  supports_tool_call?: boolean;
  only_reasoning?: boolean;
  default_effort: string;
  supports_images: boolean | null;
  native_modality?: 'text' | 'multimodal' | 'router' | 'unknown';
  series: string;
}

export interface ModelCatalog {
  models: CatalogModel[];
  source: 'tencent' | 'upstream' | 'none';
  source_label: string;
  via: string;
  errors: string[];
  cached: boolean;
  cache_age: number;
  summary: {
    total: number;
    reasoning: number;
    large_context: number;
    max_context: number;
    series: string[];
    unique_ids: number;
  };
}

export interface PlaygroundModel {
  id: string;
  name: string;
  efforts: string[];
  series: string;
}

export interface PlaygroundModels {
  models: PlaygroundModel[];
  source: 'tencent' | 'upstream' | 'none';
  source_label: string;
}

export interface TapConfig {
  enabled: boolean;
  max_body: number;
  retention_days: number;
  max_sessions: number;
}

export interface TapStats {
  sessions: number;
  turns: number;
  prompt_tokens: number;
  completion_tokens: number;
  first_at: number | null;
  last_at: number | null;
}

export interface TapConfigResponse {
  config: TapConfig;
  stats: TapStats;
}

export interface TapSession {
  id: number;
  fingerprint: string;
  key_id: number | null;
  key_name: string | null;
  client: string | null;
  client_ua?: string | null;
  kind: string;
  parent_id: number | null;
  aux_count?: number;
  protocol: string;
  model: string | null;
  started_at: number;
  updated_at: number;
  turns: number;
  prompt_tokens: number;
  completion_tokens: number;
}

export interface TapTurnBrief {
  id: number;
  seq: number;
  ts: number;
  status: number | null;
  stream: boolean;
  latency_ms: number | null;
  first_token_ms: number | null;
  model: string | null;
  mapped_model: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cache_hit_tokens: number | null;
  cache_miss_tokens: number | null;
  cost: number | null;
  error: string | null;
  truncated: boolean;
  protocol: string | null;
  request_bytes: number;
  response_bytes: number;
}

export interface TapSessionDetail extends TapSession {
  items: TapTurnBrief[];
  aux?: { id: number; kind: string; ts: number; model: string | null }[];
}

export interface TapRecon {
  text: string;
  reasoning: string;
  tool_calls: { id: string; name: string; arguments: string }[];
  finish?: string | null;
  events?: number;
  done?: boolean;
}

export interface TapTurn extends Omit<TapTurnBrief, 'request_bytes' | 'response_bytes'> {
  session_id: number;
  path: string | null;
  request: Record<string, unknown> | null;
  request_ok: boolean;
  request_raw: string | null;
  response: unknown;
  response_ok: boolean;
  response_raw: string | null;
  recon: TapRecon;
  usage: Record<string, unknown>;
  summary: {
    messages: number;
    roles: Record<string, number>;
    tools: number;
    system_chars: number;
    tool_names: string[];
  };
  upstream_response: unknown;
  upstream_response_ok: boolean;
  upstream_recon: TapRecon;
  client_response: unknown;
  client_response_ok: boolean;
  client_response_raw: string | null;
  client_recon: TapRecon | null;
  passthrough: boolean;
  client_protocol: string;
  trace_id?: string | null;
}

export interface TapDiff {
  before: { id: number; seq: number; ts: number; model: string | null };
  after: { id: number; seq: number; ts: number; model: string | null };
  params: { key: string; before: string | null; after: string | null }[];
  system: {
    changed: boolean;
    before_chars: number;
    after_chars: number;
    before: string;
    after: string;
  };
  messages: {
    before_total: number;
    after_total: number;
    common: number;
    added: { index: number; role: string; preview: string; chars: number }[];
    removed: { index: number; role: string; preview: string }[];
    changed: { index: number; role: string; before: string; after: string }[];
  };
  tools: {
    added: string[];
    removed: string[];
    changed: { name: string; before: string; after: string }[];
  };
  summary: {
    params: number;
    system: number;
    added: number;
    removed: number;
    changed: number;
    tools: number;
  };
}

export type RedPacketKind = 'credit' | 'token';
export type RedPacketMode = 'lucky' | 'even';

export interface RedPacket {
  id: number;
  title: string;
  quota_kind: RedPacketKind;
  total_amount: number;
  shares: number;
  mode: RedPacketMode;
  models: string[];
  code: string;
  created_by: string;
  created_at: number;
  expires_at: number;
  claimed: number;
  revoked: boolean;
}

export interface RedPacketItem {
  key_id: number;
  prefix: string;
  amount: number;
  enabled: boolean;
  used_tokens: number;
  used_credit: number;
}

export interface RedPacketDetail extends RedPacket {
  items: RedPacketItem[];
}

export interface CreatedRedPacket {
  id: number;
  title: string;
  quota_kind: RedPacketKind;
  total_amount: number;
  shares: number;
  mode: RedPacketMode;
  models: string[];
  code: string;
  created_at: number;
  expires_at: number;
  keys: ApiKey[];
}

export interface CheckinLog {
  id: number;
  ts: number;
  uid: string;
  nickname: string;
  source: string;
  kind: string;
  success: boolean;
  code: number | null;
  message: string;
  auto?: boolean;
}

export interface CheckinLogPage {
  items: CheckinLog[];
  total: number;
  local_total?: number;
  auto_total?: number;
}

export interface TaskLog {
  id: number;
  ts: number;
  uid: string;
  kind: string;
  level: string;
  credits: number;
  message: string;
  message_cn?: string;
  nickname?: string;
}

export interface TaskLogResponse {
  logs: TaskLog[];
  total: number;
  stats: {
    by_kind: Record<string, { count: number; credits: number }>;
    total: number;
    total_credits: number;
  };
  kinds: Record<string, string>;
  collector: { at?: number; parsed?: number; added?: number; error?: string };
}

export interface TaskRunStatus {
  running: boolean;
  mode: string;
  target: string;
  group?: string;
  started_at: number;
  finished_at: number;
  exit_code: number | null;
  timed_out: boolean;
  error: string;
  lines: string[];
  tasks?: { code: string; state: 'pending' | 'claimed' | 'skipped' | 'failed'; line: string; count: number }[];
  available: boolean;
  unavailable_reason: string;
  schedule: { enabled?: boolean; hours?: number[] };
}

export interface RefreshPlan {
  enabled: boolean;
  interval_days: number;
  hour: number;
  last_run: number;
  next_run: number | null;
}

export type DailyTask = 'checkin' | 'compensation' | 'claim' | 'full';

export interface DailyTaskConfig {
  enabled: boolean;
  hour: number;
  last_run: string;
}

export interface DailyPlan {
  checkin: DailyTaskConfig;
  compensation: DailyTaskConfig;
  claim: DailyTaskConfig;
  full: DailyTaskConfig;
}

export interface IpRule {
  id: number;
  kind: 'allow' | 'deny';
  cidr: string;
  note: string;
  created_at: number;
}

export interface IpAccessLog {
  id: number;
  ts: number;
  ip: string;
  path: string;
  blocked: boolean;
  ua: string | null;
  reason?: string | null;
}

export interface SecurityConfig {
  enabled: boolean;
  mode: 'whitelist' | 'blacklist';
}

export interface AuditLog {
  id: number;
  ts: number;
  actor: string;
  action: string;
  target: string;
  detail: string;
  ip: string;
}

export interface AuditLogPage {
  items: AuditLog[];
  total: number;
}

export interface UserItem {
  username: string;
  role: Role;
}

export interface UpstreamConfig {
  available?: boolean;
  reload_hint?: string;
  config_path?: string;
  error?: string;
  listen?: string;
  api_key_masked?: string;
  auth_dir?: string;
  reasoning_as_content?: boolean;
  schedule?: Record<string, unknown>;
  pool?: Record<string, unknown>;
  cooldown?: Record<string, unknown>;
  features?: Record<string, unknown>;
  session_sticky?: Record<string, unknown>;
  global?: Record<string, unknown>;
  admin?: Record<string, unknown>;
  upstash?: { url: string; has_token: boolean; token_masked: string };
}

export interface ProxyRoute {
  name: string;
  scheme: string;
  host: string;
  port: number | null;
  has_auth: boolean;
  masked: string;
  bound: number;
  enabled: boolean;
  weight: number;
  bound_names?: string[];
  shared_warning?: boolean;
  probe?: { ok: boolean; ms: number; at: number; exit_ip?: string; error?: string } | null;
}

export interface ProxyRouteList {
  routes: ProxyRoute[];
  default: string;
  schemes: string[];
  bound_total: number;
  pool: {
    enabled: boolean;
    strategy: 'priority' | 'round_robin' | 'random' | 'least_connections';
    interval_seconds: number;
    strategies: string[];
    routes_total: number;
    routes_enabled: number;
  };
}

export interface ProxySettings {
  http_proxy: string;
  update_proxy: string;
  http_configured: boolean;
  update_configured: boolean;
  env_http_proxy: string;
  env_update_proxy: string;
  effective: string;
  source: 'panel' | 'env' | 'none' | 'off';
  probe_url: string;
  global_proxy_enabled: boolean;
}

export interface ProxyProbe {
  ok: boolean;
  ms: number;
  exit_ip?: string;
  exit_info?: string;
  error?: string;
  hint?: string;
}

export interface PgSyncConfig {
  enabled: boolean;
  host: string;
  port: number;
  dbname: string;
  user: string;
  password: string;
  sslmode: string;
  interval_minutes: number;
  keep_local_backup: boolean;
  last_export_at: number;
  last_import_at: number;
}

export interface PgSyncStatus {
  running: boolean;
  kind: '' | 'export' | 'import';
  ok: boolean | null;
  step: string;
  percent: number;
  tables_total: number;
  tables_done: number;
  rows: number;
  logs: { ts: number; level: string; text: string }[];
  started_at: number;
  finished_at: number;
}

export interface DatabaseStatus {
  db_bytes: number;
  wal_bytes: number;
  shm_bytes: number;
  tables: {
    request_logs: number;
    tap_turns: number;
    checkin_logs: number;
    account_risk_events: number;
    task_logs: number;
  };
  last: {
    kind: string;
    at: number;
    ok: boolean;
    before_bytes?: number;
    after_bytes?: number;
    saved_bytes?: number;
    duration_ms?: number;
    error?: string;
  } | null;
}

export interface WatchdogStatus {
  config: {
    enabled: boolean;
    interval_minutes: number;
    targets: { name: string; url: string; kind: 'html' | 'js' | 'text' | 'assets'; enabled: boolean }[];
    notify_on: 'change' | 'claimable' | 'anomaly';
    scan_compensation: boolean;
    auto_claim: boolean;
    llm: { enabled: boolean; base_url: string; api_key: string; model: string; timeout_seconds: number };
    mail: { enabled: boolean; host: string; port: number; security: string; username: string; password: string; from: string; to: string[]; subject_prefix: string };
    qq: { enabled: boolean; base_url: string; api_key: string; umo: string; timeout_seconds: number };
  };
  state: {
    last_run_at?: number;
    last_error?: string;
    last_result?: {
      ok: boolean;
      trigger: string;
      changed?: string[];
      targets?: { name: string; url: string; status: string; lines: number }[];
    };
  };
  due: boolean;
  next_run_at: number | null;
}

export interface Versions {
  manager: string;
  upstream_connected: boolean;
  upstream_accounts: number | null;
  upstream_dir: string;
}

export interface UpdateCheck {
  checked_at: number;
  cached: boolean;
  manager: {
    current: string;
    latest: string;
    has_update: boolean;
    error: string;
    url: string;
    release_notes?: string;
    published_at?: string;
  };
  upstream: {
    current: string;
    latest: string;
    has_update: boolean;
    error: string;
    date: string;
    subject: string;
  };
  has_any: boolean;
}

export interface UpdateStatus {
  available: boolean;
  in_container?: boolean;
  can_update_upstream?: boolean;
  running: boolean;
  ok: boolean | null;
  step: string;
  logs: { ts: number; level: string; text: string }[];
  version: string;
}

export interface Changelog {
  available: boolean;
  current?: string;
  versions: {
    version: string;
    date: string;
    unreleased: boolean;
    sections: {
      title: string;
      items: { level: number; text: string }[];
    }[];
  }[];
}
