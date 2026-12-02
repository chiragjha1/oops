"use client";

import { useEffect } from "react";
import { useTheme } from "@/components/theme/theme-provider";
import type { ThemePreference } from "@/types/database";

export function ThemeSync({ serverTheme }: { serverTheme: ThemePreference }) {
  const { setPreference } = useTheme();

  useEffect(() => {
    try {
      const local = window.localStorage.getItem("oops-theme");
      if (!local) {
        setPreference(serverTheme);
      }
    } catch {
      setPreference(serverTheme);
    }
  }, [serverTheme, setPreference]);

  return null;
}
