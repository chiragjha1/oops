import type { ReactNode } from "react";

export function AuthShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-dvh bg-surface-primary text-ink-primary flex flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <span className="text-2xl font-semibold tracking-tight lowercase">oops</span>
        </div>
        <h1 className="text-xl font-semibold tracking-tight mb-6">{title}</h1>
        {children}
      </div>
    </main>
  );
}
