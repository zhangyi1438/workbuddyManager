import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance, AppState, PermissionsAndroid, Platform } from 'react-native';
import { client } from '@/api/client';
import { darkPalette, lightPalette, type ThemePalette } from '@/theme/colors';
import type { ApiKey, Realm } from '@/types/api';
import { storeGetJSON, storeSetJSON } from '@/utils/storage';
import {
  DEFAULT_GATEWAY_PORT,
  detectDeviceLocalIp,
  getGatewayEnabledPref,
  getSavedGatewayPort,
  saveGatewayEnabledPref,
  saveGatewayPort,
} from '@/utils/network';
import {
  getBatteryOptimizationStatus,
  getLocalGatewayStatus,
  isLocalGatewaySupported,
  openAppSettings,
  requestIgnoreBatteryOptimizations,
  scheduleNativeDailyCheckin,
  startLocalGateway,
  stopLocalGateway,
  subscribeDailyCheckinTick,
  type BatteryOptimizationStatus,
  type LocalGatewayState,
} from '@/engine/localGateway';
import { localEngine, type DailyCheckinStatus } from '@/engine/localStore';

const KEY_THEME = 'wb_theme_mode_v1';
const KEY_REALM = 'wb_realm_v1';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}

interface AppContextValue {
  ready: boolean;
  authenticated: boolean;
  realm: Realm;
  setRealm: (r: Realm) => void;
  themeMode: 'dark' | 'light' | 'system';
  setThemeMode: (m: 'dark' | 'light' | 'system') => void;
  colors: ThemePalette;
  toast: ToastState | null;
  showToast: (message: string, tone?: ToastState['tone']) => void;
  autoKey: ApiKey | null;
  resetAutoKey: () => Promise<ApiKey>;
  batteryStatus: BatteryOptimizationStatus;
  refreshBatteryStatus: () => Promise<BatteryOptimizationStatus>;
  requestBatteryExemption: () => Promise<boolean>;
  openSystemAppSettings: () => Promise<boolean>;
  checkinStatus: DailyCheckinStatus;
  refreshCheckinStatus: () => Promise<DailyCheckinStatus>;
  updateCheckinConfig: (enabled: boolean, hour: number) => Promise<DailyCheckinStatus>;
  runCheckinNow: (force?: boolean) => Promise<{
    ran: boolean;
    succeeded: number;
    already: number;
    skipped: number;
    message: string;
  }>;
  gateway: LocalGatewayState;
  gatewayBusy: boolean;
  startGateway: (port?: number) => Promise<LocalGatewayState>;
  stopGateway: () => Promise<LocalGatewayState>;
  refreshGatewayStatus: () => Promise<LocalGatewayState>;
}

const DEFAULT_CHECKIN_STATUS: DailyCheckinStatus = {
  enabled: true,
  hour: 8,
  lastRunDate: '',
  checkedInCount: 0,
  eligibleCount: 0,
  lastMessage: '',
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [realm, setRealmState] = useState<Realm>('cn');
  const [themeMode, setThemeModeState] = useState<'dark' | 'light' | 'system'>('dark');
  const [systemScheme, setSystemScheme] = useState(Appearance.getColorScheme() ?? 'dark');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [autoKey, setAutoKey] = useState<ApiKey | null>(null);
  const [checkinStatus, setCheckinStatus] = useState<DailyCheckinStatus>(DEFAULT_CHECKIN_STATUS);
  const [batteryStatus, setBatteryStatus] = useState<BatteryOptimizationStatus>({
    ignoringBatteryOptimizations: false,
    manufacturer: '',
    sdkInt: 0,
  });
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gateway, setGateway] = useState<LocalGatewayState>(() => ({
    supported: isLocalGatewaySupported(),
    running: false,
    port: DEFAULT_GATEWAY_PORT,
    activeConnections: 0,
    totalRequests: 0,
    startedAt: 0,
    error: null,
  }));
  const lastAppState = useRef(AppState.currentState);

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      setSystemScheme(colorScheme ?? 'dark');
    });
    return () => sub.remove();
  }, []);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3000);
  }, []);

  const setThemeMode = useCallback((m: 'dark' | 'light' | 'system') => {
    setThemeModeState(m);
    storeSetJSON(KEY_THEME, m);
  }, []);

  const setRealm = useCallback((r: Realm) => {
    setRealmState(r);
    storeSetJSON(KEY_REALM, r);
  }, []);

  const refreshGatewayStatus = useCallback(async (): Promise<LocalGatewayState> => {
    const st = await getLocalGatewayStatus();
    setGateway(st);
    return st;
  }, []);

  const refreshBatteryStatus = useCallback(async (): Promise<BatteryOptimizationStatus> => {
    const st = await getBatteryOptimizationStatus();
    setBatteryStatus(st);
    return st;
  }, []);

  const requestBatteryExemption = useCallback(async (): Promise<boolean> => {
    const ok = await requestIgnoreBatteryOptimizations();
    return ok;
  }, []);

  const openSystemAppSettings = useCallback(async (): Promise<boolean> => {
    return openAppSettings();
  }, []);

  const refreshCheckinStatus = useCallback(async (): Promise<DailyCheckinStatus> => {
    const st = await localEngine.getDailyCheckinStatus();
    setCheckinStatus(st);
    return st;
  }, []);

  const updateCheckinConfig = useCallback(async (enabled: boolean, hour: number): Promise<DailyCheckinStatus> => {
    const st = await localEngine.updateDailyCheckinConfig(enabled, hour);
    setCheckinStatus(st);
    return st;
  }, []);

  const runCheckinNow = useCallback(async (force = true) => {
    const res = await localEngine.maybeRunDailyAutoCheckin(force);
    const st = await localEngine.getDailyCheckinStatus();
    setCheckinStatus(st);
    return res;
  }, []);

  const resetAutoKey = useCallback(async (): Promise<ApiKey> => {
    const next = await localEngine.resetAutoKey();
    setAutoKey(next);
    return next;
  }, []);

  const startGateway = useCallback(async (port?: number): Promise<LocalGatewayState> => {
    setGatewayBusy(true);
    try {
      const targetPort = port != null ? await saveGatewayPort(port) : await getSavedGatewayPort();
      await saveGatewayEnabledPref(true);
      const ip = await detectDeviceLocalIp();
      const st = await startLocalGateway(targetPort, ip);
      setGateway(st);
      return st;
    } finally {
      setGatewayBusy(false);
    }
  }, []);

  const stopGateway = useCallback(async (): Promise<LocalGatewayState> => {
    setGatewayBusy(true);
    try {
      await saveGatewayEnabledPref(false);
      const st = await stopLocalGateway();
      setGateway(st);
      return st;
    } finally {
      setGatewayBusy(false);
    }
  }, []);

  // Bootstrap standalone Lite mode: restore prefs, auto-create persistent key, ready immediately
  useEffect(() => {
    (async () => {
      try {
        client.configure({
          baseUrl: 'direct://tencent-codebuddy',
          authMode: 'local',
        });

        const [savedTheme, savedRealm] = await Promise.all([
          storeGetJSON<'dark' | 'light' | 'system'>(KEY_THEME, 'dark'),
          storeGetJSON<Realm>(KEY_REALM, 'cn'),
        ]);
        setThemeModeState(savedTheme);
        setRealmState(savedRealm);

        const [{ key }, ckStatus] = await Promise.all([
          localEngine.ensureAutoKey(),
          localEngine.getDailyCheckinStatus(),
        ]);
        setAutoKey(key);
        setCheckinStatus(ckStatus);
      } catch {
        // continue gracefully
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // After ready: request notification permission (Android 13+), auto-start background gateway, schedule daily check-in
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    (async () => {
      // Android 13+ notification permission for foreground keep-alive notification (non-blocking)
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        try {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        } catch {
          // ignore
        }
      }

      if (cancelled) return;

      // Refresh battery optimization status
      const bat = await getBatteryOptimizationStatus();
      if (!cancelled) setBatteryStatus(bat);

      // Auto-start background HTTP gateway process when supported & enabled
      if (isLocalGatewaySupported()) {
        const enabled = await getGatewayEnabledPref();
        const port = await getSavedGatewayPort();
        if (!cancelled) {
          if (enabled) {
            const ip = await detectDeviceLocalIp();
            const st = await startLocalGateway(port, ip);
            if (!cancelled) setGateway(st);
          } else {
            const st = await getLocalGatewayStatus();
            if (!cancelled) setGateway({ ...st, port });
          }
        }
      }

      // Sync native low-power daily check-in alarm & silently run today's check-in if due
      const ck = await localEngine.getDailyCheckinStatus();
      if (!cancelled) setCheckinStatus(ck);
      await scheduleNativeDailyCheckin(ck.enabled, ck.hour);
      await localEngine.maybeRunDailyAutoCheckin(false).catch(() => {});
      const updatedCk = await localEngine.getDailyCheckinStatus();
      if (!cancelled) setCheckinStatus(updatedCk);
    })();

    return () => {
      cancelled = true;
    };
  }, [ready]);

  // Event-driven updates on app resume & native daily alarm tick (zero background polling!)
  useEffect(() => {
    if (!ready) return;

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      const prev = lastAppState.current;
      lastAppState.current = nextState;
      if ((prev === 'background' || prev === 'inactive') && nextState === 'active') {
        refreshGatewayStatus().catch(() => {});
        refreshBatteryStatus().catch(() => {});
        localEngine
          .maybeRunDailyAutoCheckin(false)
          .then(() => refreshCheckinStatus())
          .catch(() => {});
      }
    });

    const unsubTick = subscribeDailyCheckinTick(() => {
      localEngine
        .maybeRunDailyAutoCheckin(false)
        .then(() => refreshCheckinStatus())
        .catch(() => {});
    });

    return () => {
      appStateSub.remove();
      unsubTick();
    };
  }, [ready, refreshBatteryStatus, refreshCheckinStatus, refreshGatewayStatus]);

  const colors = useMemo(() => {
    const resolved = themeMode === 'system' ? systemScheme : themeMode;
    return resolved === 'light' ? lightPalette : darkPalette;
  }, [systemScheme, themeMode]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      authenticated: true,
      realm,
      setRealm,
      themeMode,
      setThemeMode,
      colors,
      toast,
      showToast,
      autoKey,
      resetAutoKey,
      batteryStatus,
      refreshBatteryStatus,
      requestBatteryExemption,
      openSystemAppSettings,
      checkinStatus,
      refreshCheckinStatus,
      updateCheckinConfig,
      runCheckinNow,
      gateway,
      gatewayBusy,
      startGateway,
      stopGateway,
      refreshGatewayStatus,
    }),
    [
      ready,
      realm,
      setRealm,
      themeMode,
      setThemeMode,
      colors,
      toast,
      showToast,
      autoKey,
      resetAutoKey,
      batteryStatus,
      refreshBatteryStatus,
      requestBatteryExemption,
      openSystemAppSettings,
      checkinStatus,
      refreshCheckinStatus,
      updateCheckinConfig,
      runCheckinNow,
      gateway,
      gatewayBusy,
      startGateway,
      stopGateway,
      refreshGatewayStatus,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
