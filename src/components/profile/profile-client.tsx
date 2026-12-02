"use client";

import Link from "next/link";
import { Settings, Shield } from "lucide-react";
import type { SubjectRow, UserRole } from "@/types/domain";

export interface ProfileAnalytics {
  reviewedToday: number;
  dueNow: number;
  newEncountered: number;
  dailySeries: Array<{ dateLabel: string; count: number }>;
  ratingBreakdown: { again: number; hard: number; good: number; easy: number };
  bySubject: Array<{ subjectName: string; count: number }>;
  recentUploads: Array<{ id: string; title: string; subjectName: string; createdAt: string }>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "O";
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? "O").toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

export function ProfileClient({
  displayName,
  avatarUrl,
  semester,
  role,
  preferredSubjects,
  analytics,
}: {
  displayName: string;
  avatarUrl: string | null;
  semester: number | null;
  role: UserRole;
  preferredSubjects: SubjectRow[];
  analytics: ProfileAnalytics;
}) {
  const maxDaily = Math.max(1, ...analytics.dailySeries.map((d) => d.count));
  const maxSubject = Math.max(1, ...analytics.bySubject.map((s) => s.count));
  const totalRatings =
    analytics.ratingBreakdown.again +
    analytics.ratingBreakdown.hard +
    analytics.ratingBreakdown.good +
    analytics.ratingBreakdown.easy;

  return (
    <div className="max-w-3xl mx-auto px-5 py-8 space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={displayName}
              className="w-14 h-14 rounded-full object-cover border border-line-strong shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-full border border-line-strong bg-surface-secondary flex items-center justify-center text-base font-semibold tracking-tight shrink-0">
              {getInitials(displayName)}
            </div>
          )}

          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight truncate">{displayName}</h1>
            <p className="text-sm text-ink-secondary">
              {semester ? `Semester ${semester}` : "Semester not set"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {role === "admin" && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong rounded-md hover:bg-surface-secondary"
            >
              <Shield className="w-4 h-4" />
              Admin
            </Link>
          )}
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong rounded-md hover:bg-surface-secondary"
          >
            <Settings className="w-4 h-4" />
            Settings
          </Link>
        </div>
      </div>

      {/* Preferred Subjects */}
      <section className="space-y-2 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Preferred subjects</h2>
        {preferredSubjects.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            None selected.{" "}
            <Link href="/settings" className="underline text-ink-primary">
              Select in settings
            </Link>
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {preferredSubjects.map((s) => (
              <span
                key={s.id}
                className="px-2.5 py-1 text-xs border border-line-strong bg-surface-secondary rounded"
              >
                {s.name}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Core Metrics */}
      <section className="grid grid-cols-3 gap-4 border-t border-line-subtle pt-6">
        <div>
          <div className="text-2xl font-semibold tabular-nums">{analytics.reviewedToday}</div>
          <div className="text-xs text-ink-secondary mt-0.5">Reviewed today</div>
        </div>
        <div>
          <div className="text-2xl font-semibold tabular-nums">{analytics.dueNow}</div>
          <div className="text-xs text-ink-secondary mt-0.5">Due for review</div>
        </div>
        <div>
          <div className="text-2xl font-semibold tabular-nums">{analytics.newEncountered}</div>
          <div className="text-xs text-ink-secondary mt-0.5">Concepts assessed</div>
        </div>
      </section>

      {/* Reviews Over Time (14 days, monochromatic chart) */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Reviews over last 14 days</h2>
        <div
          className="h-28 flex items-end gap-1.5 pt-4 border-b border-line-subtle pb-1"
          role="img"
          aria-label="Reviews completed over the last 14 days"
        >
          {analytics.dailySeries.map((day) => {
            const heightPct = day.count === 0 ? 4 : Math.max(10, Math.round((day.count / maxDaily) * 100));
            return (
              <div
                key={day.dateLabel}
                className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                title={`${day.dateLabel}: ${day.count}`}
              >
                <div
                  className={`w-full rounded-t-sm ${
                    day.count > 0 ? "bg-ink-primary" : "bg-surface-tertiary"
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="flex justify-between text-[11px] text-ink-muted">
          <span>{analytics.dailySeries[0]?.dateLabel}</span>
          <span>{analytics.dailySeries[analytics.dailySeries.length - 1]?.dateLabel}</span>
        </div>
      </section>

      {/* Recall Assessment Distribution (Actual counts) */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Recall assessment history</h2>
        {totalRatings === 0 ? (
          <p className="text-sm text-ink-secondary">No assessments recorded yet.</p>
        ) : (
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: "Again", value: analytics.ratingBreakdown.again },
              { label: "Hard", value: analytics.ratingBreakdown.hard },
              { label: "Good", value: analytics.ratingBreakdown.good },
              { label: "Easy", value: analytics.ratingBreakdown.easy },
            ].map((item) => (
              <div
                key={item.label}
                className="border border-line-subtle rounded-md p-3 bg-surface-secondary"
              >
                <div className="text-lg font-semibold tabular-nums">{item.value}</div>
                <div className="text-xs text-ink-secondary">{item.label}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Activity by Subject */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Activity by subject</h2>
        {analytics.bySubject.length === 0 ? (
          <p className="text-sm text-ink-secondary">No subject reviews yet.</p>
        ) : (
          <div className="space-y-2.5">
            {analytics.bySubject.map((item) => (
              <div key={item.subjectName} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="truncate pr-2">{item.subjectName}</span>
                  <span className="tabular-nums text-ink-secondary">{item.count}</span>
                </div>
                <div className="w-full h-1.5 bg-surface-tertiary rounded overflow-hidden">
                  <div
                    className="h-full bg-ink-primary"
                    style={{ width: `${Math.max(4, Math.round((item.count / maxSubject) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Personal Uploads */}
      <section className="space-y-3 border-t border-line-subtle pt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Personal uploads</h2>
          <Link href="/library" className="text-xs underline text-ink-secondary hover:text-ink-primary">
            Manage in Library
          </Link>
        </div>
        {analytics.recentUploads.length === 0 ? (
          <p className="text-sm text-ink-secondary">No videos uploaded yet.</p>
        ) : (
          <div className="divide-y divide-line-subtle border-y border-line-subtle">
            {analytics.recentUploads.map((u) => (
              <Link
                key={u.id}
                href={`/watch/${u.id}`}
                className="py-2.5 flex items-center justify-between gap-4 hover:underline"
              >
                <span className="text-sm truncate">{u.title}</span>
                <span className="text-xs text-ink-muted shrink-0">{u.subjectName}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
