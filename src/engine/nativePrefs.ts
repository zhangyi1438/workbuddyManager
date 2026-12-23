/**
 * Standalone cycle-free bridge for Android native SharedPreferences persistence
 * and low-power daily check-in scheduling.
 */
import { NativeModules, Platform } from 'react-native';

interface NativePrefsModuleSpec {
  savePersistentValue(key: string, value: string): Promise<boolean>;
  getPersistentValue(key: string): Promise<string | null>;
  scheduleDailyCheckin(enabled: boolean, hour: number): Promise<boolean>;
}

const nativeMod: NativePrefsModuleSpec | undefined =
  Platform.OS === 'android'
    ? (NativeModules.LocalGatewayModule as NativePrefsModuleSpec | undefined)
    : undefined;

export async function nativeSavePersistentValue(key: string, value: string): Promise<boolean> {
  if (!nativeMod || typeof nativeMod.savePersistentValue !== 'function') return false;
  try {
    return await nativeMod.savePersistentValue(key, value);
  } catch {
    return false;
  }
}

export async function nativeGetPersistentValue(key: string): Promise<string | null> {
  if (!nativeMod || typeof nativeMod.getPersistentValue !== 'function') return null;
  try {
    return await nativeMod.getPersistentValue(key);
  } catch {
    return null;
  }
}

export async function scheduleNativeDailyCheckin(enabled: boolean, hour: number): Promise<boolean> {
  if (!nativeMod || typeof nativeMod.scheduleDailyCheckin !== 'function') return false;
  try {
    const safeHour = Math.max(0, Math.min(23, Math.round(hour)));
    return await nativeMod.scheduleDailyCheckin(enabled, safeHour);
  } catch {
    return false;
  }
}
