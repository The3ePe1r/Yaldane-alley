-- External Aparat CDN entries do not occupy Supabase Storage bytes.
-- Permit zero-byte metadata rows only for explicitly tagged Aparat URLs.
ALTER TABLE public.alley_cinema_movies
  DROP CONSTRAINT IF EXISTS alley_cinema_movies_size_bytes_check;

ALTER TABLE public.alley_cinema_movies
  ADD CONSTRAINT alley_cinema_movies_size_bytes_check
  CHECK (((size_bytes > 0) OR (object_path LIKE 'aparat-url:%'))
    AND size_bytes <= 52428800);
