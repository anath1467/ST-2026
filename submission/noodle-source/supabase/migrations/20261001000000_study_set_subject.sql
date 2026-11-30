-- A subject (course or field) on each study set. Only sets with the same subject can be fused.
-- Existing rows keep a null subject. The column is covered by the existing "Own study sets" policy.

alter table public.study_sets
  add column if not exists subject text check (subject is null or char_length(subject) <= 60);
