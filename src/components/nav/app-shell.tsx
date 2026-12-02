"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Play, Search, PlusSquare, Bookmark, User } from "lucide-react";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/feed", label: "Feed", icon: Play },
  { href: "/explore", label: "Explore", icon: Search },
  { href: "/upload", label: "Upload", icon: PlusSquare },
  { href: "/library", label: "Library", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: User },
] as const;

export function AppShell({
  children,
  immersiveFeed = false,
}: {
  children: ReactNode;
  immersiveFeed?: boolean;
}) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-dvh bg-surface-primary text-ink-primary flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-56 md:shrink-0 md:border-r md:border-line-subtle md:h-dvh md:sticky md:top-0 px-4 py-6 bg-surface-primary">
        <Link
          href="/feed"
          className="px-3 mb-8 text-2xl font-semibold tracking-tight lowercase text-ink-primary"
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
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-colors ${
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
        className={`flex-1 min-w-0 ${
          immersiveFeed ? "h-dvh overflow-hidden" : "pb-20 md:pb-8"
        }`}
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface-primary border-t border-line-subtle safe-pb"
      >
        <div className="grid grid-cols-5 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] leading-none min-h-[44px] ${
                  active ? "text-ink-primary font-medium" : "text-ink-muted"
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.1 : 1.6} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
