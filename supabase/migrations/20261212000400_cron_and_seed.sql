-- Scheduled jobs + reference data.
create extension if not exists pg_cron with schema pg_catalog;

-- Advance sessions (active -> break -> completed) from the server clock.
-- RPCs also advance lazily, so a late tick never shows wrong state.
select cron.schedule('rally-close-due-sessions', '15 seconds', $$select public.close_due_sessions()$$);
select cron.schedule('rally-expire-challenges', '*/10 * * * *', $$select public.expire_challenges()$$);

insert into public.challenge_categories (slug, name, domain) values
  ('reading', 'Reading', 'study'),
  ('focus_time', 'Focus time', 'study'),
  ('assignments', 'Assignments', 'study'),
  ('sessions', 'Focus sessions', 'study'),
  ('exams', 'Tests & exams', 'study'),
  ('streaks', 'Streaks', 'study'),
  ('other', 'Other', 'study')
on conflict (slug) do nothing;

insert into public.achievements (slug, name, description, icon) values
  ('first_session', 'First session', 'Finished your first focus session.', 'timer'),
  ('ten_sessions', 'Ten down', 'Finished 10 focus sessions.', 'layers'),
  ('fifty_sessions', 'Regular', 'Finished 50 focus sessions.', 'library'),
  ('streak_7', 'Seven-day streak', 'Studied seven days in a row.', 'flame'),
  ('streak_30', 'Thirty-day streak', 'Studied thirty days in a row.', 'flame'),
  ('phone_free_10', 'Phone-free 10', 'Kept your phone away for 10 sessions.', 'phone-off'),
  ('first_challenge', 'Challenger', 'Completed your first challenge.', 'flag')
on conflict (slug) do nothing;
