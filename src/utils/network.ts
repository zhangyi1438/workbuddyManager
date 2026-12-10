import { Platform } from 'react-native';
import * as Network from 'expo-network';
import type { ServerProfile } from '@/types/api';
import { storeGetJSON, storeSetJSON } from './storage';

const KEY_GATEWAY_PORT = 'wb_local_gateway_port_v1';
export const DEFAULT_GATEWAY_PORT = 7864;

export interface EndpointInfo {
  localIp: string;
  port: string;
  gatewayHost: string;
  baseUrlV1: string;
  isRemote: boolean;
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
): EndpointInfo {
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
        baseUrlV1: `${cleanBase}/v1`,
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
    baseUrlV1: `http://${host}:${portStr}/v1`,
    isRemote: false,
  };
}
