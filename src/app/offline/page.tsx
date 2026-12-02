"use client";

import { WifiOff, RefreshCw } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="min-h-dvh bg-surface-primary text-ink-primary flex flex-col items-center justify-center px-6 text-center">
      <WifiOff className="w-8 h-8 text-ink-secondary mb-4" strokeWidth={1.5} />
      <h1 className="text-xl font-semibold tracking-tight mb-2">You are offline</h1>
      <p className="text-sm text-ink-secondary max-w-xs mb-6">
        Reconnect to load videos and sync your review schedule.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md cursor-pointer"
      >
        <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
        Try again
      </button>
    </main>
  );
}
