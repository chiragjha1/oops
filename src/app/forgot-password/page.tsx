"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      setSent(true);
    } catch {
      setErrorMessage("Unable to send reset link.");
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthShell title="Check your email">
        <p className="text-sm text-ink-secondary mb-6">
          If an account exists for <span className="text-ink-primary">{email}</span>, a password
          reset link has been sent.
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
    <AuthShell title="Reset password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="forgot-email" className="block text-sm font-medium mb-1.5">
            Email
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
            placeholder="you@university.edu"
          />
        </div>

        {errorMessage && (
          <p role="alert" className="text-sm text-ink-primary border-l-2 border-line-strong pl-3 py-0.5">
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full h-11 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>

      <p className="mt-6 text-sm text-ink-secondary">
        <Link href="/login" className="text-ink-primary font-medium underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
