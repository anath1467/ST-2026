-- Peer review in Lecture Rooms. A member asks an open-ended question, classmates post answers, and other
-- classmates upvote an answer (the existing room_note_votes) or comment on it (peer_review, below).
--
-- Questions and answers are room_notes with a kind, so they get realtime, votes, row security and deletes for
-- free. Plain notes keep kind 'note', which is what every existing row becomes.

alter table public.room_notes
  add column if not exists kind text not null default 'note' check (kind in ('note', 'question', 'answer')),
  add column if not exists parent_id uuid references public.room_notes on delete cascade;

-- An answer belongs to a question. Nothing else has a parent.
alter table public.room_notes drop constraint if exists room_notes_parent_matches_kind;
alter table public.room_notes
  add constraint room_notes_parent_matches_kind check ((kind = 'answer') = (parent_id is not null));

-- One answer each, so a question is not buried under one person's replies.
create unique index if not exists room_notes_one_answer_idx on public.room_notes (parent_id, author_id) where kind = 'answer';
create index if not exists room_notes_parent_idx on public.room_notes (parent_id) where parent_id is not null;

-- Questions and answers are plain classmate posts: never Noodly's, and an answer must answer a question in the same room.
drop policy if exists "Members add notes" on public.room_notes;
create policy "Members add notes" on public.room_notes
  for insert to authenticated with check (
    author_id = auth.uid()
    and public.is_room_member(room_id)
    and (not ai or public.is_room_owner(room_id))
    and (
      kind = 'note'
      or (
        kind = 'question'
        and not ai
        and (select count(*) from public.room_notes x where x.room_id = room_notes.room_id and x.kind = 'question') < 30
      )
      or (
        kind = 'answer'
        and not ai
        and exists (
          select 1 from public.room_notes q
          where q.id = parent_id and q.room_id = room_notes.room_id and q.kind = 'question'
        )
      )
    )
  );

-- ---------------------------------------------------------------- comments on answers
create table if not exists public.peer_review (
  id           uuid primary key default gen_random_uuid(),
  note_id      uuid not null references public.room_notes on delete cascade,
  room_id      uuid not null references public.rooms on delete cascade,
  author_id    uuid not null default auth.uid() references auth.users on delete cascade,
  author_name  text not null check (char_length(author_name) between 1 and 40),
  body         text not null check (char_length(body) between 1 and 300),
  created_at   timestamptz not null default now()
);
create index if not exists peer_review_room_idx on public.peer_review (room_id);
create index if not exists peer_review_note_idx on public.peer_review (note_id);
create index if not exists peer_review_author_idx on public.peer_review (author_id);

alter table public.peer_review enable row level security;

create policy "Members read reviews" on public.peer_review
  for select to authenticated using (public.is_room_member(room_id));

-- You review a classmate's answer, not your own, and only an answer in this room.
create policy "Members review answers" on public.peer_review
  for insert to authenticated with check (
    author_id = auth.uid()
    and public.is_room_member(room_id)
    and exists (
      select 1 from public.room_notes n
      where n.id = note_id and n.room_id = peer_review.room_id and n.kind = 'answer' and n.author_id <> auth.uid()
    )
  );

create policy "Authors or hosts delete reviews" on public.peer_review
  for delete to authenticated using (author_id = auth.uid() or public.is_room_owner(room_id));

alter publication supabase_realtime add table public.peer_review;
