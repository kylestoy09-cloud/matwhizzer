-- docs/migrations/20261207_site_content.sql
--
-- Site text Kyle writes in the admin (Kyle 2026-12-07: "build it in the admin settings"). First use: the About page's
-- Mat Whizzer tab (key 'about_matwhizzer'), edited at Admin Settings → About Page. Body is Markdown (headings, bold,
-- links, lists), rendered on the page. Read and written with the service role only.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_content (
  key         text        PRIMARY KEY,
  body_md     text        NOT NULL DEFAULT '',
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_content FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_content TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.site_content') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.site_content) AS rows;

-- ROLLBACK: DROP TABLE public.site_content;
