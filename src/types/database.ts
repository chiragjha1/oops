export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "student" | "admin";
export type ProcessingState = "uploading" | "ready" | "failed";
export type PublicationState = "draft" | "published" | "removed";
export type ReportResolutionState = "open" | "dismissed" | "removed";
export type ThemePreference = "light" | "dark" | "system";
export type FsrsScheduleStatus = "new" | "learning" | "review";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          avatar_url: string | null;
          semester: number | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          avatar_url?: string | null;
          semester?: number | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          avatar_url?: string | null;
          semester?: number | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      subjects: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          semester: number | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          semester?: number | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          semester?: number | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subjects_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      topics: {
        Row: {
          id: string;
          subject_id: string;
          name: string;
          slug: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          subject_id: string;
          name: string;
          slug: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          subject_id?: string;
          name?: string;
          slug?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "topics_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      videos: {
        Row: {
          id: string;
          uploader_id: string;
          title: string;
          description: string | null;
          subject_id: string;
          topic_id: string | null;
          semester: number | null;
          tags: string[];
          storage_path: string;
          thumbnail_path: string | null;
          caption_path: string | null;
          mime_type: string;
          file_size_bytes: number;
          duration_seconds: number | null;
          width: number | null;
          height: number | null;
          processing_state: ProcessingState;
          publication_state: PublicationState;
          content_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          uploader_id: string;
          title: string;
          description?: string | null;
          subject_id: string;
          topic_id?: string | null;
          semester?: number | null;
          tags?: string[];
          storage_path: string;
          thumbnail_path?: string | null;
          caption_path?: string | null;
          mime_type: string;
          file_size_bytes: number;
          duration_seconds?: number | null;
          width?: number | null;
          height?: number | null;
          processing_state?: ProcessingState;
          publication_state?: PublicationState;
          content_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          uploader_id?: string;
          title?: string;
          description?: string | null;
          subject_id?: string;
          topic_id?: string | null;
          semester?: number | null;
          tags?: string[];
          storage_path?: string;
          thumbnail_path?: string | null;
          caption_path?: string | null;
          mime_type?: string;
          file_size_bytes?: number;
          duration_seconds?: number | null;
          width?: number | null;
          height?: number | null;
          processing_state?: ProcessingState;
          publication_state?: PublicationState;
          content_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "videos_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "videos_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "videos_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      recall_questions: {
        Row: {
          id: string;
          video_id: string;
          question: string;
          answer: string;
          timestamp_seconds: number | null;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          video_id: string;
          question: string;
          answer: string;
          timestamp_seconds?: number | null;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          video_id?: string;
          question?: string;
          answer?: string;
          timestamp_seconds?: number | null;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recall_questions_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      user_learning_state: {
        Row: {
          id: string;
          user_id: string;
          video_id: string;
          recall_question_id: string | null;
          state: number;
          schedule_status: FsrsScheduleStatus;
          due: string;
          stability: number;
          difficulty: number;
          elapsed_days: number;
          scheduled_days: number;
          learning_steps: number;
          reps: number;
          lapses: number;
          last_review: string | null;
          content_version_seen: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          video_id: string;
          recall_question_id?: string | null;
          state?: number;
          schedule_status?: FsrsScheduleStatus;
          due?: string;
          stability?: number;
          difficulty?: number;
          elapsed_days?: number;
          scheduled_days?: number;
          learning_steps?: number;
          reps?: number;
          lapses?: number;
          last_review?: string | null;
          content_version_seen?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          video_id?: string;
          recall_question_id?: string | null;
          state?: number;
          schedule_status?: FsrsScheduleStatus;
          due?: string;
          stability?: number;
          difficulty?: number;
          elapsed_days?: number;
          scheduled_days?: number;
          learning_steps?: number;
          reps?: number;
          lapses?: number;
          last_review?: string | null;
          content_version_seen?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_learning_state_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      review_events: {
        Row: {
          id: string;
          idempotency_key: string;
          user_id: string;
          video_id: string;
          recall_question_id: string | null;
          rating: number;
          previous_state: Json;
          updated_state: Json;
          reviewed_at: string;
        };
        Insert: {
          id?: string;
          idempotency_key: string;
          user_id: string;
          video_id: string;
          recall_question_id?: string | null;
          rating: number;
          previous_state: Json;
          updated_state: Json;
          reviewed_at?: string;
        };
        Update: {
          id?: string;
          idempotency_key?: string;
          user_id?: string;
          video_id?: string;
          recall_question_id?: string | null;
          rating?: number;
          previous_state?: Json;
          updated_state?: Json;
          reviewed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "review_events_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      watch_progress: {
        Row: {
          id: string;
          user_id: string;
          video_id: string;
          position_seconds: number;
          watched_seconds: number;
          completed: boolean;
          last_watched_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          video_id: string;
          position_seconds?: number;
          watched_seconds?: number;
          completed?: boolean;
          last_watched_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          video_id?: string;
          position_seconds?: number;
          watched_seconds?: number;
          completed?: boolean;
          last_watched_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "watch_progress_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      bookmarks: {
        Row: {
          id: string;
          user_id: string;
          video_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          video_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          video_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          id: string;
          reporter_id: string;
          video_id: string;
          reason: string;
          details: string | null;
          resolution_state: ReportResolutionState;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          video_id: string;
          reason: string;
          details?: string | null;
          resolution_state?: ReportResolutionState;
          resolved_by?: string | null;
          resolved_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          reporter_id?: string;
          video_id?: string;
          reason?: string;
          details?: string | null;
          resolution_state?: ReportResolutionState;
          resolved_by?: string | null;
          resolved_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_preferences: {
        Row: {
          user_id: string;
          theme: ThemePreference;
          default_playback_speed: number;
          autoplay: boolean;
          daily_new_limit: number;
          reminders_enabled: boolean;
          reminder_hour: number;
          preferred_subject_ids: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          theme?: ThemePreference;
          default_playback_speed?: number;
          autoplay?: boolean;
          daily_new_limit?: number;
          reminders_enabled?: boolean;
          reminder_hour?: number;
          preferred_subject_ids?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          theme?: ThemePreference;
          default_playback_speed?: number;
          autoplay?: boolean;
          daily_new_limit?: number;
          reminders_enabled?: boolean;
          reminder_hour?: number;
          preferred_subject_ids?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      video_comments: {
        Row: {
          id: string;
          video_id: string;
          user_id: string;
          parent_id: string | null;
          body: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          video_id: string;
          user_id: string;
          parent_id?: string | null;
          body: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          video_id?: string;
          user_id?: string;
          parent_id?: string | null;
          body?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "video_comments_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "video_comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      commit_review_event: {
        Args: {
          p_idempotency_key: string;
          p_video_id: string;
          p_recall_question_id: string | null;
          p_rating: number;
          p_previous_state: Json;
          p_updated_state: Json;
          p_state: number;
          p_schedule_status: string;
          p_due: string;
          p_stability: number;
          p_difficulty: number;
          p_elapsed_days: number;
          p_scheduled_days: number;
          p_learning_steps: number;
          p_reps: number;
          p_lapses: number;
          p_last_review: string;
          p_content_version_seen: number;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
