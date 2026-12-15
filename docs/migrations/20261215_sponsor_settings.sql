-- 2026-12-15  Sponsor banners: the thank-you bar's wording and font (Kyle: "give me a way to change the message and
-- font in my banner center"). One row per setting; 'thanks' = { on, message, font }. Server key only.
CREATE TABLE IF NOT EXISTS public.sponsor_settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);
ALTER TABLE public.sponsor_settings ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.sponsor_settings TO service_role;

-- verify: expect 1
SELECT count(*) AS sponsor_settings_table FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sponsor_settings';

-- ROLLBACK: DROP TABLE public.sponsor_settings;
