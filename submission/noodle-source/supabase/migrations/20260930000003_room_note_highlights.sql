-- Highlighted notes: a note can point at a stretch of slide text instead of a single dot.
-- quote is the highlighted text; rects are the boxes to colour in, as fractions of the slide.

alter table public.room_notes
  add column if not exists quote text check (quote is null or char_length(quote) <= 300),
  add column if not exists rects jsonb check (rects is null or (jsonb_typeof(rects) = 'array' and jsonb_array_length(rects) <= 24));
