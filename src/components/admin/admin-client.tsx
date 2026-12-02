"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import type { SubjectRow } from "@/types/domain";

export interface AdminReportItem {
  id: string;
  videoId: string;
  videoTitle: string;
  reporterName: string;
  reason: string;
  details: string | null;
  resolutionState: "open" | "dismissed" | "removed";
  createdAt: string;
}

export function AdminClient({
  initialSubjects,
  initialReports,
}: {
  initialSubjects: SubjectRow[];
  initialReports: AdminReportItem[];
}) {
  const [subjects, setSubjects] = useState<SubjectRow[]>(initialSubjects);
  const [reports, setReports] = useState<AdminReportItem[]>(initialReports);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newSem, setNewSem] = useState("");
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);

  const handleCreateSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubjectBusy(true);
    setSubjectError(null);
    try {
      const res = await fetch("/api/admin/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || null,
          semester: newSem ? Number(newSem) : null,
        }),
      });
      const data = (await res.json()) as { subject?: SubjectRow; error?: string };
      if (!res.ok || !data.subject) {
        throw new Error(data.error || "Unable to create subject.");
      }
      setSubjects((prev) =>
        [...prev, data.subject!].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewName("");
      setNewDesc("");
      setNewSem("");
    } catch (err) {
      setSubjectError(err instanceof Error ? err.message : "Unable to create subject.");
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleDeleteSubject = async (id: string) => {
    setSubjectError(null);
    const res = await fetch(`/api/admin/subjects/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setSubjectError(data.error || "Unable to delete subject.");
      return;
    }
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  };

  const handleReportAction = async (
    reportId: string,
    action: "dismiss" | "remove" | "delete_permanently"
  ) => {
    setReportBusyId(reportId);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        if (action === "delete_permanently") {
          const target = reports.find((r) => r.id === reportId);
          setReports((prev) => prev.filter((r) => r.videoId !== target?.videoId));
        } else {
          setReports((prev) =>
            prev.map((r) =>
              r.id === reportId
                ? { ...r, resolutionState: action === "dismiss" ? "dismissed" : "removed" }
                : r
            )
          );
        }
      }
    } finally {
      setReportBusyId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-5 py-8 space-y-10">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>

      {/* Subject Management */}
      <section className="space-y-4 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Subjects</h2>

        <form onSubmit={handleCreateSubject} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Subject name *"
            className="sm:col-span-2 h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
          />
          <select
            value={newSem}
            onChange={(e) => setNewSem(e.target.value)}
            className="h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
          >
            <option value="">All semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                Semester {n}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={subjectBusy}
            className="btn-primary h-10 px-4 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
          >
            {subjectBusy ? "Adding..." : "Add subject"}
          </button>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (optional)"
            className="sm:col-span-4 h-10 px-3 text-sm bg-surface-primary border border-line-subtle rounded-md"
          />
        </form>

        {subjectError && (
          <p className="text-xs border-l-2 border-line-strong pl-2.5">{subjectError}</p>
        )}

        {subjects.length === 0 ? (
          <p className="text-sm text-ink-secondary">No subjects created yet.</p>
        ) : (
          <div className="divide-y divide-line-subtle border-y border-line-subtle">
            {subjects.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="text-sm font-medium">{s.name}</span>
                  {s.semester && (
                    <span className="ml-2 text-xs text-ink-muted">Semester {s.semester}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSubject(s.id)}
                  aria-label={`Delete ${s.name}`}
                  className="p-1.5 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Moderation Queue */}
      <section className="space-y-4 border-t border-line-subtle pt-6">
        <h2 className="text-sm font-medium">Reported content</h2>

        {reports.length === 0 ? (
          <p className="text-sm text-ink-secondary">No reports.</p>
        ) : (
          <div className="divide-y divide-line-subtle border-y border-line-subtle">
            {reports.map((r) => (
              <div key={r.id} className="py-4 space-y-2.5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Link
                      href={`/watch/${r.videoId}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {r.videoTitle}
                    </Link>
                    <p className="text-xs text-ink-secondary">
                      {r.reason} · Reported by {r.reporterName}
                    </p>
                    {r.details && <p className="text-xs text-ink-muted mt-1">{r.details}</p>}
                  </div>
                  <span className="text-xs capitalize px-2 py-0.5 border border-line-strong rounded shrink-0">
                    {r.resolutionState}
                  </span>
                </div>

                {r.resolutionState === "open" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={reportBusyId === r.id}
                      onClick={() => void handleReportAction(r.id, "dismiss")}
                      className="px-3 py-1.5 text-xs border border-line-strong rounded hover:bg-surface-secondary cursor-pointer"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={reportBusyId === r.id}
                      onClick={() => void handleReportAction(r.id, "remove")}
                      className="px-3 py-1.5 text-xs border border-line-strong rounded hover:bg-surface-secondary cursor-pointer"
                    >
                      Unpublish video
                    </button>
                    <button
                      type="button"
                      disabled={reportBusyId === r.id}
                      onClick={() => void handleReportAction(r.id, "delete_permanently")}
                      className="btn-primary px-3 py-1.5 text-xs rounded cursor-pointer"
                    >
                      Delete permanently
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
