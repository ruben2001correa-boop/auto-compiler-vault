import { useEffect, useState } from 'react';
import { isKnownServerReachable, probeServerHealth } from '../game/netUtils';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() => {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine || isKnownServerReachable();
  });

  useEffect(() => {
    let active = true;

    const verifyConnection = async () => {
      const reachable = await probeServerHealth(2800);
      if (!active) return;
      if (reachable) {
        setIsOnline(true);
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
      }
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      if (isKnownServerReachable(12_000)) {
        void verifyConnection();
        return;
      }
      void verifyConnection();
    };
    const handleServerState = (evt: Event) => {
      const custom = evt as CustomEvent<{ online?: boolean }>;
      if (typeof custom.detail?.online === 'boolean') {
        if (custom.detail.online) {
          setIsOnline(true);
        } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsOnline(false);
        }
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void verifyConnection();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('marea:connection-state', handleServerState);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('marea:connection-state', handleServerState);
    };
  }, []);

  return isOnline;
}
