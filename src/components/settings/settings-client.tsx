"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useTheme } from "@/components/theme/theme-provider";
import type { ThemePreference } from "@/types/database";
import type { SubjectRow, UserContextSummary } from "@/types/domain";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function SettingsClient({
  user,
  subjects,
  vapidPublicKey,
}: {
  user: UserContextSummary;
  subjects: SubjectRow[];
  vapidPublicKey: string | null;
}) {
  const router = useRouter();
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();

  const [displayName, setDisplayName] = useState(user.displayName);
  const [semester, setSemester] = useState(user.semester ? String(user.semester) : "");
  const [preferredSubjectIds, setPreferredSubjectIds] = useState<string[]>(
    user.preferences.preferredSubjectIds
  );
  const [defaultSpeed, setDefaultSpeed] = useState<number>(
    user.preferences.defaultPlaybackSpeed
  );
  const [autoplay, setAutoplay] = useState<boolean>(user.preferences.autoplay);
  const [dailyNewLimit, setDailyNewLimit] = useState<number>(
    user.preferences.dailyNewLimit
  );
  const [remindersEnabled, setRemindersEnabled] = useState<boolean>(
    user.preferences.remindersEnabled
  );
  const [reminderHour, setReminderHour] = useState<number>(
    user.preferences.reminderHour
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const toggleSubject = (id: string) => {
    setPreferredSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleThemeSelect = async (next: ThemePreference) => {
    setThemePreference(next);
    const supabase = createClient();
    await supabase
      .from("user_preferences")
      .upsert({ user_id: user.id, theme: next });
  };

  const handleToggleReminders = async (enabled: boolean) => {
    setReminderStatus(null);
    if (!enabled) {
      setRemindersEnabled(false);
      await fetch("/api/notifications/subscribe", { method: "DELETE" }).catch(() => {});
      const supabase = createClient();
      await supabase
        .from("user_preferences")
        .upsert({ user_id: user.id, reminders_enabled: false });
      return;
    }

    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setReminderStatus("Background notifications are not supported on this browser.");
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setReminderStatus("Notification permission was not granted.");
      return;
    }

    if (vapidPublicKey) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        const subscription =
          existing ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          }));

        await fetch("/api/notifications/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch {
        setReminderStatus("Unable to register push subscription.");
        return;
      }
    } else {
      setReminderStatus("Reminders enabled locally; server push keys are not configured.");
    }

    setRemindersEnabled(true);
    const supabase = createClient();
    await supabase
      .from("user_preferences")
      .upsert({ user_id: user.id, reminders_enabled: true });
  };

  const handleSavePreferences = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const supabase = createClient();
      const trimmedName = displayName.trim() || user.displayName;
      const semNum = semester ? Number(semester) : null;

      await Promise.all([
        supabase
          .from("profiles")
          .update({ display_name: trimmedName, semester: semNum })
          .eq("id", user.id),
        supabase.from("user_preferences").upsert({
          user_id: user.id,
          theme: themePreference,
          default_playback_speed: defaultSpeed,
          autoplay,
          daily_new_limit: dailyNewLimit,
          reminders_enabled: remindersEnabled,
          reminder_hour: reminderHour,
          preferred_subject_ids: preferredSubjectIds,
        }),
      ]);

      setSaveMessage("Settings saved.");
      router.refresh();
    } catch {
      setSaveMessage("Unable to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (newPassword.length < 8) {
      setPasswordMessage("Password must be at least 8 characters.");
      return;
    }
    setPasswordSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordMessage(error.message);
      } else {
        setNewPassword("");
        setPasswordMessage("Password updated.");
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleLogout = async () => {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_USER_CACHE" });
    }
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== "DELETE") return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_USER_CACHE" });
      }
      const res = await fetch("/api/account", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to delete account.");
      }
      router.replace("/login");
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Unable to delete account.");
      setDeleteBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-5 py-8 space-y-10">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      {/* Theme */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Theme</h2>
        <div className="grid grid-cols-3 gap-2">
          {(["light", "dark", "system"] as const).map((t) => {
            const active = themePreference === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => void handleThemeSelect(t)}
                className={`h-10 text-sm capitalize border rounded-md cursor-pointer ${
                  active
                    ? "btn-primary border-transparent font-medium"
                    : "border-line-strong text-ink-secondary hover:text-ink-primary"
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>
      </section>

      {/* Account & Playback & Learning Preferences */}
      <form onSubmit={handleSavePreferences} className="space-y-6 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs text-ink-secondary mb-1.5">
              Display name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
            />
          </div>

          <div>
            <label htmlFor="set-semester" className="block text-xs text-ink-secondary mb-1.5">
              Semester
            </label>
            <select
              id="set-semester"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
            >
              <option value="">Unspecified</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Semester {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-speed" className="block text-xs text-ink-secondary mb-1.5">
              Default playback speed
            </label>
            <select
              id="set-speed"
              value={defaultSpeed}
              onChange={(e) => setDefaultSpeed(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-daily-limit" className="block text-xs text-ink-secondary mb-1.5">
              Daily new concepts limit
            </label>
            <input
              id="set-daily-limit"
              type="number"
              min={1}
              max={100}
              value={dailyNewLimit}
              onChange={(e) => setDailyNewLimit(Math.max(1, Math.min(100, Number(e.target.value))))}
              className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
            />
          </div>
        </div>

        <label className="flex items-center justify-between py-1 cursor-pointer">
          <span className="text-sm">Autoplay active video</span>
          <input
            type="checkbox"
            checked={autoplay}
            onChange={(e) => setAutoplay(e.target.checked)}
            className="w-4 h-4 accent-current"
          />
        </label>

        {subjects.length > 0 && (
          <div className="space-y-2">
            <span className="block text-xs text-ink-secondary">Preferred subjects</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {subjects.map((subj) => {
                const active = preferredSubjectIds.includes(subj.id);
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => toggleSubject(subj.id)}
                    className={`flex items-center justify-between px-3 py-2 text-xs border rounded-md text-left cursor-pointer ${
                      active
                        ? "border-ink-primary bg-surface-secondary font-medium"
                        : "border-line-subtle text-ink-secondary"
                    }`}
                  >
                    <span className="truncate pr-2">{subj.name}</span>
                    <span>{active ? "Selected" : "Add"}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {saveMessage && <p className="text-xs text-ink-secondary">{saveMessage}</p>}

        <button
          type="submit"
          disabled={saving}
          className="btn-primary h-10 px-5 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : "Save preferences"}
        </button>
      </form>

      {/* Review Reminders */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Review reminders</h2>
        <div className="flex items-center justify-between">
          <span className="text-sm text-ink-secondary">Notify when concepts are due</span>
          <button
            type="button"
            onClick={() => void handleToggleReminders(!remindersEnabled)}
            className={`px-3.5 py-1.5 text-xs font-medium border rounded-md cursor-pointer ${
              remindersEnabled
                ? "btn-primary border-transparent"
                : "border-line-strong text-ink-primary"
            }`}
          >
            {remindersEnabled ? "Enabled" : "Enable"}
          </button>
        </div>

        {remindersEnabled && (
          <div className="flex items-center gap-3">
            <label htmlFor="reminder-hour" className="text-xs text-ink-secondary">
              Preferred UTC hour
            </label>
            <select
              id="reminder-hour"
              value={reminderHour}
              onChange={(e) => setReminderHour(Number(e.target.value))}
              className="h-9 px-2.5 text-xs bg-surface-primary border border-line-strong rounded-md"
            >
              {Array.from({ length: 24 }).map((_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00 UTC
                </option>
              ))}
            </select>
          </div>
        )}

        {reminderStatus && <p className="text-xs text-ink-secondary">{reminderStatus}</p>}
      </section>

      {/* Password Management */}
      <form onSubmit={handlePasswordUpdate} className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Password</h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            aria-label="New password"
            className="flex-1 h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
          />
          <button
            type="submit"
            disabled={passwordSaving}
            className="h-10 px-4 text-sm font-medium border border-line-strong rounded-md hover:bg-surface-secondary cursor-pointer"
          >
            {passwordSaving ? "Updating..." : "Update password"}
          </button>
        </div>
        {passwordMessage && <p className="text-xs text-ink-secondary">{passwordMessage}</p>}
      </form>

      {/* Account Actions */}
      <section className="space-y-4 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Account</h2>
        <p className="text-xs text-ink-secondary">{user.email}</p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="h-10 px-5 text-sm font-medium border border-line-strong rounded-md hover:bg-surface-secondary cursor-pointer"
          >
            Sign out
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="h-10 px-5 text-sm font-medium border border-line-subtle text-ink-secondary hover:text-ink-primary hover:border-line-strong rounded-md cursor-pointer"
          >
            Delete account
          </button>
        </div>
      </section>

      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm account deletion"
        >
          <div className="w-full md:max-w-sm bg-surface-primary text-ink-primary border-t md:border border-line-strong md:rounded-md p-5 space-y-4 safe-pb">
            <h2 className="text-base font-semibold">Delete account</h2>
            <p className="text-sm text-ink-secondary">
              This permanently removes your profile, learning history, bookmarks, and uploads. Type
              DELETE to confirm.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
            />
            {deleteError && <p className="text-xs border-l-2 border-line-strong pl-2">{deleteError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteConfirmText("");
                }}
                className="px-4 py-2 text-sm border border-line-strong rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmText !== "DELETE" || deleteBusy}
                onClick={() => void handleDeleteAccount()}
                className="btn-primary px-4 py-2 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
              >
                {deleteBusy ? "Deleting..." : "Confirm delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
