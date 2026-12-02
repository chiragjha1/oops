"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Play, Search, Plus, PlusSquare, Bookmark, User } from "lucide-react";

const NAV_ITEMS = [
  { href: "/feed", label: "Feed", icon: Play },
  { href: "/explore", label: "Explore", icon: Search },
  { href: "/upload", label: "Upload", icon: PlusSquare },
  { href: "/library", label: "Library", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: User },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);

  const activePendingHref =
    pendingNav && pendingNav.fromPath === pathname ? pendingNav.href : null;
  const isNavigating = activePendingHref !== null;

  const effectivePath = activePendingHref ?? pathname;
  const immersiveFeed =
    effectivePath === "/feed" ||
    effectivePath.startsWith("/feed/") ||
    effectivePath.startsWith("/watch/");

  const isActive = (href: string) =>
    effectivePath === href || effectivePath.startsWith(`${href}/`);

  const handleNavClick = (href: string) => {
    if (pathname === href || pathname.startsWith(`${href}/`)) return;
    setPendingNav({ href, fromPath: pathname });
  };

  return (
    <div className="min-h-dvh bg-surface-primary text-ink-primary flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-56 md:shrink-0 md:border-r md:border-line-subtle md:h-dvh md:sticky md:top-0 px-4 py-6 bg-surface-primary">
        <Link
          href="/feed"
          prefetch
          onClick={() => handleNavClick("/feed")}
          className="px-3 mb-8 text-2xl font-semibold tracking-tight lowercase text-ink-primary active:opacity-70 transition-opacity touch-manipulation"
        >
          oops
        </Link>

        <nav aria-label="Primary" className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={() => handleNavClick(item.href)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-all active:scale-[0.98] active:opacity-75 touch-manipulation ${
                  active
                    ? "bg-surface-secondary text-ink-primary font-medium"
                    : "text-ink-secondary hover:text-ink-primary hover:bg-surface-secondary/60"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2 : 1.6} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main
        className={`relative flex-1 min-w-0 ${
          immersiveFeed ? "h-dvh overflow-hidden" : "pb-20 md:pb-8"
        }`}
      >
        {isNavigating && (
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 md:left-56 z-50 h-0.5 bg-surface-tertiary overflow-hidden"
          >
            <div className="h-full w-1/2 bg-ink-primary animate-[nav-progress_1s_ease-in-out_infinite]" />
          </div>
        )}
        {children}
      </main>

      {/* Mobile Bottom Navigation (icon-only dock) */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t safe-pb"
        style={{
          backgroundColor: "var(--dock-bg)",
          borderColor: "var(--dock-border)",
        }}
      >
        <div className="grid grid-cols-5 h-14 items-center px-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            const isUpload = item.href === "/upload";

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={() => handleNavClick(item.href)}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className="flex items-center justify-center min-h-[44px] transition-transform active:scale-95 active:opacity-70 touch-manipulation"
              >
                {isUpload ? (
                  <span
                    className="w-10 h-9 rounded-[11px] flex items-center justify-center"
                    style={{
                      backgroundColor: "var(--dock-upload-bg)",
                      color: "var(--dock-upload-fg)",
                    }}
                  >
                    <Plus className="w-5 h-5" strokeWidth={2.25} />
                  </span>
                ) : (
                  <span
                    className="px-5 py-2 rounded-full flex items-center justify-center transition-colors"
                    style={{
                      backgroundColor: active ? "var(--dock-pill)" : "transparent",
                      color: active ? "var(--dock-icon-active)" : "var(--dock-icon-muted)",
                    }}
                  >
                    <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.1 : 1.75} />
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
