-- The day of the exam a study set is for. Noodle uses it to plan review sessions and, if the student wants, to
-- put them in their calendar. It is the student's own note about their own set, so the existing study_sets
-- policies (owner only) already cover it.
alter table public.study_sets add column if not exists exam_date date;
