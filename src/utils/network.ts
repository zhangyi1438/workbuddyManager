import { Platform } from 'react-native';
import * as Network from 'expo-network';
import type { ServerProfile } from '@/types/api';
import { nativeGetPersistentValue, nativeSavePersistentValue } from '@/engine/nativePrefs';
import { storeGetJSON, storeSetJSON } from './storage';

const KEY_GATEWAY_PORT = 'wb_local_gateway_port_v1';
const KEY_GATEWAY_ENABLED = 'wb_local_gateway_enabled_v1';
const KEY_GATEWAY_PATH = 'wb_local_gateway_path_v1';
export const DEFAULT_GATEWAY_PORT = 7864;
export const DEFAULT_GATEWAY_PATH = '/v1';

let cachedGatewayPath = DEFAULT_GATEWAY_PATH;

export interface EndpointInfo {
  localIp: string;
  port: string;
  gatewayHost: string;
  pathSuffix: string;
  baseUrlV1: string;
  loopbackUrlV1: string;
  isRemote: boolean;
}

export function normalizeGatewayPath(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const collapsed = trimmed.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!collapsed || collapsed === '/') return '';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

export function getCachedGatewayPath(): string {
  return cachedGatewayPath;
}

export async function getSavedGatewayPath(): Promise<string> {
  let saved = await storeGetJSON<string | null>(KEY_GATEWAY_PATH, null);
  if (saved === null) {
    saved = await nativeGetPersistentValue(KEY_GATEWAY_PATH);
  }
  const normalized = saved === null ? DEFAULT_GATEWAY_PATH : normalizeGatewayPath(saved);
  cachedGatewayPath = normalized;
  return normalized;
}

export async function saveGatewayPath(raw: string): Promise<string> {
  const normalized = normalizeGatewayPath(raw);
  cachedGatewayPath = normalized;
  await Promise.all([
    storeSetJSON(KEY_GATEWAY_PATH, normalized),
    nativeSavePersistentValue(KEY_GATEWAY_PATH, normalized).catch(() => false),
  ]);
  return normalized;
}

export async function getSavedGatewayPort(): Promise<number> {
  const val = await storeGetJSON<number>(KEY_GATEWAY_PORT, DEFAULT_GATEWAY_PORT);
  return Number.isInteger(val) && val >= 1 && val <= 65535 ? val : DEFAULT_GATEWAY_PORT;
}

export async function saveGatewayPort(port: number): Promise<number> {
  const clamped = Math.max(1, Math.min(65535, Math.round(port || DEFAULT_GATEWAY_PORT)));
  await storeSetJSON(KEY_GATEWAY_PORT, clamped);
  return clamped;
}

export async function getGatewayEnabledPref(): Promise<boolean> {
  return storeGetJSON<boolean>(KEY_GATEWAY_ENABLED, true);
}

export async function saveGatewayEnabledPref(enabled: boolean): Promise<boolean> {
  await storeSetJSON(KEY_GATEWAY_ENABLED, enabled);
  return enabled;
}

export async function detectDeviceLocalIp(): Promise<string> {
  try {
    if (Platform.OS === 'web') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host || '127.0.0.1';
    }
    const ip = await Network.getIpAddressAsync();
    if (ip && ip !== '0.0.0.0') return ip;
  } catch {
    // fallback below
  }
  return '127.0.0.1';
}

export function resolveEndpointInfo(
  localIp: string,
  localPort: number,
  profile: ServerProfile | null,
  pathSuffix: string = DEFAULT_GATEWAY_PATH,
): EndpointInfo {
  const suffix = normalizeGatewayPath(pathSuffix);
  const isRemote = profile != null && (profile.authMode === 'session' || profile.authMode === 'token');
  if (isRemote && profile.baseUrl) {
    try {
      const parsed = new URL(profile.baseUrl);
      const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
      const cleanBase = profile.baseUrl.replace(/\/+$/, '');
      return {
        localIp,
        port,
        gatewayHost: parsed.hostname,
        pathSuffix: suffix,
        baseUrlV1: `${cleanBase}${suffix}`,
        loopbackUrlV1: `${cleanBase}${suffix}`,
        isRemote: true,
      };
    } catch {
      // fall through
    }
  }
  const host = localIp || '127.0.0.1';
  const portStr = String(localPort || DEFAULT_GATEWAY_PORT);
  return {
    localIp: host,
    port: portStr,
    gatewayHost: host,
    pathSuffix: suffix,
    baseUrlV1: `http://${host}:${portStr}${suffix}`,
    loopbackUrlV1: `http://127.0.0.1:${portStr}${suffix}`,
    isRemote: false,
  };
}
