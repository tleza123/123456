import { useCallback, useEffect, useState } from 'react';
import { time } from '../lib/time';

export function useServerTime(tickMs = 0): {
  synced: boolean;
  nowMs: number;
  retrySync: () => Promise<boolean>;
} {
  const [synced, setSynced] = useState<boolean>(() => time.isSynced());
  const [nowMs, setNowMs] = useState<number>(() => time.now());

  useEffect(() => {
    let active = true;
    const unsub = time.subscribe(nextSynced => {
      if (!active) return;
      setSynced(nextSynced);
      setNowMs(time.now());
    });
    void time.ready().then(res => {
      if (!active) return;
      setSynced(res);
      setNowMs(time.now());
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!tickMs || tickMs <= 0) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const tick = () => {
      if (cancelled || document.hidden) return;
      setNowMs(time.now());
      timer = setTimeout(tick, tickMs);
    };

    const onVisibility = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (!document.hidden && !cancelled) {
        setNowMs(time.now());
        timer = setTimeout(tick, tickMs);
      }
    };

    if (!document.hidden) {
      timer = setTimeout(tick, tickMs);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tickMs]);

  const retrySync = useCallback(async () => {
    const ok = await time.sync();
    setSynced(ok);
    setNowMs(time.now());
    return ok;
  }, []);

  return { synced, nowMs, retrySync };
}
