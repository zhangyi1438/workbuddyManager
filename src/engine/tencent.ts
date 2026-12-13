/**
 * Pure TypeScript Tencent CodeBuddy / WorkBuddy direct protocol engine.
 * Enables the mobile app to run 100% standalone on Android/iOS without any PC or server.
 *
 * Strictly mirrors ithtelab/workbuddy-manager (server/services/realm.py & tencent.py).
 */
import type { CatalogModel, CreditExpiry, Realm } from '@/types/api';

const CN_CHAT_BASE = 'https://copilot.tencent.com';
const CN_BILLING_BASE = 'https://www.codebuddy.cn';
const CN_ORIGIN = 'https://www.codebuddy.cn';

const GLOBAL_BASE = 'https://www.workbuddy.ai';
const GLOBAL_ORIGIN = 'https://www.workbuddy.ai';

const CLIENT_VERSION = '5.11.3';
const CLI_VERSION = '2.63.2';

export interface StoredAccountAuth {
  file: string;
  uid: string;
  nickname: string;
  enterprise_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  issued_at?: number | null;
  ttl_seconds?: number | null;
  domain: string;
  realm: Realm;
  device_token?: string;
  proxy?: string;
  weight?: number;
  skip_tasks?: boolean;
  note?: string;
  added_at: number;
  credits?: number | null;
  expiries?: CreditExpiry[];
  checkin_today?: number | null;
  manual_disabled?: boolean;
  disabled?: boolean;
  disabled_reason?: string;
  needs_relogin?: boolean;
  cooling_until?: number | null;
  success_count: number;
  err_total: number;
  last_used?: number | null;
}

/* ── Pure JS SHA-256 (works on Android, iOS, Web with zero native deps) ── */
function sha256Hex(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  // UTF-8 encode
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  const padded = utf8 + '\x80';
  let paddedStr = padded;
  while ((paddedStr.length % 64) - 56) paddedStr += '\x00';

  for (let i = 0; i < paddedStr.length; i++) {
    const j = paddedStr.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

function randomHex32(): string {
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

/* ── Realm helpers ── */
export function resolveRealm(explicit?: string | null, domain?: string | null): Realm {
  const e = (explicit || '').trim().toLowerCase();
  if (e === 'cn' || e === 'global') return e;
  const d = (domain || '').trim().toLowerCase();
  if (d === 'workbuddy.ai' || d.endsWith('.workbuddy.ai')) return 'global';
  return 'cn';
}

function chatBase(realm: Realm): string {
  return realm === 'global' ? GLOBAL_BASE : CN_CHAT_BASE;
}

function billingBase(realm: Realm): string {
  return realm === 'global' ? GLOBAL_BASE : CN_BILLING_BASE;
}

function originOf(realm: Realm): string {
  return realm === 'global' ? GLOBAL_ORIGIN : CN_ORIGIN;
}

function defaultUa(realm: Realm): string {
  const platform = realm === 'global' ? 'WorkBuddy AI' : 'WorkBuddy';
  return `${platform}/${CLIENT_VERSION}`;
}

function cliUa(realm: Realm): string {
  const platform = realm === 'global' ? 'WorkBuddy AI' : 'WorkBuddy';
  return `WorkBuddy/${CLIENT_VERSION} ${platform}/${CLIENT_VERSION} CLI/${CLI_VERSION}`;
}

function deviceFingerprintHeaders(uid?: string): Record<string, string> {
  const u = (uid || '').trim();
  if (!u) return {};
  return {
    'X-Machine-ID': sha256Hex(`wb2a:machine:${u}`).slice(0, 36),
    'X-Session-ID': sha256Hex(`wb2a:session:${u}`).slice(0, 36),
  };
}

function baseHeaders(realm: Realm, token?: string, uid?: string): Record<string, string> {
  const origin = originOf(realm);
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Accept-Language': realm === 'global' ? 'en-US' : 'zh-CN',
    'X-Requested-With': 'XMLHttpRequest',
    'X-CodeBuddy-Request': '1',
    'User-Agent': defaultUa(realm),
    Origin: origin,
    Referer: `${origin}/`,
  };
  if (token) h.Authorization = `Bearer ${token}`;
  Object.assign(h, deviceFingerprintHeaders(uid));
  return h;
}

function billingHeaders(realm: Realm, acc: Partial<StoredAccountAuth>): Record<string, string> {
  const h = baseHeaders(realm, acc.access_token, acc.uid);
  h['User-Agent'] = `WorkBuddy/${CLIENT_VERSION}`;
  if (acc.uid) h['X-User-Id'] = acc.uid;
  if (acc.enterprise_id) {
    h['X-Enterprise-Id'] = acc.enterprise_id;
    h['X-Tenant-Id'] = acc.enterprise_id;
  }
  if (acc.domain) h['X-Domain'] = acc.domain;
  if (acc.device_token) h['X-Device-Token'] = acc.device_token;
  return h;
}

function chatHeaders(acc: StoredAccountAuth, traceId?: string): { realm: Realm; base: string; headers: Record<string, string> } {
  const realm = acc.realm || resolveRealm(undefined, acc.domain);
  const base = acc.domain && acc.domain.startsWith('http') ? acc.domain.replace(/\/+$/, '') : chatBase(realm);
  const h = baseHeaders(realm, acc.access_token, acc.uid);
  h.Accept = 'application/json, text/event-stream';
  h[acc.uid ? 'X-User-Id' : 'X-No-User-Id'] = acc.uid || '1';
  if (realm === 'global') {
    h['X-No-Enterprise-Id'] = '1';
    h['X-Domain'] = 'www.workbuddy.ai';
  } else {
    h[acc.enterprise_id ? 'X-Enterprise-Id' : 'X-No-Enterprise-Id'] = acc.enterprise_id || '1';
    h[acc.domain ? 'X-Domain' : 'X-No-Department-Info'] = acc.domain || '1';
  }
  Object.assign(h, {
    'X-Agent-Purpose': 'conversation',
    'X-IDE-Name': 'WorkBuddy',
    'X-IDE-Type': 'WorkBuddy',
    'X-IDE-Version': CLIENT_VERSION,
    'X-Product': 'WorkBuddy',
    'X-Conversation-ID': randomHex32(),
    'X-Conversation-Request-ID': randomHex32(),
    'X-Conversation-Message-ID': randomHex32(),
    'X-Root-Request-ID': randomHex32(),
    'X-Trace-ID': traceId || randomHex32(),
  });
  if (acc.device_token) h['X-Device-Token'] = acc.device_token;
  return { realm, base, headers: h };
}

async function parseEnvelope(resp: Response): Promise<{ code: number; data: unknown; msg: string }> {
  const text = await resp.text();
  try {
    const env = JSON.parse(text);
    if (env && typeof env === 'object' && 'code' in env) {
      return {
        code: Number(env.code ?? -1),
        data: env.data,
        msg: String(env.msg || env.message || ''),
      };
    }
    return { code: resp.status, data: env, msg: '' };
  } catch {
    return { code: resp.status, data: null, msg: text.slice(0, 160) };
  }
}

function wrapNetError(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('network request failed')) {
    return new Error(
      '直连腾讯接口失败（若在电脑浏览器预览，浏览器会拦截跨域请求；请打包为 Android APK / 在手机 Expo Go 中直接运行，或切换连接远程服务器）',
    );
  }
  return e instanceof Error ? e : new Error(msg);
}

/* ── 1. QR Login & Poll ── */
const pendingStates = new Map<string, { realm: Realm; createdAt: number; targetUid?: string }>();

export async function tencentStartLogin(realm: Realm = 'cn', targetUid?: string): Promise<{
  state: string;
  authUrl: string;
  realm: Realm;
}> {
  try {
    const resp = await fetch(`${chatBase(realm)}/v2/plugin/auth/state?platform=CLI`, {
      method: 'POST',
      headers: baseHeaders(realm),
      body: JSON.stringify({}),
    });
    const { code, data, msg } = await parseEnvelope(resp);
    const obj = data as { state?: string; authUrl?: string } | null;
    if (code !== 0 || !obj?.state || !obj?.authUrl) {
      throw new Error(`获取腾讯授权二维码失败 (code=${code}${msg ? `, ${msg}` : ''})`);
    }
    pendingStates.set(obj.state, { realm, createdAt: Date.now(), targetUid });
    return { state: obj.state, authUrl: obj.authUrl, realm };
  } catch (e) {
    throw wrapNetError(e);
  }
}

export async function tencentPollLogin(state: string, realm?: Realm): Promise<
  | { status: 'waiting' | 'expired' | 'invalid' | 'realm_mismatch'; expected?: Realm; got?: Realm }
  | {
      status: 'ready';
      uid: string;
      nickname: string;
      enterprise_id: string;
      access_token: string;
      refresh_token: string;
      expires_at: number;
      domain: string;
      realm: Realm;
      targetUid?: string;
    }
> {
  const entry = pendingStates.get(state);
  if (!entry) return { status: 'invalid' };
  if (Date.now() - entry.createdAt > 900_000) {
    pendingStates.delete(state);
    return { status: 'expired' };
  }
  if (realm && realm !== entry.realm) {
    return { status: 'realm_mismatch', expected: entry.realm, got: realm };
  }
  const useRealm = entry.realm;
  try {
    const tokResp = await fetch(
      `${chatBase(useRealm)}/v2/plugin/auth/token?state=${encodeURIComponent(state)}`,
      { method: 'GET', headers: baseHeaders(useRealm) },
    );
    const tokEnv = await parseEnvelope(tokResp);
    const tokData = tokEnv.data as {
      accessToken?: string;
      refreshToken?: string;
      expiresIn?: number;
      domain?: string;
    } | null;
    if (tokEnv.code !== 0 || !tokData?.accessToken) {
      return { status: 'waiting' };
    }

    const acctResp = await fetch(
      `${chatBase(useRealm)}/v2/plugin/login/account?state=${encodeURIComponent(state)}`,
      { method: 'GET', headers: baseHeaders(useRealm, tokData.accessToken) },
    );
    const acctEnv = await parseEnvelope(acctResp);
    const acct = (acctEnv.data || {}) as { uid?: string; nickname?: string; enterpriseId?: string };
    if (!acct.uid) {
      return { status: 'waiting' };
    }

    pendingStates.delete(state);
    const expiresIn = Number(tokData.expiresIn || 3600) || 3600;
    return {
      status: 'ready',
      uid: String(acct.uid),
      nickname: String(acct.nickname || ''),
      enterprise_id: String(acct.enterpriseId || ''),
      access_token: tokData.accessToken,
      refresh_token: tokData.refreshToken || '',
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
      domain: tokData.domain || '',
      realm: resolveRealm(useRealm, tokData.domain),
      targetUid: entry.targetUid,
    };
  } catch (e) {
    throw wrapNetError(e);
  }
}

/* ── 2. Check-in & Compensation ── */
const ALREADY_MARKERS = ['已签到', '已经签到', 'already checked in', 'already signed in', 'already checkin'];

export async function tencentCheckin(acc: StoredAccountAuth): Promise<{ code: number; message: string; already?: boolean }> {
  if (acc.realm === 'global') {
    return { code: -2, message: '国际版无签到体系，已跳过' };
  }
  try {
    const resp = await fetch(`${billingBase('cn')}/v2/billing/meter/daily-checkin`, {
      method: 'POST',
      headers: billingHeaders('cn', acc),
      body: JSON.stringify({}),
    });
    const { code, msg } = await parseEnvelope(resp);
    if (code === 0) return { code: 0, message: '签到成功' };
    if (code === 10001) {
      const low = msg.toLowerCase();
      if (!low || ALREADY_MARKERS.some((m) => low.includes(m))) {
        return { code: 10001, message: '今日已签到', already: true };
      }
      return { code: -3, message: msg || '签到瞬时受限，请稍后重试' };
    }
    return { code, message: `签到返回 code=${code}${msg ? ` (${msg})` : ''}` };
  } catch (e) {
    return { code: -1, message: wrapNetError(e).message };
  }
}

export async function tencentClaimCompensation(acc: StoredAccountAuth): Promise<{ status: string; credit: number; message: string }> {
  if (acc.realm === 'global') {
    return { status: 'skipped', credit: 0, message: '国际版无此活动，已跳过' };
  }
  try {
    const resp = await fetch(`${billingBase('cn')}/billing/meter/claim-compensation`, {
      method: 'POST',
      headers: billingHeaders('cn', acc),
      body: JSON.stringify({}),
    });
    const { code, data } = await parseEnvelope(resp);
    if (code === 0) {
      const credit = Number((data as { credit?: number } | null)?.credit || 0);
      return { status: 'claimed', credit, message: credit ? `领取补偿 +${credit} 积分` : '已领取活动补偿' };
    }
    return { status: 'nothing', credit: 0, message: `无可领补偿 (code=${code})` };
  } catch (e) {
    return { status: 'failed', credit: 0, message: wrapNetError(e).message };
  }
}

/* ── 3. Real-time Credits & Expiry Packages ── */
function formatLocalDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function parseUtc8WallClock(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) - 8, Number(m[5]), Number(m[6]));
  return Math.floor(utcMs / 1000);
}

function extractResourceAccounts(data: unknown): Record<string, unknown>[] | null {
  let cur: unknown = data;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(cur)) return cur as Record<string, unknown>[];
    if (cur && typeof cur === 'object') {
      const obj = cur as Record<string, unknown>;
      if (Array.isArray(obj.Accounts)) return obj.Accounts as Record<string, unknown>[];
      const next = obj.Response ?? obj.Data ?? obj.data ?? obj.response;
      if (next && typeof next === 'object') {
        cur = next;
        continue;
      }
      return null;
    }
    return null;
  }
  return null;
}

function packageRemain(item: Record<string, unknown>): number {
  const num = (k: string) => (typeof item[k] === 'number' ? (item[k] as number) : 0);
  const size = num('CycleCapacitySize');
  if (size > 0) {
    let remain = Math.min(Math.max(num('CycleCapacityRemain'), 0), size);
    const used = Math.max(size - remain, num('CycleCapacityUsed'));
    if (size >= used) remain = size - used;
    return remain;
  }
  return Math.max(0, num('CapacityRemain'));
}

export async function tencentFetchCredits(acc: StoredAccountAuth): Promise<{
  ok: boolean;
  credits: number | null;
  message: string;
  expiries: CreditExpiry[];
}> {
  if (!acc.access_token) return { ok: false, credits: null, message: '缺少 accessToken', expiries: [] };
  const realm = acc.realm || 'cn';
  const hdr = billingHeaders(realm, acc);

  try {
    if (acc.enterprise_id) {
      const resp = await fetch(`${billingBase(realm)}/v2/billing/meter/get-enterprise-user-usage`, {
        method: 'POST',
        headers: hdr,
        body: JSON.stringify({}),
      });
      const { code, data } = await parseEnvelope(resp);
      const d = data as { limitNum?: number; credit?: number; cycleEndTime?: string } | null;
      if (code !== 0 || !d) return { ok: false, credits: null, message: `企业额度查询失败 code=${code}`, expiries: [] };
      const limit = Number(d.limitNum ?? 0);
      if (limit < 0) return { ok: true, credits: null, message: '企业额度不限量', expiries: [] };
      const remain = Math.max(0, limit - Number(d.credit || 0));
      const rounded = Number.isInteger(remain) ? remain : Number(remain.toFixed(2));
      const at = parseUtc8WallClock(d.cycleEndTime);
      return {
        ok: true,
        credits: rounded,
        message: '查询成功（企业额度）',
        expiries: at && remain > 0 ? [{ at, amount: rounded }] : [],
      };
    }

    const now = new Date();
    const far = new Date(now.getTime() + 101 * 365 * 86400 * 1000);
    const body = {
      PageNumber: 1,
      PageSize: 100,
      ProductCode: 'p_tcaca',
      Status: [0, 3],
      PackageEndTimeRangeBegin: formatLocalDateTime(now),
      PackageEndTimeRangeEnd: formatLocalDateTime(far),
    };
    const paths = realm === 'global'
      ? ['/billing/meter/get-user-resource', '/v2/billing/meter/get-user-resource']
      : ['/v2/billing/meter/get-user-resource'];

    let resp: Response | null = null;
    for (const p of paths) {
      resp = await fetch(`${billingBase(realm)}${p}`, {
        method: 'POST',
        headers: hdr,
        body: JSON.stringify(body),
      });
      if (resp.status !== 404) break;
    }
    if (!resp) return { ok: false, credits: null, message: '未收到响应', expiries: [] };
    const { code, data } = await parseEnvelope(resp);
    if (code !== 0 || !data) return { ok: false, credits: null, message: `查询失败 code=${code}`, expiries: [] };
    const rows = extractResourceAccounts(data);
    if (!rows) return { ok: false, credits: null, message: '响应结构无法识别', expiries: [] };

    let total = 0;
    const expiries: CreditExpiry[] = [];
    for (const item of rows) {
      const remain = Math.max(0, packageRemain(item));
      total += remain;
      if (remain > 0) {
        const at = parseUtc8WallClock(String(item.CycleEndTime || ''));
        if (at) expiries.push({ at, amount: Number(remain.toFixed(2)) });
      }
    }
    expiries.sort((a, b) => a.at - b.at);
    const rounded = Number.isInteger(total) ? total : Number(total.toFixed(2));
    return { ok: true, credits: rounded, message: '查询成功', expiries };
  } catch (e) {
    return { ok: false, credits: null, message: wrapNetError(e).message, expiries: [] };
  }
}

/* ── 4. Token Refresh ── */
export async function tencentRefreshToken(acc: StoredAccountAuth): Promise<{
  ok: boolean;
  message: string;
  patch?: Partial<StoredAccountAuth>;
}> {
  if (!acc.refresh_token) return { ok: false, message: '该账号没有 refreshToken，请重新扫码登录' };
  const realm = acc.realm || 'cn';
  const hdr = baseHeaders(realm, acc.access_token, acc.uid);
  hdr['X-Refresh-Token'] = acc.refresh_token;
  hdr['X-Auth-Refresh-Source'] = 'plugin';
  if (acc.enterprise_id) hdr['X-Enterprise-Id'] = acc.enterprise_id;
  if (acc.uid) hdr['X-User-Id'] = acc.uid;
  if (acc.device_token) hdr['X-Device-Token'] = acc.device_token;

  try {
    const resp = await fetch(`${chatBase(realm)}/v2/plugin/auth/token/refresh`, {
      method: 'POST',
      headers: hdr,
    });
    if (resp.status >= 400) {
      return {
        ok: false,
        message: resp.status === 429 ? '令牌刷新受限 (HTTP 429)，请稍后再试' : `刷新失败 (HTTP ${resp.status})，登录态可能已失效`,
      };
    }
    const raw = (await resp.json()) as Record<string, unknown>;
    const body = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<string, unknown>;
    const newAccess = String(body.accessToken || '');
    if (!newAccess) return { ok: false, message: '响应未包含新 accessToken，需重新扫码' };

    const patch: Partial<StoredAccountAuth> = { access_token: newAccess, needs_relogin: false };
    if (body.refreshToken) patch.refresh_token = String(body.refreshToken);
    const expIn = Number(body.expiresIn || 0);
    if (expIn > 0 && expIn < 10 * 365 * 86400) {
      patch.expires_at = Math.floor(Date.now() / 1000) + expIn;
      patch.ttl_seconds = expIn;
    }
    if (body.domain) patch.domain = String(body.domain);
    const daysLeft = patch.expires_at ? Math.floor((patch.expires_at - Date.now() / 1000) / 86400) : null;
    return {
      ok: true,
      message: daysLeft != null ? `续期成功，新令牌有效期 ${daysLeft} 天` : 'Token 续期成功',
      patch,
    };
  } catch (e) {
    return { ok: false, message: wrapNetError(e).message };
  }
}

/* ── 5. Fetch Model Catalog ── */
const SERIES_RULES: [string[], string][] = [
  [['claude'], 'Claude'],
  [['glm'], '智谱 GLM'],
  [['deepseek'], 'DeepSeek'],
  [['kimi', 'moonshot'], 'Kimi'],
  [['minimax'], 'MiniMax'],
  [['hy', 'hunyuan'], '腾讯混元'],
  [['gpt', 'o1', 'o3'], 'OpenAI GPT'],
  [['gemini'], 'Gemini'],
  [['auto'], '自动选择'],
];

function deriveSeries(id: string): string {
  const low = id.toLowerCase();
  for (const [prefixes, label] of SERIES_RULES) {
    if (prefixes.some((p) => low.startsWith(p))) return label;
  }
  return '其他';
}

export async function tencentFetchModels(acc: StoredAccountAuth): Promise<{ ok: boolean; models: CatalogModel[]; error?: string }> {
  const realm = acc.realm || 'cn';
  const entPaths = realm === 'global'
    ? ['/v2/enterprises/personal/models', '/console/enterprises/personal/models']
    : ['/console/enterprises/personal/models'];

  const probe = async (paths: string[], useCliUa: boolean): Promise<Record<string, unknown> | null> => {
    const hdr = baseHeaders(realm, acc.access_token, acc.uid);
    if (useCliUa) hdr['User-Agent'] = cliUa(realm);
    for (const p of paths) {
      try {
        const resp = await fetch(`${chatBase(realm)}${p}`, { method: 'GET', headers: hdr });
        const { code, data } = await parseEnvelope(resp);
        if (code === 0 && data && typeof data === 'object') return data as Record<string, unknown>;
      } catch {
        // try next
      }
    }
    return null;
  };

  try {
    const [entData, v3Data] = await Promise.all([probe(entPaths, false), probe(['/v3/config'], true)]);
    const map = new Map<string, CatalogModel>();

    const ingest = (payload: Record<string, unknown> | null) => {
      if (!payload) return;
      const list = Array.isArray(payload.models) ? payload.models : [];
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const m = raw as Record<string, unknown>;
        const id = String(m.id || '').trim();
        if (!id || m.disabled) continue;
        if (realm === 'cn' && /^(nes-|completion-|codewise-)/i.test(id)) continue;
        if (map.has(id)) continue;
        const reasoning = (m.reasoning && typeof m.reasoning === 'object' ? m.reasoning : {}) as Record<string, unknown>;
        const efforts = Array.isArray(reasoning.supportedEfforts) ? reasoning.supportedEfforts.map(String) : [];
        map.set(id, {
          id,
          name: String(m.name || id),
          context_length: Number(m.maxInputTokens || 0),
          max_output_tokens: Number(m.maxOutputTokens || 0),
          efforts,
          default_effort: String(reasoning.defaultEffort || ''),
          description: String(m.descriptionZh || ''),
          credits: String(m.credits || ''),
          vendor: String(m.vendor || ''),
          tags: Array.isArray(m.tags) ? m.tags.map(String) : [],
          is_default: Boolean(m.isDefault),
          supports_reasoning: Boolean(m.supportsReasoning || efforts.length > 0),
          supports_tool_call: Boolean(m.supportsToolCall),
          supports_images: typeof m.supportsImages === 'boolean' ? m.supportsImages : null,
          series: deriveSeries(id),
        });
      }
    };

    ingest(v3Data);
    ingest(entData);

    const models = Array.from(map.values());
    if (!models.length) return { ok: false, models: [], error: '未从腾讯接口拉取到可用模型' };
    return { ok: true, models };
  } catch (e) {
    return { ok: false, models: [], error: wrapNetError(e).message };
  }
}

/* ── 6. Direct Chat & Account Probe (SSE aggregation + Tool Calling) ── */
export interface OpenAiToolCallDelta {
  index: number;
  id?: string;
  type?: 'function';
  function?: {
    name?: string;
    arguments?: string;
  };
}

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatStreamDelta {
  content?: string;
  reasoning?: string;
  tool_calls?: OpenAiToolCallDelta[];
}

export interface OpenAiMessageInput {
  role: string;
  content?: unknown;
  name?: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
  [key: string]: unknown;
}

interface SseParseState {
  content: string;
  reasoning: string;
  toolCallsMap: Map<number, OpenAiToolCall>;
  finishReason: string | null;
  usage: { prompt_tokens: number; completion_tokens: number; credit?: number; cache_hit_tokens?: number };
  error?: string;
}

function createSseState(): SseParseState {
  return {
    content: '',
    reasoning: '',
    toolCallsMap: new Map(),
    finishReason: null,
    usage: { prompt_tokens: 0, completion_tokens: 0 },
  };
}

function finalizeToolCalls(map: Map<number, OpenAiToolCall>): OpenAiToolCall[] {
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc);
}

function parseSseLine(
  rawLine: string,
  state: SseParseState,
  onDelta?: (delta: ChatStreamDelta) => void,
) {
  const line = rawLine.trim();
  if (!line.startsWith('data:')) return;
  const payload = line.slice(5).trim();
  if (!payload || payload === '[DONE]') return;
  try {
    const ev = JSON.parse(payload) as Record<string, unknown>;
    if (ev.error) {
      const errObj = ev.error as { message?: string; msg?: string; code?: string | number };
      state.error = errObj.message || errObj.msg || JSON.stringify(ev.error);
      return;
    }
    if (ev.code !== undefined && ev.code !== 0 && ev.code !== 200) {
      state.error = `code=${ev.code} ${String(ev.msg || '')}`;
      return;
    }
    const choices = Array.isArray(ev.choices) ? ev.choices : [];
    for (const ch of choices) {
      if (typeof ch.finish_reason === 'string' && ch.finish_reason) {
        state.finishReason = ch.finish_reason;
      }
      const delta = (ch.delta || ch.message || {}) as Record<string, unknown>;
      const dc = typeof delta.content === 'string' ? delta.content : undefined;
      const dr = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : undefined;
      if (dc) state.content += dc;
      if (dr) state.reasoning += dr;

      let tcDeltas: OpenAiToolCallDelta[] | undefined;
      if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) {
        tcDeltas = [];
        delta.tool_calls.forEach((rawTc, arrIdx) => {
          if (!rawTc || typeof rawTc !== 'object') return;
          const tc = rawTc as Record<string, unknown>;
          const idx = typeof tc.index === 'number' ? tc.index : arrIdx;
          const fn = (tc.function && typeof tc.function === 'object' ? tc.function : {}) as Record<string, unknown>;
          const rawId = typeof tc.id === 'string' && tc.id.trim() ? tc.id.trim() : undefined;
          const rawName = typeof fn.name === 'string' ? fn.name : undefined;
          const rawArgs = typeof fn.arguments === 'string' ? fn.arguments : undefined;

          let existing = state.toolCallsMap.get(idx);
          const isNew = !existing;
          if (!existing) {
            existing = {
              id: rawId || `call_${randomHex32().slice(0, 16)}_${idx}`,
              type: 'function',
              function: { name: '', arguments: '' },
            };
            state.toolCallsMap.set(idx, existing);
          }
          if (rawId) existing.id = rawId;
          if (rawName) existing.function.name += rawName;
          if (rawArgs) existing.function.arguments += rawArgs;

          const outDelta: OpenAiToolCallDelta = { index: idx };
          if (isNew || rawId) {
            outDelta.id = existing.id;
            outDelta.type = 'function';
          }
          if (rawName !== undefined || rawArgs !== undefined) {
            outDelta.function = {};
            if (rawName !== undefined) outDelta.function.name = rawName;
            if (rawArgs !== undefined) outDelta.function.arguments = rawArgs;
          }
          tcDeltas!.push(outDelta);
        });
      }

      if ((dc || dr || (tcDeltas && tcDeltas.length > 0)) && onDelta) {
        onDelta({ content: dc, reasoning: dr, tool_calls: tcDeltas });
      }
    }
    if (ev.usage && typeof ev.usage === 'object') {
      const u = ev.usage as Record<string, unknown>;
      if (typeof u.prompt_tokens === 'number') state.usage.prompt_tokens = u.prompt_tokens;
      if (typeof u.completion_tokens === 'number') state.usage.completion_tokens = u.completion_tokens;
      if (typeof u.credit === 'number') state.usage.credit = u.credit;
      const details = u.prompt_tokens_details as { cached_tokens?: number } | undefined;
      if (typeof details?.cached_tokens === 'number') state.usage.cache_hit_tokens = details.cached_tokens;
    }
  } catch {
    // ignore non-JSON keepalive
  }
}

function parseSseCompletion(rawText: string): SseParseState {
  const state = createSseState();
  for (const rawLine of rawText.split(/\r?\n/)) {
    parseSseLine(rawLine, state);
  }
  return state;
}

function flattenContentToString(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const p = part as Record<string, unknown>;
          if (typeof p.text === 'string') return p.text;
          if (typeof p.content === 'string') return p.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (content == null) return '';
  return String(content);
}

function normalizeMessageContent(content: unknown): string | Record<string, unknown>[] {
  if (Array.isArray(content)) {
    const hasImage = content.some(
      (p) => p && typeof p === 'object' && (p as Record<string, unknown>).type === 'image_url',
    );
    if (hasImage) {
      return content
        .map((part) => {
          if (typeof part === 'string') return { type: 'text', text: part };
          if (part && typeof part === 'object') return part as Record<string, unknown>;
          return null;
        })
        .filter((x): x is Record<string, unknown> => x !== null);
    }
  }
  return flattenContentToString(content);
}

function normalizeUpstreamMessage(m: OpenAiMessageInput): Record<string, unknown> {
  const rawRole = String(m.role || 'user').trim().toLowerCase();
  const role = rawRole === 'developer' ? 'system' : rawRole;

  if (role === 'tool') {
    const msg: Record<string, unknown> = {
      role: 'tool',
      tool_call_id: String(m.tool_call_id || ''),
      content: flattenContentToString(m.content),
    };
    if (typeof m.name === 'string' && m.name) msg.name = m.name;
    return msg;
  }

  if (role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
    const normalizedCalls = m.tool_calls
      .filter((tc): tc is Record<string, unknown> => Boolean(tc && typeof tc === 'object'))
      .map((tc, i) => {
        const fn = (tc.function && typeof tc.function === 'object' ? tc.function : {}) as Record<string, unknown>;
        const args =
          typeof fn.arguments === 'string'
            ? fn.arguments
            : fn.arguments != null
              ? JSON.stringify(fn.arguments)
              : '{}';
        return {
          id: typeof tc.id === 'string' && tc.id ? tc.id : `call_hist_${i}`,
          type: 'function',
          function: {
            name: String(fn.name || ''),
            arguments: args,
          },
        };
      });
    const msg: Record<string, unknown> = {
      role: 'assistant',
      content: m.content == null ? '' : flattenContentToString(m.content),
      tool_calls: normalizedCalls,
    };
    if (typeof m.name === 'string' && m.name) msg.name = m.name;
    return msg;
  }

  const msg: Record<string, unknown> = {
    role,
    content: role === 'system' ? flattenContentToString(m.content) : normalizeMessageContent(m.content),
  };
  if (typeof m.name === 'string' && m.name) msg.name = m.name;
  return msg;
}

function normalizeToolsList(tools?: unknown[]): Record<string, unknown>[] | undefined {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  const out: Record<string, unknown>[] = [];
  for (const raw of tools) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    if (t.type === 'function' && t.function && typeof t.function === 'object') {
      const fn = t.function as Record<string, unknown>;
      const name = String(fn.name || '').trim();
      if (!name) continue;
      const normalizedFn: Record<string, unknown> = {
        name,
        parameters:
          fn.parameters && typeof fn.parameters === 'object'
            ? fn.parameters
            : { type: 'object', properties: {} },
      };
      if (typeof fn.description === 'string' && fn.description) normalizedFn.description = fn.description;
      if (typeof fn.strict === 'boolean') normalizedFn.strict = fn.strict;
      out.push({ type: 'function', function: normalizedFn });
    } else if (typeof t.name === 'string' && t.name.trim()) {
      // Legacy / Anthropic-like tool object fallback
      const normalizedFn: Record<string, unknown> = {
        name: t.name.trim(),
        parameters:
          (t.input_schema && typeof t.input_schema === 'object'
            ? t.input_schema
            : t.parameters && typeof t.parameters === 'object'
              ? t.parameters
              : { type: 'object', properties: {} }),
      };
      if (typeof t.description === 'string' && t.description) normalizedFn.description = t.description;
      out.push({ type: 'function', function: normalizedFn });
    }
  }
  return out.length > 0 ? out : undefined;
}

function streamPostSse(
  url: string,
  headers: Record<string, string>,
  body: string,
  onStreamOpen?: () => void,
  onDelta?: (delta: ChatStreamDelta) => void,
): Promise<{
  status: number;
  rawText: string;
  parsed: SseParseState;
  firstDeltaMs: number | null;
}> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const started = Date.now();
    let offset = 0;
    let carry = '';
    let opened = false;
    let firstDeltaMs: number | null = null;
    const state = createSseState();

    const emitDelta = (d: ChatStreamDelta) => {
      if (firstDeltaMs === null) firstDeltaMs = Date.now() - started;
      if (!opened) {
        opened = true;
        onStreamOpen?.();
      }
      onDelta?.(d);
    };

    const drain = (final: boolean) => {
      if (xhr.status < 200 || xhr.status >= 300) return;
      const text = xhr.responseText || '';
      if (text.length > offset) {
        const chunk = text.slice(offset);
        offset = text.length;
        const combined = carry + chunk;
        const lines = combined.split(/\r?\n/);
        carry = final ? '' : (lines.pop() ?? '');
        for (const ln of lines) {
          parseSseLine(ln, state, emitDelta);
        }
      }
      if (final && carry) {
        parseSseLine(carry, state, emitDelta);
        carry = '';
      }
    };

    xhr.open('POST', url, true);
    for (const [k, v] of Object.entries(headers)) {
      try {
        xhr.setRequestHeader(k, v);
      } catch {
        // ignore restricted headers
      }
    }
    xhr.onprogress = () => drain(false);
    xhr.onload = () => {
      drain(true);
      resolve({
        status: xhr.status,
        rawText: xhr.responseText || '',
        parsed: state,
        firstDeltaMs,
      });
    };
    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.onabort = () => reject(new Error('Upstream request aborted'));
    xhr.ontimeout = () => reject(new Error('Upstream request timeout'));
    xhr.timeout = 170_000;
    xhr.send(body);
  });
}

export async function tencentChat(
  acc: StoredAccountAuth,
  opts: {
    model: string;
    messages: OpenAiMessageInput[];
    reasoning_effort?: string;
    max_tokens?: number;
    temperature?: number;
    top_p?: number;
    stop?: string | string[];
    tools?: unknown[];
    tool_choice?: unknown;
    parallel_tool_calls?: boolean;
    response_format?: unknown;
    onStreamOpen?: () => void;
    onDelta?: (delta: ChatStreamDelta) => void;
  },
): Promise<{
  ok: boolean;
  status: number;
  latencyMs: number;
  firstTokenMs?: number | null;
  content: string;
  reasoning: string;
  toolCalls: OpenAiToolCall[];
  finishReason: string;
  usage: { prompt_tokens: number; completion_tokens: number; credit?: number; cache_hit_tokens?: number };
  error?: string;
  traceId: string;
  upstreamBody: Record<string, unknown>;
}> {
  const traceId = randomHex32();
  const { base, headers } = chatHeaders(acc, traceId);
  const normalizedMsgs = opts.messages.map((m) => normalizeUpstreamMessage(m));
  const messages = normalizedMsgs[0]?.role === 'system'
    ? normalizedMsgs
    : [{ role: 'system', content: 'You are a helpful assistant.' }, ...normalizedMsgs];

  const payload: Record<string, unknown> = {
    model: opts.model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
  };
  if (opts.reasoning_effort) payload.reasoning_effort = opts.reasoning_effort;
  if (opts.max_tokens) payload.max_tokens = opts.max_tokens;
  if (typeof opts.temperature === 'number') payload.temperature = opts.temperature;
  if (typeof opts.top_p === 'number') payload.top_p = opts.top_p;
  if (opts.stop !== undefined) payload.stop = opts.stop;
  const normalizedTools = normalizeToolsList(opts.tools);
  if (normalizedTools) {
    payload.tools = normalizedTools;
    if (opts.tool_choice !== undefined) payload.tool_choice = opts.tool_choice;
    if (typeof opts.parallel_tool_calls === 'boolean') payload.parallel_tool_calls = opts.parallel_tool_calls;
  }
  if (opts.response_format && typeof opts.response_format === 'object') {
    payload.response_format = opts.response_format;
  }

  const started = Date.now();
  const paths = ['/v2/chat/completions', '/console/chat/completions'];
  const serializedBody = JSON.stringify(payload);
  const useXhrStream = Boolean(opts.onDelta && typeof XMLHttpRequest !== 'undefined');

  try {
    for (let i = 0; i < paths.length; i++) {
      const targetUrl = `${base}${paths[i]}`;
      let respStatus = 0;
      let text = '';
      let parsed: SseParseState;
      let firstTokenMs: number | null = null;

      if (useXhrStream) {
        const res = await streamPostSse(targetUrl, headers, serializedBody, opts.onStreamOpen, opts.onDelta);
        respStatus = res.status;
        text = res.rawText;
        parsed = res.parsed;
        firstTokenMs = res.firstDeltaMs;
      } else {
        const resp = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: serializedBody,
        });
        respStatus = resp.status;
        text = await resp.text();
        parsed = parseSseCompletion(text);
      }

      if (respStatus >= 400 || respStatus === 0) {
        const isChannel = (text.includes('11-128') || text.includes('11128')) &&
          (text.includes('渠道校验') || text.toLowerCase().includes('channel'));
        if (isChannel && i < paths.length - 1) continue;
        return {
          ok: false,
          status: respStatus || 502,
          latencyMs: Date.now() - started,
          content: '',
          reasoning: '',
          toolCalls: [],
          finishReason: 'stop',
          usage: { prompt_tokens: 0, completion_tokens: 0 },
          error: `HTTP ${respStatus || 502}: ${text.slice(0, 220)}`,
          traceId,
          upstreamBody: payload,
        };
      }

      const toolCalls = finalizeToolCalls(parsed.toolCallsMap);
      if (parsed.error && !parsed.content && !parsed.reasoning && toolCalls.length === 0) {
        return {
          ok: false,
          status: 500,
          latencyMs: Date.now() - started,
          content: '',
          reasoning: '',
          toolCalls: [],
          finishReason: 'stop',
          usage: parsed.usage,
          error: parsed.error,
          traceId,
          upstreamBody: payload,
        };
      }
      const finishReason = toolCalls.length > 0 ? 'tool_calls' : (parsed.finishReason || 'stop');
      return {
        ok: true,
        status: 200,
        latencyMs: Date.now() - started,
        firstTokenMs,
        content: parsed.content,
        reasoning: parsed.reasoning,
        toolCalls,
        finishReason,
        usage: parsed.usage,
        traceId,
        upstreamBody: payload,
      };
    }
    return {
      ok: false,
      status: 502,
      latencyMs: Date.now() - started,
      content: '',
      reasoning: '',
      toolCalls: [],
      finishReason: 'stop',
      usage: { prompt_tokens: 0, completion_tokens: 0 },
      error: '所有上游路径均不可用',
      traceId,
      upstreamBody: payload,
    };
  } catch (e) {
    return {
      ok: false,
      status: 502,
      latencyMs: Date.now() - started,
      content: '',
      reasoning: '',
      toolCalls: [],
      finishReason: 'stop',
      usage: { prompt_tokens: 0, completion_tokens: 0 },
      error: wrapNetError(e).message,
      traceId,
      upstreamBody: payload,
    };
  }
}

export async function tencentProbeAccount(acc: StoredAccountAuth): Promise<{ ok: boolean; message: string }> {
  const model = acc.realm === 'global' ? 'deepseek-v4.1-flash' : 'glm-5.2';
  const res = await tencentChat(acc, {
    model,
    messages: [{ role: 'user', content: 'ping' }],
    max_tokens: 4,
  });
  if (res.ok) {
    return { ok: true, message: `直连测活通过 (${model}, ${res.latencyMs}ms)` };
  }
  return { ok: false, message: res.error || `测活失败 (HTTP ${res.status})` };
}
