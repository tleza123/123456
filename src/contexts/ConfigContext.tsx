import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { runtime } from '../lib/runtime';
import {
  loadConfigAndActivities,
  normalizePromptPayConfig,
  readCachedActivities,
  readSanitizedCachedConfig,
  resolveActivity as resolveActivityHelper,
  resolveDeShopActivityId,
  writeCachedActivities,
  writeSanitizedCachedConfig
} from '../services/configService';
import type { Activity } from '../types/activity';
import type { AppConfig } from '../types/config';

export interface ConfigContextValue {
  appConfig: AppConfig;
  allTasks: Activity[];
  loading: boolean;
  syncStatus: 'idle' | 'updating' | 'ready' | 'error';
  syncMessage: string;
  configFreshLoaded: boolean;
  reloadConfig: (force?: boolean) => Promise<void>;
  resolveActivity: (ref: unknown) => Activity | null;
  deShopActivityId: string;
  setAppConfig: React.Dispatch<React.SetStateAction<AppConfig>>;
  setAllTasks: React.Dispatch<React.SetStateAction<Activity[]>>;
}

const ConfigContext = createContext<ConfigContextValue | null>(null);

export const ConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialCfg = useMemo(() => {
    const cached = readSanitizedCachedConfig();
    return cached ? normalizePromptPayConfig(cached as AppConfig) : {};
  }, []);
  const initialActs = useMemo(() => readCachedActivities() || [], []);

  const [appConfig, setAppConfig] = useState<AppConfig>(initialCfg);
  const [allTasks, setAllTasks] = useState<Activity[]>(initialActs);
  const [loading, setLoading] = useState<boolean>(initialActs.length === 0);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'updating' | 'ready' | 'error'>(
    initialActs.length > 0 ? 'updating' : 'idle'
  );
  const [syncMessage, setSyncMessage] = useState<string>(
    initialActs.length > 0 ? 'กำลังอัปเดตข้อมูล...' : 'กำลังโหลด...'
  );
  const [configFreshLoaded, setConfigFreshLoaded] = useState<boolean>(false);

  const generationRef = useRef(0);
  const lastLoadedAtRef = useRef(0);
  const hasCachedActsRef = useRef(initialActs.length > 0);

  const reloadConfig = useCallback(async (force = false) => {
    if (force) runtime.invalidate('configuration');
    const generation = ++generationRef.current;
    const hasExisting = hasCachedActsRef.current || allTasks.length > 0;
    setSyncStatus('updating');
    setSyncMessage(hasExisting ? 'กำลังอัปเดตข้อมูล...' : 'กำลังโหลด...');

    try {
      const { config, tasks } = await loadConfigAndActivities();
      if (generation !== generationRef.current) return;

      setAppConfig(config);
      setAllTasks(tasks);
      writeSanitizedCachedConfig(config);
      writeCachedActivities(tasks);
      hasCachedActsRef.current = tasks.length > 0;
      lastLoadedAtRef.current = Date.now();
      setLoading(false);
      setConfigFreshLoaded(true);
      setSyncStatus('ready');
      setSyncMessage('');
    } catch {
      if (generation !== generationRef.current) return;
      setLoading(false);
      setConfigFreshLoaded(true);
      setSyncStatus('error');
      setSyncMessage(
        hasCachedActsRef.current
          ? 'แสดงข้อมูลที่บันทึกไว้ อัปเดตไม่สำเร็จ'
          : 'โหลดข้อมูลไม่สำเร็จ'
      );
    }
  }, [allTasks.length]);

  useEffect(() => {
    void reloadConfig(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden && Date.now() - lastLoadedAtRef.current >= 60000) {
        void reloadConfig(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [reloadConfig]);

  const deShopActivityId = useMemo(() => resolveDeShopActivityId(allTasks), [allTasks]);

  const resolveActivity = useCallback(
    (ref: unknown) => resolveActivityHelper(allTasks, ref),
    [allTasks]
  );

  const value = useMemo<ConfigContextValue>(
    () => ({
      appConfig,
      allTasks,
      loading,
      syncStatus,
      syncMessage,
      configFreshLoaded,
      reloadConfig,
      resolveActivity,
      deShopActivityId,
      setAppConfig,
      setAllTasks
    }),
    [
      appConfig,
      allTasks,
      loading,
      syncStatus,
      syncMessage,
      configFreshLoaded,
      reloadConfig,
      resolveActivity,
      deShopActivityId
    ]
  );

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
};

export function useConfig(): ConfigContextValue {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useConfig must be used inside ConfigProvider');
  return ctx;
}
