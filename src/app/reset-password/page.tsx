"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      router.replace("/feed");
      router.refresh();
    } catch {
      setErrorMessage("Unable to update password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="New password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="new-password" className="block text-sm font-medium mb-1.5">
            Password
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
          />
        </div>

        <div>
          <label htmlFor="confirm-password" className="block text-sm font-medium mb-1.5">
            Confirm password
          </label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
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
          disabled={loading}
          className="btn-primary w-full h-11 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Saving..." : "Update password"}
        </button>
      </form>
    </AuthShell>
  );
}
