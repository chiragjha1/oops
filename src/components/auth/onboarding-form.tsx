"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { SubjectRow } from "@/types/domain";

export function OnboardingForm({
  userId,
  initialSemester,
  initialSubjectIds,
  subjects,
}: {
  userId: string;
  initialSemester: number | null;
  initialSubjectIds: string[];
  subjects: SubjectRow[];
}) {
  const router = useRouter();
  const [semester, setSemester] = useState<string>(initialSemester ? String(initialSemester) : "");
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSubjectIds);
  const [saving, setSaving] = useState(false);

  const toggleSubject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const supabase = createClient();
      const semNum = semester ? Number(semester) : null;
      await Promise.all([
        supabase.from("profiles").update({ semester: semNum }).eq("id", userId),
        supabase
          .from("user_preferences")
          .upsert({ user_id: userId, preferred_subject_ids: selectedIds }),
      ]);
      router.replace("/feed");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <label htmlFor="onboard-semester" className="block text-sm font-medium mb-2">
          Semester (optional)
        </label>
        <select
          id="onboard-semester"
          value={semester}
          onChange={(e) => setSemester(e.target.value)}
          className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md text-ink-primary"
        >
          <option value="">Skip</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
            <option key={num} value={num}>
              Semester {num}
            </option>
          ))}
        </select>
      </div>

      {subjects.length > 0 && (
        <div>
          <span className="block text-sm font-medium mb-2">Subjects (optional)</span>
          <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto">
            {subjects.map((subj) => {
              const active = selectedIds.includes(subj.id);
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => toggleSubject(subj.id)}
                  className={`flex items-center justify-between px-3 py-2.5 text-left text-sm border rounded-md cursor-pointer ${
                    active
                      ? "border-ink-primary bg-surface-secondary font-medium"
                      : "border-line-subtle bg-surface-primary text-ink-secondary"
                  }`}
                >
                  <span>{subj.name}</span>
                  <span className="text-xs">{active ? "Selected" : "Select"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="btn-primary flex-1 h-11 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : "Continue"}
        </button>
        <button
          type="button"
          onClick={() => router.replace("/feed")}
          className="h-11 px-5 text-sm font-medium border border-line-strong rounded-md text-ink-primary hover:bg-surface-secondary cursor-pointer"
        >
          Skip
        </button>
      </div>
    </form>
  );
}
