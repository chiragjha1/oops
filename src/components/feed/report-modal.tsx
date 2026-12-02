"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";

const REPORT_REASONS = [
  "Inaccurate or misleading content",
  "Unauthorized or copyrighted material",
  "Off-topic or spam",
  "Inappropriate content",
] as const;

export function ReportModal({
  videoId,
  videoTitle,
  onClose,
}: {
  videoId: string;
  videoTitle: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId, reason, details }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to submit report.");
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Report video"
    >
      <div className="w-full md:max-w-md bg-surface-primary text-ink-primary border-t md:border border-line-strong md:rounded-md p-5 safe-pb">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">Report</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1.5 text-ink-secondary hover:text-ink-primary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-secondary">
              Report submitted for &ldquo;{videoTitle}&rdquo;.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-primary w-full h-11 text-sm font-medium rounded-md cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className="flex items-center gap-2.5 text-sm py-1 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="report-reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-current"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>

            <div>
              <label htmlFor="report-details" className="block text-xs text-ink-secondary mb-1">
                Additional details (optional)
              </label>
              <textarea
                id="report-details"
                rows={2}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full p-2.5 text-sm bg-surface-primary border border-line-strong rounded-md"
              />
            </div>

            {error && <p className="text-xs border-l-2 border-line-strong pl-2">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full h-11 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Submitting..." : "Submit report"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
