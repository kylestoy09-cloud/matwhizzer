-- docs/migrations/20261211_history_uploads.sql
--
-- Coach area → Import (Kyle 2026-12-11): "add an import menu where they can upload old match history if they want to
-- give us access to more past year's data". A coach uploads files (spreadsheets, PDFs, photos of score books); Mat
-- Whizzer reviews and imports them by hand. Nothing loads automatically.
--   school-uploads: a PRIVATE storage bucket (files reached only through the server key / signed links)
--   school_uploads: one row per file: whose, which years, a note, and where it stands
-- Service role only (RLS on, no policies). Run in the Supabase SQL editor.

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('school-uploads', 'school-uploads', false, 52428800)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.school_uploads (
  id               bigserial   PRIMARY KEY,
  school_id        integer     NOT NULL REFERENCES schools(id),
  program          text        NOT NULL CHECK (program IN ('M', 'F')),
  path             text        NOT NULL,          -- in the school-uploads bucket
  file_name        text        NOT NULL,
  size_bytes       bigint,
  seasons          text,                          -- the years it covers, as the coach wrote them
  note             text,
  status           text        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'imported', 'declined')),
  admin_note       text,
  created_by_user  uuid,
  created_by_email text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  resolved_by      text,
  resolved_at      timestamptz
);
CREATE INDEX IF NOT EXISTS school_uploads_school_idx ON public.school_uploads (school_id, program);
ALTER TABLE public.school_uploads ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_uploads TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.school_uploads_id_seq TO service_role;

COMMIT;

-- verify: expect 1, 0
SELECT (SELECT count(*) FROM storage.buckets WHERE id = 'school-uploads') AS bucket,
       (SELECT count(*) FROM public.school_uploads) AS uploads;
