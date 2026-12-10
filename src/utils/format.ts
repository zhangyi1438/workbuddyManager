import type { Account } from '@/types/api';

export function formatNumber(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('zh-CN');
}

export function formatTokens(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatContext(n: number | null | undefined): string {
  if (!n) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_024) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export function formatCredits(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1000) return n.toLocaleString('zh-CN', { maximumFractionDigits: 1 });
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function formatMoney(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  return `¥${n.toFixed(2)}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return '—';
  if (seconds <= 0) return '已过期';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}天${h > 0 ? `${h}时` : ''}`;
  if (h > 0) return `${h}时${m > 0 ? `${m}分` : ''}`;
  if (m > 0) return `${m}分`;
  return `${Math.max(1, Math.floor(seconds))}秒`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const ms = ts > 1e12 ? ts : ts * 1000;
  const d = new Date(ms);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatShortTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const ms = ts > 1e12 ? ts : ts * 1000;
  const d = new Date(ms);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatRelativeTime(ts: number | null | undefined): string {
  if (!ts) return '从未';
  const sec = ts > 1e12 ? Math.floor(ts / 1000) : ts;
  const diff = Math.floor(Date.now() / 1000) - sec;
  if (diff < 0) return `${formatDuration(-diff)}后`;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}天前`;
  return formatDateTime(sec);
}

export type AccountStateKind =
  | 'healthy'
  | 'cooling'
  | 'degraded'
  | 'disabled'
  | 'relogin'
  | 'expired'
  | 'offline'
  | 'unknown';

export interface AccountStateInfo {
  kind: AccountStateKind;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'muted';
}

export function getAccountState(acc: Account): AccountStateInfo {
  if (acc.needs_relogin) {
    return { kind: 'relogin', label: '需重登', tone: 'danger' };
  }
  if (acc.disabled_by_panel || acc.manual_disabled) {
    return { kind: 'disabled', label: '已停用', tone: 'muted' };
  }
  if (acc.disabled) {
    return { kind: 'disabled', label: '上游禁用', tone: 'danger' };
  }
  if (acc.is_expired || acc.remain_seconds <= 0) {
    return { kind: 'expired', label: '已过期', tone: 'danger' };
  }
  if (acc.degrade_until && new Date(acc.degrade_until).getTime() > Date.now()) {
    return { kind: 'degraded', label: '连败降权', tone: 'warning' };
  }
  if (acc.cooling || (acc.cool_remaining_sec != null && acc.cool_remaining_sec > 0)) {
    return { kind: 'cooling', label: '冷却中', tone: 'warning' };
  }
  if (acc.poolUnknown) {
    return { kind: 'unknown', label: '状态未知', tone: 'muted' };
  }
  if (acc.in_pool === false) {
    return { kind: 'offline', label: '未入池', tone: 'warning' };
  }
  if (acc.healthy) {
    return { kind: 'healthy', label: '健康', tone: 'success' };
  }
  return { kind: 'unknown', label: '待检', tone: 'muted' };
}

export function normalizeBaseUrl(raw: string): string {
  let u = raw.trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) {
    u = `http://${u}`;
  }
  return u.replace(/\/+$/, '');
}
