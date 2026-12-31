import { useEffect, useRef } from 'react';
import { getDb } from '../services/firebase';

export function useActivityListener<T = Record<string, unknown>>(params: {
  enabled: boolean;
  collectionName: 'votes' | 'comments';
  activityId: string;
  studentId: string;
  onData: (rows: T[]) => void;
}): void {
  const { enabled, collectionName, activityId, studentId, onData } = params;
  const onDataRef = useRef(onData);
  onDataRef.current = onData;

  useEffect(() => {
    if (!enabled || !activityId || !studentId) return;
    let stop: (() => void) | null = null;
    let cancelled = false;

    const teardown = () => {
      if (stop) {
        try {
          stop();
        } catch {
          // Ignore listener stop errors
        }
        stop = null;
      }
    };

    const start = async () => {
      if (cancelled || document.hidden) return;
      try {
        const db = await getDb();
        if (cancelled || document.hidden || !db) return;
        let query = db.collection(collectionName).where('activityId', '==', activityId);
        if (collectionName === 'comments') {
          query = query.orderBy('createdAt', 'desc').limit(30);
        }
        if (typeof query.onSnapshot !== 'function') return;
        teardown();
        stop = query.onSnapshot(
          (snapshot: any) => {
            if (cancelled || document.hidden) return;
            const rows: T[] = [];
            snapshot.forEach((doc: any) => {
              const data = doc.data ? doc.data() : {};
              rows.push(
                (collectionName === 'comments' ? { id: doc.id, ...data } : data) as T
              );
            });
            onDataRef.current(rows);
          },
          () => {
            teardown();
          }
        );
      } catch {
        teardown();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) teardown();
      else void start();
    };
    const handlePageHide = () => teardown();

    void start();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      teardown();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [enabled, collectionName, activityId, studentId]);
}
