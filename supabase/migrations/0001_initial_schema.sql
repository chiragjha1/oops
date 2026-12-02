-- 0001_initial_schema.sql
-- Core schema, indexes, triggers, and Row Level Security for oops.

create extension if not exists pgcrypto;

-- ============================================================================
-- Profiles
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0),
  avatar_url text,
  semester smallint check (semester is null or (semester >= 1 and semester <= 12)),
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- Subjects & Topics
-- ============================================================================
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) > 0),
  slug text not null unique check (char_length(trim(slug)) > 0),
  description text,
  semester smallint check (semester is null or (semester >= 1 and semester <= 12)),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  slug text not null check (char_length(trim(slug)) > 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (subject_id, slug)
);

-- ============================================================================
-- Videos
-- ============================================================================
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  topic_id uuid references public.topics(id) on delete set null,
  semester smallint check (semester is null or (semester >= 1 and semester <= 12)),
  tags text[] not null default '{}',
  storage_path text not null,
  thumbnail_path text,
  caption_path text,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  duration_seconds double precision check (duration_seconds is null or duration_seconds > 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  processing_state text not null default 'uploading' check (processing_state in ('uploading', 'ready', 'failed')),
  publication_state text not null default 'draft' check (publication_state in ('draft', 'published', 'removed')),
  content_version integer not null default 1 check (content_version >= 1),
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- Recall Questions
-- ============================================================================
create table if not exists public.recall_questions (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  question text not null check (char_length(trim(question)) > 0),
  answer text not null check (char_length(trim(answer)) > 0),
  timestamp_seconds double precision check (timestamp_seconds is null or timestamp_seconds >= 0),
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- User Learning State (FSRS)
-- ============================================================================
create table if not exists public.user_learning_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  recall_question_id uuid references public.recall_questions(id) on delete cascade,
  state smallint not null default 0 check (state in (0, 1, 2, 3)),
  schedule_status text not null default 'new' check (schedule_status in ('new', 'learning', 'review')),
  due timestamptz not null default timezone('utc', now()),
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  elapsed_days double precision not null default 0,
  scheduled_days double precision not null default 0,
  learning_steps integer not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  last_review timestamptz,
  content_version_seen integer not null default 1,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists uq_learning_state_video
  on public.user_learning_state (user_id, video_id)
  where recall_question_id is null;

create unique index if not exists uq_learning_state_question
  on public.user_learning_state (user_id, recall_question_id)
  where recall_question_id is not null;

-- ============================================================================
-- Immutable Review Events
-- ============================================================================
create table if not exists public.review_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  recall_question_id uuid references public.recall_questions(id) on delete set null,
  rating smallint not null check (rating in (1, 2, 3, 4)),
  previous_state jsonb not null,
  updated_state jsonb not null,
  reviewed_at timestamptz not null default timezone('utc', now()),
  unique (user_id, idempotency_key)
);

-- ============================================================================
-- Watch Progress & Bookmarks
-- ============================================================================
create table if not exists public.watch_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  position_seconds double precision not null default 0 check (position_seconds >= 0),
  watched_seconds double precision not null default 0 check (watched_seconds >= 0),
  completed boolean not null default false,
  last_watched_at timestamptz not null default timezone('utc', now()),
  unique (user_id, video_id)
);

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, video_id)
);

-- ============================================================================
-- Content Moderation Reports
-- ============================================================================
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) > 0),
  details text,
  resolution_state text not null default 'open' check (resolution_state in ('open', 'dismissed', 'removed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- User Preferences & Push Subscriptions
-- ============================================================================
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  default_playback_speed numeric(3,2) not null default 1.00 check (default_playback_speed in (0.75, 1.00, 1.25, 1.50, 2.00)),
  autoplay boolean not null default true,
  daily_new_limit integer not null default 10 check (daily_new_limit >= 1 and daily_new_limit <= 100),
  reminders_enabled boolean not null default false,
  reminder_hour smallint not null default 19 check (reminder_hour >= 0 and reminder_hour <= 23),
  preferred_subject_ids uuid[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, endpoint)
);

-- ============================================================================
-- Indexes
-- ============================================================================
create index if not exists idx_topics_subject on public.topics (subject_id, name);

create index if not exists idx_videos_published_feed
  on public.videos (publication_state, processing_state, created_at desc);
create index if not exists idx_videos_subject_topic
  on public.videos (subject_id, topic_id, created_at desc)
  where publication_state = 'published' and processing_state = 'ready';
create index if not exists idx_videos_uploader
  on public.videos (uploader_id, created_at desc);
create index if not exists idx_videos_semester
  on public.videos (semester, created_at desc)
  where publication_state = 'published' and processing_state = 'ready';
create index if not exists idx_videos_tags
  on public.videos using gin (tags);
create index if not exists idx_videos_search
  on public.videos using gin (search_vector);

create index if not exists idx_recall_questions_video
  on public.recall_questions (video_id, display_order asc);

create index if not exists idx_learning_state_due
  on public.user_learning_state (user_id, due asc)
  where recall_question_id is null;
create index if not exists idx_learning_state_video
  on public.user_learning_state (user_id, video_id);

create index if not exists idx_review_events_user_date
  on public.review_events (user_id, reviewed_at desc);
create index if not exists idx_review_events_video
  on public.review_events (user_id, video_id, reviewed_at desc);

create index if not exists idx_watch_progress_user_recent
  on public.watch_progress (user_id, last_watched_at desc);

create index if not exists idx_bookmarks_user_recent
  on public.bookmarks (user_id, created_at desc);

create index if not exists idx_reports_status
  on public.reports (resolution_state, created_at desc);

-- ============================================================================
-- Triggers & Helper Functions
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_videos_updated_at on public.videos;
create trigger trg_videos_updated_at
  before update on public.videos
  for each row execute function public.set_updated_at();

drop trigger if exists trg_recall_questions_updated_at on public.recall_questions;
create trigger trg_recall_questions_updated_at
  before update on public.recall_questions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_learning_state_updated_at on public.user_learning_state;
create trigger trg_learning_state_updated_at
  before update on public.user_learning_state
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_preferences_updated_at on public.user_preferences;
create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if current_user not in ('postgres', 'supabase_admin', 'service_role') and not public.is_admin() then
      raise exception 'Insufficient privileges to modify role';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'student'), '@', 1)
  );

  insert into public.profiles (id, display_name, avatar_url, role)
  values (
    new.id,
    v_display_name,
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    'student'
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- Row Level Security
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.videos enable row level security;
alter table public.recall_questions enable row level security;
alter table public.user_learning_state enable row level security;
alter table public.review_events enable row level security;
alter table public.watch_progress enable row level security;
alter table public.bookmarks enable row level security;
alter table public.reports enable row level security;
alter table public.user_preferences enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profiles
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role = 'student');

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Subjects
create policy "subjects_select_authenticated"
  on public.subjects for select
  to authenticated
  using (true);

create policy "subjects_insert_admin"
  on public.subjects for insert
  to authenticated
  with check (public.is_admin());

create policy "subjects_update_admin"
  on public.subjects for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "subjects_delete_admin"
  on public.subjects for delete
  to authenticated
  using (public.is_admin());

-- Topics
create policy "topics_select_authenticated"
  on public.topics for select
  to authenticated
  using (true);

create policy "topics_insert_authenticated"
  on public.topics for insert
  to authenticated
  with check (auth.uid() = created_by);

create policy "topics_update_admin"
  on public.topics for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "topics_delete_admin"
  on public.topics for delete
  to authenticated
  using (public.is_admin());

-- Videos
create policy "videos_select_authenticated"
  on public.videos for select
  to authenticated
  using (
    (publication_state = 'published' and processing_state = 'ready')
    or auth.uid() = uploader_id
    or public.is_admin()
  );

create policy "videos_insert_owner"
  on public.videos for insert
  to authenticated
  with check (
    auth.uid() = uploader_id
    and publication_state in ('draft', 'published')
  );

create policy "videos_update_owner_or_admin"
  on public.videos for update
  to authenticated
  using (auth.uid() = uploader_id or public.is_admin())
  with check (
    public.is_admin()
    or (auth.uid() = uploader_id and publication_state in ('draft', 'published'))
  );

create policy "videos_delete_owner_or_admin"
  on public.videos for delete
  to authenticated
  using (auth.uid() = uploader_id or public.is_admin());

-- Recall Questions
create policy "recall_questions_select_readable_video"
  on public.recall_questions for select
  to authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and (
          (v.publication_state = 'published' and v.processing_state = 'ready')
          or v.uploader_id = auth.uid()
          or public.is_admin()
        )
    )
  );

create policy "recall_questions_insert_owner"
  on public.recall_questions for insert
  to authenticated
  with check (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and (v.uploader_id = auth.uid() or public.is_admin())
    )
  );

create policy "recall_questions_update_owner"
  on public.recall_questions for update
  to authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and (v.uploader_id = auth.uid() or public.is_admin())
    )
  )
  with check (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and (v.uploader_id = auth.uid() or public.is_admin())
    )
  );

create policy "recall_questions_delete_owner"
  on public.recall_questions for delete
  to authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and (v.uploader_id = auth.uid() or public.is_admin())
    )
  );

-- User Learning State (private; read-only for owner, mutated via commit_review_event RPC)
create policy "learning_state_select_own"
  on public.user_learning_state for select
  to authenticated
  using (auth.uid() = user_id);

-- Review Events (private; immutable; read-only for owner)
create policy "review_events_select_own"
  on public.review_events for select
  to authenticated
  using (auth.uid() = user_id);

-- Watch Progress (private)
create policy "watch_progress_select_own"
  on public.watch_progress for select
  to authenticated
  using (auth.uid() = user_id);

create policy "watch_progress_insert_own"
  on public.watch_progress for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "watch_progress_update_own"
  on public.watch_progress for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "watch_progress_delete_own"
  on public.watch_progress for delete
  to authenticated
  using (auth.uid() = user_id);

-- Bookmarks (private)
create policy "bookmarks_select_own"
  on public.bookmarks for select
  to authenticated
  using (auth.uid() = user_id);

create policy "bookmarks_insert_own"
  on public.bookmarks for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "bookmarks_delete_own"
  on public.bookmarks for delete
  to authenticated
  using (auth.uid() = user_id);

-- Reports
create policy "reports_select_own_or_admin"
  on public.reports for select
  to authenticated
  using (auth.uid() = reporter_id or public.is_admin());

create policy "reports_insert_authenticated"
  on public.reports for insert
  to authenticated
  with check (auth.uid() = reporter_id and resolution_state = 'open');

create policy "reports_update_admin"
  on public.reports for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "reports_delete_admin"
  on public.reports for delete
  to authenticated
  using (public.is_admin());

-- User Preferences
create policy "user_preferences_select_own"
  on public.user_preferences for select
  to authenticated
  using (auth.uid() = user_id);

create policy "user_preferences_insert_own"
  on public.user_preferences for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "user_preferences_update_own"
  on public.user_preferences for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Push Subscriptions
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

create policy "push_subscriptions_insert_own"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);
