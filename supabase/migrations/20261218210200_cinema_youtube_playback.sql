-- YouTube-backed cinema playback. Existing uploaded movie records remain untouched.
alter table public.alley_cinema_state
  add column if not exists youtube_video_id text,
  add column if not exists youtube_title text,
  add column if not exists youtube_duration_seconds numeric;
alter table public.alley_cinema_state
  add constraint alley_cinema_state_youtube_id_check
  check (youtube_video_id is null or youtube_video_id ~ '^[A-Za-z0-9_-]{11}$');
alter table public.alley_cinema_state
  add constraint alley_cinema_state_youtube_duration_check
  check (youtube_duration_seconds is null or (youtube_duration_seconds > 0 and youtube_duration_seconds <= 86400));
