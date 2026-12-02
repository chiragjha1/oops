import type { ReactNode } from "react";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { ThemeSync } from "@/components/theme/theme-sync";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getAuthenticatedUserContext();

  return (
    <>
      <ThemeSync serverTheme={user.preferences.theme} />
      {children}
    </>
  );
}
