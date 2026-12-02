-- 0003_allow_user_subject_creation.sql
-- Allow any authenticated user to create a subject category during video upload.

drop policy if exists "subjects_insert_admin" on public.subjects;

create policy "subjects_insert_authenticated"
  on public.subjects for insert
  to authenticated
  with check (auth.uid() = created_by);
