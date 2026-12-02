import type { ReactNode } from "react";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { ThemeSync } from "@/components/theme/theme-sync";
import { AppShell } from "@/components/nav/app-shell";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getAuthenticatedUserContext();

  return (
    <>
      <ThemeSync serverTheme={user.preferences.theme} />
      <AppShell>{children}</AppShell>
    </>
  );
}
