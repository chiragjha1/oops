"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setErrorMessage("Display name is required.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: trimmedName,
          },
          emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
        },
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (data.session) {
        router.replace("/onboarding");
        router.refresh();
        return;
      }

      setVerificationSent(true);
    } catch {
      setErrorMessage("Unable to create account right now.");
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
          redirectTo: `${origin}/auth/callback?next=/onboarding`,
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

  if (verificationSent) {
    return (
      <AuthShell title="Verify email">
        <p className="text-sm text-ink-secondary mb-6">
          A verification link was sent to <span className="text-ink-primary">{email}</span>. Open
          the link to activate your account.
        </p>
        <Link
          href="/login"
          className="btn-primary inline-flex items-center justify-center w-full h-11 text-sm font-medium rounded-md"
        >
          Return to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create account">
      <form onSubmit={handleRegister} className="space-y-4">
        <div>
          <label htmlFor="reg-name" className="block text-sm font-medium mb-1.5">
            Display name
          </label>
          <input
            id="reg-name"
            type="text"
            autoComplete="name"
            required
            maxLength={64}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
            placeholder="Your name"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-sm font-medium mb-1.5">
            Email
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
            placeholder="you@university.edu"
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-sm font-medium mb-1.5">
            Password
          </label>
          <input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
            placeholder="Minimum 8 characters"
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
          {loading ? "Creating account..." : "Create account"}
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
        Already have an account?{" "}
        <Link href="/login" className="text-ink-primary font-medium underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
