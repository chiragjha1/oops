"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/feed";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      router.replace(nextPath.startsWith("/") ? nextPath : "/feed");
      router.refresh();
    } catch {
      setErrorMessage("Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(
            nextPath.startsWith("/") ? nextPath : "/feed"
          )}`,
        },
      });
      if (error) {
        setErrorMessage(error.message);
        setGoogleLoading(false);
      }
    } catch {
      setErrorMessage("Unable to start Google sign-in.");
      setGoogleLoading(false);
    }
  };

  return (
    <>
      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium mb-1.5">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary placeholder:text-ink-muted"
            placeholder="you@university.edu"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="text-sm font-medium">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-ink-secondary hover:text-ink-primary"
            >
              Forgot password
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
          />
        </div>

        {errorMessage && (
          <p role="alert" className="text-sm text-ink-primary border-l-2 border-line-strong pl-3 py-0.5">
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="btn-primary w-full h-11 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
        <span className="text-xs text-ink-muted">or</span>
        <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading || googleLoading}
        className="w-full h-11 text-sm font-medium border border-line-strong bg-surface-primary text-ink-primary hover:bg-surface-secondary rounded-md disabled:opacity-50 cursor-pointer"
      >
        {googleLoading ? "Connecting..." : "Continue with Google"}
      </button>

      <p className="mt-6 text-sm text-ink-secondary">
        No account?{" "}
        <Link href="/register" className="text-ink-primary font-medium underline underline-offset-4">
          Create account
        </Link>
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Sign in">
      <Suspense fallback={<div className="h-64" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
