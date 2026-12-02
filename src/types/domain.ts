import type { Database, ThemePreference, UserRole } from "./database";

export type { ThemePreference, UserRole };

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type SubjectRow = Database["public"]["Tables"]["subjects"]["Row"];
export type TopicRow = Database["public"]["Tables"]["topics"]["Row"];
export type VideoRow = Database["public"]["Tables"]["videos"]["Row"];
export type RecallQuestionRow = Database["public"]["Tables"]["recall_questions"]["Row"];
export type LearningStateRow = Database["public"]["Tables"]["user_learning_state"]["Row"];
export type ReviewEventRow = Database["public"]["Tables"]["review_events"]["Row"];
export type WatchProgressRow = Database["public"]["Tables"]["watch_progress"]["Row"];
export type BookmarkRow = Database["public"]["Tables"]["bookmarks"]["Row"];
export type ReportRow = Database["public"]["Tables"]["reports"]["Row"];
export type UserPreferencesRow = Database["public"]["Tables"]["user_preferences"]["Row"];

export type FeedMode = "for-you" | "review" | "new";
export type RecallGrade = 1 | 2 | 3 | 4; // 1: Again, 2: Hard, 3: Good, 4: Easy

export interface RecallQuestionItem {
  id: string;
  videoId: string;
  question: string;
  answer: string;
  timestampSeconds: number | null;
  displayOrder: number;
}

export interface FeedVideoItem {
  id: string;
  title: string;
  description: string | null;
  subjectId: string;
  subjectName: string;
  topicId: string | null;
  topicName: string | null;
  semester: number | null;
  tags: string[];
  uploaderId: string;
  uploaderName: string;
  storagePath: string;
  thumbnailPath: string | null;
  captionPath: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  captionUrl: string | null;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  contentVersion: number;
  createdAt: string;
  bookmarked: boolean;
  recallQuestions: RecallQuestionItem[];
  watchProgress: {
    positionSeconds: number;
    watchedSeconds: number;
    completed: boolean;
    lastWatchedAt: string;
  } | null;
  learningState: {
    state: number;
    scheduleStatus: "new" | "learning" | "review";
    due: string;
    reps: number;
    lapses: number;
    lastReview: string | null;
  } | null;
  isDueReview: boolean;
}

export interface UserContextSummary {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  semester: number | null;
  role: UserRole;
  preferences: {
    theme: ThemePreference;
    defaultPlaybackSpeed: number;
    autoplay: boolean;
    dailyNewLimit: number;
    remindersEnabled: boolean;
    reminderHour: number;
    preferredSubjectIds: string[];
  };
}
