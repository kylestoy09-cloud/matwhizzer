-- Home Page Banner (Kyle 2026-12-09): "a series of banners similar to the daily challenge winners that users see when
-- going on the site — little ads for reasons to sign up or check out the h2h … i can make a bunch and have them rotate".
-- One row per banner, boys or girls (never both). The bar's words are a bold lead line and the rest; an optional link
-- (its words and where it goes); its colors; who sees it (everyone / signed-out visitors / signed-in fans); on or off;
-- its place in the rotation; and optional first and last days. Read by the server only (RLS on, no policies).
-- Run in the Supabase SQL editor. Verify: the SELECT at the bottom returns 0.
CREATE TABLE IF NOT EXISTS home_banners (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gender      text NOT NULL CHECK (gender IN ('M', 'F')),
  name        text NOT NULL,                       -- for the admin list only
  lead        text,                                -- the bold words
  body        text,                                -- the rest of the line
  link_text   text,
  link_href   text,
  bg_color    text NOT NULL DEFAULT '#d4192a',
  border_color text NOT NULL DEFAULT '#a3111f',
  text_color  text NOT NULL DEFAULT '#ffffff',
  audience    text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'signed_out', 'signed_in')),
  active      boolean NOT NULL DEFAULT true,
  sort_order  integer NOT NULL DEFAULT 0,
  starts_on   date,
  ends_on     date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  CHECK (coalesce(lead, '') <> '' OR coalesce(body, '') <> ''),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS home_banners_gender_idx ON home_banners (gender, sort_order);
ALTER TABLE home_banners ENABLE ROW LEVEL SECURITY;
GRANT ALL ON home_banners TO service_role;

SELECT count(*) AS home_banners FROM home_banners;
