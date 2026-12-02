-- 0004_video_comments.sql
-- Comments and replies on educational videos.

create table if not exists public.video_comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.video_comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_video_comments_video_created
  on public.video_comments (video_id, created_at asc);

create index if not exists idx_video_comments_parent
  on public.video_comments (parent_id, created_at asc)
  where parent_id is not null;

drop trigger if exists trg_video_comments_updated_at on public.video_comments;
create trigger trg_video_comments_updated_at
  before update on public.video_comments
  for each row execute function public.set_updated_at();

alter table public.video_comments enable row level security;

create or replace function public.comment_belongs_to_video(
  p_comment_id uuid,
  p_video_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.video_comments
    where id = p_comment_id
      and video_id = p_video_id
  );
$$;

drop policy if exists "video_comments_select_readable_video" on public.video_comments;
create policy "video_comments_select_readable_video"
  on public.video_comments for select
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

drop policy if exists "video_comments_insert_authenticated" on public.video_comments;
create policy "video_comments_insert_authenticated"
  on public.video_comments for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.videos v
      where v.id = video_id
        and (
          (v.publication_state = 'published' and v.processing_state = 'ready')
          or v.uploader_id = auth.uid()
        )
    )
    and (
      parent_id is null
      or public.comment_belongs_to_video(parent_id, video_id)
    )
  );

drop policy if exists "video_comments_update_own" on public.video_comments;
create policy "video_comments_update_own"
  on public.video_comments for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "video_comments_delete_own_or_admin" on public.video_comments;
create policy "video_comments_delete_own_or_admin"
  on public.video_comments for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());
