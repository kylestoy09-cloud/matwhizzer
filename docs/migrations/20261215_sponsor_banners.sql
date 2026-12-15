-- 2026-12-15  Sponsor banners (Kyle: "we need to put banners for ads on every page ... i will be able to make different
-- sponsors the sponsor of different pages ... the schools will also have a control center for their banners").
--   sponsors                 Mat Whizzer's sponsors: company, contact, phone, email, package, optional first / last day
--   sponsor_banners          one banner: its image(s), link and where it runs. owner 'whizzer' (sponsor_id, side M/F/B)
--                            or 'school' (school_id, program M/F/B, sponsor_name). pages empty = anywhere.
--   sponsor_page_splits      seconds per turn, turns per cycle and how many go to schools; page '*' = the whole site
--   sponsor_school_waivers   a school program gives its turns on a page to Mat Whizzer's sponsors
--   sponsor_banner_stats     per banner, day and page: times shown, clicks (written only through sponsor_banner_count)
-- Server key only (RLS on, no policies). Images: public bucket sponsor-banners. Run in the Supabase SQL editor.

CREATE TABLE IF NOT EXISTS public.sponsors (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  contact     text,
  phone       text,
  email       text,
  package     text,
  notes       text,
  starts_on   date,
  ends_on     date,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.sponsor_banners (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner         text NOT NULL CHECK (owner IN ('whizzer', 'school')),
  sponsor_id    uuid REFERENCES public.sponsors(id) ON DELETE CASCADE,
  school_id     integer REFERENCES public.schools(id),
  side          text NOT NULL DEFAULT 'B' CHECK (side IN ('M', 'F', 'B')),   -- boys, girls, or both
  sponsor_name  text,                    -- a school's sponsor (a Whizzer sponsor's name is on sponsors)
  image_url     text NOT NULL,           -- 728 x 90
  image_phone_url text,                  -- 320 x 50 (optional: the big one is shrunk without it)
  link_url      text,
  pages         text[] NOT NULL DEFAULT '{}',   -- page keys (src/lib/sponsorPages.ts); empty = anywhere
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    text,
  CHECK ((owner = 'whizzer' AND sponsor_id IS NOT NULL AND school_id IS NULL) OR (owner = 'school' AND school_id IS NOT NULL AND sponsor_id IS NULL))
);
CREATE INDEX IF NOT EXISTS sponsor_banners_school_idx ON public.sponsor_banners (school_id) WHERE owner = 'school';
CREATE INDEX IF NOT EXISTS sponsor_banners_whizzer_idx ON public.sponsor_banners (sponsor_id) WHERE owner = 'whizzer';

CREATE TABLE IF NOT EXISTS public.sponsor_page_splits (
  page          text PRIMARY KEY,        -- a page key, or '*' for the whole site
  seconds       integer NOT NULL DEFAULT 15 CHECK (seconds BETWEEN 3 AND 120),
  slots         integer NOT NULL DEFAULT 6 CHECK (slots BETWEEN 1 AND 24),
  school_slots  integer NOT NULL DEFAULT 4 CHECK (school_slots >= 0 AND school_slots <= slots),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    text
);
INSERT INTO public.sponsor_page_splits (page) VALUES ('*') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sponsor_school_waivers (
  school_id   integer NOT NULL REFERENCES public.schools(id),
  program     text NOT NULL CHECK (program IN ('M', 'F')),
  page        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  text,
  PRIMARY KEY (school_id, program, page)
);

CREATE TABLE IF NOT EXISTS public.sponsor_banner_stats (
  banner_id   uuid NOT NULL REFERENCES public.sponsor_banners(id) ON DELETE CASCADE,
  day         date NOT NULL,
  page        text NOT NULL,
  shows       integer NOT NULL DEFAULT 0,
  clicks      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (banner_id, day, page)
);

ALTER TABLE public.sponsors               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_banners        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_page_splits    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_school_waivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_banner_stats   ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.sponsors, public.sponsor_banners, public.sponsor_page_splits, public.sponsor_school_waivers, public.sponsor_banner_stats TO service_role;

-- one count, added to the day's row (the server calls it; nobody else may)
CREATE OR REPLACE FUNCTION public.sponsor_banner_count(p_banner uuid, p_page text, p_shows integer, p_clicks integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.sponsor_banner_stats (banner_id, day, page, shows, clicks)
  VALUES (p_banner, (now() AT TIME ZONE 'America/New_York')::date, p_page, greatest(p_shows, 0), greatest(p_clicks, 0))
  ON CONFLICT (banner_id, day, page) DO UPDATE SET shows = sponsor_banner_stats.shows + excluded.shows, clicks = sponsor_banner_stats.clicks + excluded.clicks;
$$;
REVOKE ALL ON FUNCTION public.sponsor_banner_count(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsor_banner_count(uuid, text, integer, integer) TO service_role;

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('sponsor-banners', 'sponsor-banners', true, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'], 2097152)
ON CONFLICT (id) DO NOTHING;

-- verify: expect 5, 1, 1, 1
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('sponsors', 'sponsor_banners', 'sponsor_page_splits', 'sponsor_school_waivers', 'sponsor_banner_stats')) AS tables,
       (SELECT count(*) FROM public.sponsor_page_splits WHERE page = '*') AS site_split,
       (SELECT count(*) FROM pg_proc WHERE proname = 'sponsor_banner_count') AS count_function,
       (SELECT count(*) FROM storage.buckets WHERE id = 'sponsor-banners') AS bucket;

-- ROLLBACK:
-- DROP FUNCTION public.sponsor_banner_count(uuid, text, integer, integer);
-- DROP TABLE public.sponsor_banner_stats, public.sponsor_school_waivers, public.sponsor_page_splits, public.sponsor_banners, public.sponsors;
-- DELETE FROM storage.buckets WHERE id = 'sponsor-banners';  (empty it first)
