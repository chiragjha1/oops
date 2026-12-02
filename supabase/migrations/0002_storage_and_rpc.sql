-- 0002_storage_and_rpc.sql
-- Private storage buckets, storage policies, and atomic idempotent review commit RPC.

-- ============================================================================
-- Private Storage Buckets
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'videos',
    'videos',
    false,
    524288000, -- 500 MB per object (override in Supabase Dashboard to match plan)
    array['video/mp4', 'video/webm', 'video/quicktime']
  ),
  (
    'thumbnails',
    'thumbnails',
    false,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'captions',
    'captions',
    false,
    2097152, -- 2 MB
    array['text/vtt', 'text/plain', 'application/x-subrip']
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================================
-- Storage RLS Policies
-- Path format: {user_id}/{video_id}/{filename}
-- ============================================================================
create policy "storage_videos_select_authorized"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'captions')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
      or exists (
        select 1 from public.videos v
        where (v.storage_path = name or v.thumbnail_path = name or v.caption_path = name)
          and v.publication_state = 'published'
          and v.processing_state = 'ready'
      )
    )
  );

create policy "storage_videos_insert_owner"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('videos', 'thumbnails', 'captions')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_videos_update_owner"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'captions')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('videos', 'thumbnails', 'captions')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_videos_delete_owner_or_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'captions')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- Atomic & Idempotent Review Commit RPC
-- ============================================================================
create or replace function public.commit_review_event(
  p_idempotency_key text,
  p_video_id uuid,
  p_recall_question_id uuid,
  p_rating smallint,
  p_previous_state jsonb,
  p_updated_state jsonb,
  p_state smallint,
  p_schedule_status text,
  p_due timestamptz,
  p_stability double precision,
  p_difficulty double precision,
  p_elapsed_days double precision,
  p_scheduled_days double precision,
  p_learning_steps integer,
  p_reps integer,
  p_lapses integer,
  p_last_review timestamptz,
  p_content_version_seen integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_event public.review_events%rowtype;
  v_learning_state public.user_learning_state%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_rating not in (1, 2, 3, 4) then
    raise exception 'Invalid rating value';
  end if;

  -- Check idempotency first
  select * into v_existing_event
  from public.review_events
  where user_id = v_user_id
    and idempotency_key = p_idempotency_key;

  if found then
    if p_recall_question_id is null then
      select * into v_learning_state
      from public.user_learning_state
      where user_id = v_user_id
        and video_id = p_video_id
        and recall_question_id is null;
    else
      select * into v_learning_state
      from public.user_learning_state
      where user_id = v_user_id
        and recall_question_id = p_recall_question_id;
    end if;

    return jsonb_build_object(
      'idempotent_replay', true,
      'event_id', v_existing_event.id,
      'learning_state', to_jsonb(v_learning_state)
    );
  end if;

  -- Ensure video is accessible and published (or owned)
  if not exists (
    select 1 from public.videos v
    where v.id = p_video_id
      and (
        (v.publication_state = 'published' and v.processing_state = 'ready')
        or v.uploader_id = v_user_id
      )
  ) then
    raise exception 'Video not found or inaccessible';
  end if;

  -- Upsert learning state
  if p_recall_question_id is null then
    insert into public.user_learning_state (
      user_id, video_id, recall_question_id, state, schedule_status, due, stability, difficulty,
      elapsed_days, scheduled_days, learning_steps, reps, lapses, last_review, content_version_seen
    )
    values (
      v_user_id, p_video_id, null, p_state, p_schedule_status, p_due, p_stability, p_difficulty,
      p_elapsed_days, p_scheduled_days, p_learning_steps, p_reps, p_lapses, p_last_review, p_content_version_seen
    )
    on conflict (user_id, video_id) where recall_question_id is null
    do update set
      state = excluded.state,
      schedule_status = excluded.schedule_status,
      due = excluded.due,
      stability = excluded.stability,
      difficulty = excluded.difficulty,
      elapsed_days = excluded.elapsed_days,
      scheduled_days = excluded.scheduled_days,
      learning_steps = excluded.learning_steps,
      reps = excluded.reps,
      lapses = excluded.lapses,
      last_review = excluded.last_review,
      content_version_seen = excluded.content_version_seen
    returning * into v_learning_state;
  else
    insert into public.user_learning_state (
      user_id, video_id, recall_question_id, state, schedule_status, due, stability, difficulty,
      elapsed_days, scheduled_days, learning_steps, reps, lapses, last_review, content_version_seen
    )
    values (
      v_user_id, p_video_id, p_recall_question_id, p_state, p_schedule_status, p_due, p_stability, p_difficulty,
      p_elapsed_days, p_scheduled_days, p_learning_steps, p_reps, p_lapses, p_last_review, p_content_version_seen
    )
    on conflict (user_id, recall_question_id) where recall_question_id is not null
    do update set
      state = excluded.state,
      schedule_status = excluded.schedule_status,
      due = excluded.due,
      stability = excluded.stability,
      difficulty = excluded.difficulty,
      elapsed_days = excluded.elapsed_days,
      scheduled_days = excluded.scheduled_days,
      learning_steps = excluded.learning_steps,
      reps = excluded.reps,
      lapses = excluded.lapses,
      last_review = excluded.last_review,
      content_version_seen = excluded.content_version_seen
    returning * into v_learning_state;
  end if;

  -- Insert immutable review log
  insert into public.review_events (
    idempotency_key, user_id, video_id, recall_question_id, rating, previous_state, updated_state, reviewed_at
  )
  values (
    p_idempotency_key, v_user_id, p_video_id, p_recall_question_id, p_rating, p_previous_state, p_updated_state, coalesce(p_last_review, timezone('utc', now()))
  )
  returning * into v_existing_event;

  return jsonb_build_object(
    'idempotent_replay', false,
    'event_id', v_existing_event.id,
    'learning_state', to_jsonb(v_learning_state)
  );
end;
$$;
