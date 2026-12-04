-- docs/migrations/20261204_school_classifications.sql
--
-- Group classifications by season, with enrollment (Kyle 2026-12-04: "we just got the updated group classifications ...
-- is there a place to import those?"; "enrollment numbers, i want them to show on the school profile ... under the school
-- address in the header"). The NJSIAA PDF (2026-27 and 2027-28) is imported in the admin Classifications Import; each
-- school gets a row per season it covers: section (North I / North II / Central / South / Non-Public), group (1–5, A / B)
-- and enrollment as the PDF lists it (a co-op: the combined figure). schools.section / classification stay the current
-- values the site reads; last season's are kept here too before the import changes them. One table, gender column
-- (boys and girls classify separately). Service role writes; the site reads enrollment through the server.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.school_classifications (
  gender          text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id       integer     NOT NULL,
  school_id       integer     NOT NULL REFERENCES public.schools(id),
  section         text        NOT NULL,
  classification  text        NOT NULL,
  enrollment      integer,
  listed_as       text,                    -- the name as the PDF prints it ("Lodi co-op w/Saddle Brook")
  source          text,                    -- the file it came from
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      text,
  PRIMARY KEY (gender, season_id, school_id)
);

ALTER TABLE public.school_classifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.school_classifications FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_classifications TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.school_classifications') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.school_classifications) AS rows;

-- ROLLBACK: DROP TABLE public.school_classifications;
