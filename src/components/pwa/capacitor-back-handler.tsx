"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";

export function CapacitorBackHandler() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener(
      "backButton",
      ({ canGoBack }) => {
        const path = window.location.pathname;
        if (canGoBack && path !== "/feed" && path !== "/login") {
          window.history.back();
        } else {
          void CapacitorApp.minimizeApp();
        }
      }
    );

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, []);

  return null;
}
