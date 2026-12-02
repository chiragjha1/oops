"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((registration) => {
          if (registration.waiting) {
            setWaitingWorker(registration.waiting);
            setUpdateReady(true);
          }

          registration.addEventListener("updatefound", () => {
            const nextWorker = registration.installing;
            if (!nextWorker) return;
            nextWorker.addEventListener("statechange", () => {
              if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(nextWorker);
                setUpdateReady(true);
              }
            });
          });
        })
        .catch(() => {
          // Service worker registration failed or unsupported
        });
    }
  }, []);

  const handleApplyUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    }
    window.location.reload();
  };

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 text-xs font-medium bg-surface-secondary border border-line-strong text-ink-primary rounded-md"
        >
          Offline
        </div>
      )}
      {updateReady && (
        <div
          role="status"
          className="fixed top-2 right-3 z-50 flex items-center gap-3 px-3 py-2 text-xs bg-surface-secondary border border-line-strong text-ink-primary rounded-md"
        >
          <span>Update ready</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="underline font-medium cursor-pointer"
          >
            Reload
          </button>
        </div>
      )}
    </>
  );
}
