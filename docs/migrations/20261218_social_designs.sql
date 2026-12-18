-- docs/migrations/20261218_social_designs.sql
--
-- Saved social posts (Kyle 2026-12-18: "my guys need to be able to create posts in our aesthetic, from blank slates …"):
-- Social Media → Create saves a post to reopen or copy, and "Save as a starting point" makes it a template every admin
-- can start from. One row per saved post, per side. `design` is the post (size, background, layers); `thumb` a small
-- JPEG preview kept inline. Photos in a saved post go to the public social-designs bucket (the browser draws them).
-- Server key only (RLS on, no policies). Run in the Supabase SQL editor.

CREATE TABLE IF NOT EXISTS public.social_designs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gender      text NOT NULL CHECK (gender IN ('M', 'F')),
  name        text NOT NULL,
  is_template boolean NOT NULL DEFAULT false,
  design      jsonb NOT NULL,
  thumb       text,
  created_by  text,
  updated_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_designs_gender_idx ON public.social_designs (gender, updated_at DESC);
ALTER TABLE public.social_designs ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.social_designs TO service_role;

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('social-designs', 'social-designs', true, ARRAY['image/jpeg', 'image/png'], 4194304)
ON CONFLICT (id) DO NOTHING;

-- Verify: one row, table_there = 1, rls_on = true, bucket_there = 1
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'social_designs') AS table_there,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.social_designs'::regclass) AS rls_on,
       (SELECT count(*) FROM storage.buckets WHERE id = 'social-designs' AND public) AS bucket_there;

-- ROLLBACK: DROP TABLE public.social_designs;  (bucket, only once it's empty: DELETE FROM storage.buckets WHERE id = 'social-designs';)
