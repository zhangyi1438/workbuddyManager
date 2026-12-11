import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance } from 'react-native';
import { authApi, client } from '@/api/client';
import { darkPalette, lightPalette, type ThemePalette } from '@/theme/colors';
import type { AuthMode, Me, Realm, ServerProfile } from '@/types/api';
import { normalizeBaseUrl } from '@/utils/format';
import { secureGet, secureSet, storeGetJSON, storeSetJSON } from '@/utils/storage';
import {
  DEFAULT_GATEWAY_PORT,
  detectDeviceLocalIp,
  getGatewayEnabledPref,
  getSavedGatewayPort,
  saveGatewayEnabledPref,
  saveGatewayPort,
} from '@/utils/network';
import {
  getLocalGatewayStatus,
  isLocalGatewaySupported,
  startLocalGateway,
  stopLocalGateway,
  type LocalGatewayState,
} from '@/engine/localGateway';

const KEY_PROFILES = 'wb_server_profiles_v1';
const KEY_ACTIVE_ID = 'wb_active_profile_id_v1';
const KEY_THEME = 'wb_theme_mode_v1';
const KEY_REALM = 'wb_realm_v1';

const DEFAULT_LOCAL_PROFILE: ServerProfile = {
  id: 'standalone_local',
  name: '本机独立运行 (脱离电脑)',
  baseUrl: 'direct://tencent-codebuddy',
  authMode: 'local',
  username: '本机管理员',
  lastUsedAt: Date.now(),
};

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}

interface AppContextValue {
  ready: boolean;
  authenticated: boolean;
  me: Me | null;
  activeProfile: ServerProfile | null;
  profiles: ServerProfile[];
  realm: Realm;
  setRealm: (r: Realm) => void;
  themeMode: 'dark' | 'light' | 'system';
  setThemeMode: (m: 'dark' | 'light' | 'system') => void;
  colors: ThemePalette;
  toast: ToastState | null;
  showToast: (message: string, tone?: ToastState['tone']) => void;
  enterLocalMode: () => Promise<void>;
  loginWithSession: (opts: { name: string; baseUrl: string; username: string; password: string }) => Promise<void>;
  loginWithToken: (opts: { name: string; baseUrl: string; token: string }) => Promise<void>;
  enterDemoMode: () => Promise<void>;
  switchProfile: (profile: ServerProfile) => Promise<boolean>;
  deleteProfile: (id: string) => Promise<void>;
  logout: () => Promise<void>;
  gateway: LocalGatewayState;
  gatewayBusy: boolean;
  startGateway: (port?: number) => Promise<LocalGatewayState>;
  stopGateway: () => Promise<LocalGatewayState>;
  refreshGatewayStatus: () => Promise<LocalGatewayState>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [profiles, setProfiles] = useState<ServerProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<ServerProfile | null>(null);
  const [realm, setRealmState] = useState<Realm>('cn');
  const [themeMode, setThemeModeState] = useState<'dark' | 'light' | 'system'>('dark');
  const [systemScheme, setSystemScheme] = useState(Appearance.getColorScheme() ?? 'dark');
  const [toast, setToast] = useState<ToastState | null>(null);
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
    }, 3200);
  }, []);

  const setThemeMode = useCallback((m: 'dark' | 'light' | 'system') => {
    setThemeModeState(m);
    storeSetJSON(KEY_THEME, m);
  }, []);

  const setRealm = useCallback((r: Realm) => {
    setRealmState(r);
    storeSetJSON(KEY_REALM, r);
  }, []);

  const saveProfiles = useCallback(async (next: ServerProfile[], activeId?: string | null) => {
    setProfiles(next);
    await secureSet(KEY_PROFILES, JSON.stringify(next));
    if (activeId !== undefined) {
      await storeSetJSON(KEY_ACTIVE_ID, activeId);
    }
  }, []);

  const applyProfileToClient = useCallback(
    (profile: ServerProfile) => {
      client.configure({
        baseUrl: profile.baseUrl,
        authMode: profile.authMode,
        apiToken: profile.apiToken,
        sessionCookie: profile.sessionCookie,
        onUnauthorized: () => {
          setAuthenticated(false);
          setMe(null);
          showToast('远程会话已过期，请重新登录', 'warning');
        },
        onCookieCaptured: (cookie) => {
          setProfiles((prev) => {
            const updated = prev.map((p) => (p.id === profile.id ? { ...p, sessionCookie: cookie } : p));
            secureSet(KEY_PROFILES, JSON.stringify(updated));
            return updated;
          });
          setActiveProfile((prev) => (prev && prev.id === profile.id ? { ...prev, sessionCookie: cookie } : prev));
        },
      });
    },
    [showToast],
  );

  // Bootstrap: default directly to Standalone On-Device Mode (no PC or server needed!)
  useEffect(() => {
    (async () => {
      try {
        const savedTheme = await storeGetJSON<'dark' | 'light' | 'system'>(KEY_THEME, 'dark');
        const savedRealm = await storeGetJSON<Realm>(KEY_REALM, 'cn');
        setThemeModeState(savedTheme);
        setRealmState(savedRealm);

        const rawProfiles = await secureGet(KEY_PROFILES);
        let parsedProfiles: ServerProfile[] = rawProfiles ? JSON.parse(rawProfiles) : [];
        if (!parsedProfiles.some((p) => p.id === DEFAULT_LOCAL_PROFILE.id)) {
          parsedProfiles = [DEFAULT_LOCAL_PROFILE, ...parsedProfiles];
        }
        setProfiles(parsedProfiles);

        const activeId = await storeGetJSON<string | null>(KEY_ACTIVE_ID, DEFAULT_LOCAL_PROFILE.id);
        const found = parsedProfiles.find((p) => p.id === activeId) ?? DEFAULT_LOCAL_PROFILE;
        applyProfileToClient(found);
        setActiveProfile(found);

        if (found.authMode === 'local') {
          setMe({ username: '本机管理员', role: 'admin' });
          setAuthenticated(true);
        } else if (found.authMode === 'demo') {
          setMe({ username: 'admin', role: 'admin' });
          setAuthenticated(true);
        } else {
          try {
            const user = await authApi.me();
            setMe(user);
            setAuthenticated(true);
          } catch {
            // Fall back smoothly to local standalone mode if remote session expired
            applyProfileToClient(DEFAULT_LOCAL_PROFILE);
            setActiveProfile(DEFAULT_LOCAL_PROFILE);
            setMe({ username: '本机管理员', role: 'admin' });
            setAuthenticated(true);
          }
        }
      } catch {
        applyProfileToClient(DEFAULT_LOCAL_PROFILE);
        setActiveProfile(DEFAULT_LOCAL_PROFILE);
        setMe({ username: '本机管理员', role: 'admin' });
        setAuthenticated(true);
      } finally {
        setReady(true);
      }
    })();
  }, [applyProfileToClient]);

  const upsertProfile = useCallback(
    async (profile: ServerProfile) => {
      const filtered = profiles.filter(
        (p) => p.id !== profile.id && !(p.baseUrl === profile.baseUrl && p.authMode === profile.authMode),
      );
      const next = [profile, ...filtered];
      setActiveProfile(profile);
      await saveProfiles(next, profile.id);
    },
    [profiles, saveProfiles],
  );

  const enterLocalMode = useCallback(async () => {
    const localProfile: ServerProfile = { ...DEFAULT_LOCAL_PROFILE, lastUsedAt: Date.now() };
    applyProfileToClient(localProfile);
    setMe({ username: '本机管理员', role: 'admin' });
    setAuthenticated(true);
    await upsertProfile(localProfile);
    showToast('已切换到本机独立运行模式（手机直连腾讯，无需电脑）', 'success');
  }, [applyProfileToClient, showToast, upsertProfile]);

  const loginWithSession = useCallback(
    async ({ name, baseUrl, username, password }: { name: string; baseUrl: string; username: string; password: string }) => {
      const normalized = normalizeBaseUrl(baseUrl);
      if (!normalized) throw new Error('请输入有效的服务器地址');
      const profileId = `srv_${Date.now()}`;
      const draft: ServerProfile = {
        id: profileId,
        name: name.trim() || normalized.replace(/^https?:\/\//, ''),
        baseUrl: normalized,
        authMode: 'session',
        username: username.trim(),
        lastUsedAt: Date.now(),
      };
      applyProfileToClient(draft);
      const res = await authApi.login(username.trim(), password);
      const captured = client.getConfig().sessionCookie;
      const finalProfile: ServerProfile = { ...draft, sessionCookie: captured };
      setMe({ username: res.username, role: (res.role as 'admin' | 'viewer') || 'admin' });
      setAuthenticated(true);
      await upsertProfile(finalProfile);
      showToast(`已连接到 ${finalProfile.name}`, 'success');
    },
    [applyProfileToClient, showToast, upsertProfile],
  );

  const loginWithToken = useCallback(
    async ({ name, baseUrl, token }: { name: string; baseUrl: string; token: string }) => {
      const normalized = normalizeBaseUrl(baseUrl);
      if (!normalized) throw new Error('请输入有效的服务器地址');
      if (!token.trim()) throw new Error('请输入管理面 API Token');
      const draft: ServerProfile = {
        id: `tok_${Date.now()}`,
        name: name.trim() || normalized.replace(/^https?:\/\//, ''),
        baseUrl: normalized,
        authMode: 'token',
        apiToken: token.trim(),
        lastUsedAt: Date.now(),
      };
      applyProfileToClient(draft);
      const user = await authApi.me();
      setMe(user);
      setAuthenticated(true);
      await upsertProfile(draft);
      showToast(`已通过 API Token 连接到 ${draft.name}`, 'success');
    },
    [applyProfileToClient, showToast, upsertProfile],
  );

  const enterDemoMode = useCallback(async () => {
    const demoProfile: ServerProfile = {
      id: 'demo_builtin',
      name: '示例数据预览 (Demo)',
      baseUrl: 'demo://workbuddy-mobile',
      authMode: 'demo' as AuthMode,
      username: 'admin',
      lastUsedAt: Date.now(),
    };
    applyProfileToClient(demoProfile);
    setMe({ username: 'admin', role: 'admin' });
    setAuthenticated(true);
    await upsertProfile(demoProfile);
    showToast('已切换到内置示例数据模式', 'success');
  }, [applyProfileToClient, showToast, upsertProfile]);

  const switchProfile = useCallback(
    async (profile: ServerProfile): Promise<boolean> => {
      applyProfileToClient(profile);
      if (profile.authMode === 'local' || profile.authMode === 'demo') {
        setActiveProfile(profile);
        setMe({ username: profile.authMode === 'local' ? '本机管理员' : 'admin', role: 'admin' });
        setAuthenticated(true);
        await storeSetJSON(KEY_ACTIVE_ID, profile.id);
        showToast(`已切换到 ${profile.name}`, 'success');
        return true;
      }
      try {
        const user = await authApi.me();
        const updated = { ...profile, lastUsedAt: Date.now() };
        setActiveProfile(updated);
        setMe(user);
        setAuthenticated(true);
        await saveProfiles(
          profiles.map((p) => (p.id === profile.id ? updated : p)),
          profile.id,
        );
        showToast(`已切换到 ${profile.name}`, 'success');
        return true;
      } catch (e: unknown) {
        showToast(e instanceof Error ? e.message : '会话已失效，请重新登录该服务器', 'warning');
        return false;
      }
    },
    [applyProfileToClient, profiles, saveProfiles, showToast],
  );

  const deleteProfile = useCallback(
    async (id: string) => {
      if (id === DEFAULT_LOCAL_PROFILE.id) {
        showToast('本机独立模式不可删除', 'warning');
        return;
      }
      const next = profiles.filter((p) => p.id !== id);
      await saveProfiles(next, activeProfile?.id === id ? DEFAULT_LOCAL_PROFILE.id : activeProfile?.id);
      if (activeProfile?.id === id) {
        await enterLocalMode();
      }
    },
    [activeProfile?.id, enterLocalMode, profiles, saveProfiles, showToast],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    setAuthenticated(false);
    setMe(null);
    await storeSetJSON(KEY_ACTIVE_ID, null);
  }, []);

  const refreshGatewayStatus = useCallback(async (): Promise<LocalGatewayState> => {
    const st = await getLocalGatewayStatus();
    setGateway(st);
    return st;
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

  // Auto-start built-in local HTTP gateway when running in standalone local mode on Android APK
  useEffect(() => {
    if (!ready) return;
    if (activeProfile?.authMode !== 'local') return;
    if (!isLocalGatewaySupported()) return;

    let cancelled = false;
    (async () => {
      const enabled = await getGatewayEnabledPref();
      const port = await getSavedGatewayPort();
      if (cancelled) return;
      if (!enabled) {
        const st = await getLocalGatewayStatus();
        if (!cancelled) setGateway({ ...st, port });
        return;
      }
      const ip = await detectDeviceLocalIp();
      const st = await startLocalGateway(port, ip);
      if (!cancelled) setGateway(st);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, activeProfile?.authMode]);

  const colors = useMemo(() => {
    const resolved = themeMode === 'system' ? systemScheme : themeMode;
    return resolved === 'light' ? lightPalette : darkPalette;
  }, [systemScheme, themeMode]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      authenticated,
      me,
      activeProfile,
      profiles,
      realm,
      setRealm,
      themeMode,
      setThemeMode,
      colors,
      toast,
      showToast,
      enterLocalMode,
      loginWithSession,
      loginWithToken,
      enterDemoMode,
      switchProfile,
      deleteProfile,
      logout,
      gateway,
      gatewayBusy,
      startGateway,
      stopGateway,
      refreshGatewayStatus,
    }),
    [
      ready,
      authenticated,
      me,
      activeProfile,
      profiles,
      realm,
      setRealm,
      themeMode,
      setThemeMode,
      colors,
      toast,
      showToast,
      enterLocalMode,
      loginWithSession,
      loginWithToken,
      enterDemoMode,
      switchProfile,
      deleteProfile,
      logout,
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
