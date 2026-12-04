import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export function usePwaUpdate() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !('serviceWorker' in navigator) || !import.meta.env.PROD) {
      return;
    }

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let intervalId: ReturnType<typeof setInterval> | null = null;

    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(installing);
            }
          });
        });

        // Periodically check for PWA updates every 15 minutes
        intervalId = setInterval(() => {
          void reg.update();
        }, 15 * 60 * 1000);
      })
      .catch(() => {
        // Ignore SW errors in restricted environments
      });

    return () => {
      if (intervalId) clearInterval(intervalId);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const applyPwaUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  };

  return {
    hasPwaUpdate: Boolean(waitingWorker),
    applyPwaUpdate,
  };
}
