import { useEffect, useRef } from 'react';

export function useAutoRefresh(fetchFn: (force: boolean | string[], silent?: boolean) => Promise<void> | void, tablesToRefresh: string[] | boolean = true, intervalMs: number = 60000) {
  const fetchFnRef = useRef(fetchFn);

  useEffect(() => {
    fetchFnRef.current = fetchFn;
  }, [fetchFn]);

  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    const tick = () => {
      // Only refresh if the document is visible
      if (document.visibilityState === 'visible') {
        fetchFnRef.current(tablesToRefresh, true); // silent = true
      }
    };

    intervalId = setInterval(tick, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchFnRef.current(tablesToRefresh, true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [intervalMs]);
}
