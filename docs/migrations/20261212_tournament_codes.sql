-- docs/migrations/20261212_tournament_codes.sql
--
-- FloWrestling school codes belong to one tournament (Kyle 2026-12-12): "these codes, they are the devil, they change
-- and i think flow purposely rotates certain codes ... please only use for matching in that tournament and forget once
-- the tournament ends". The codes read off a tournament's Teams page (Schools tab → Paste a team list) and the picks
-- made on its Seed step are kept here, per tournament, and nowhere else; the site deletes a tournament's codes the day
-- after its last day. They are no longer saved as school aliases.
--   1. in_season_tournament_codes / in_season_tournament_codes_girls: (tournament, code) → school.
--   2. The 15 aliases the Seed step and the team paste had saved since 2026-12-03 (notes "Flo bracket code (tournament
--      …)" / "Flo team list code (tournament …)") move to their tournament and leave school_aliases.
--      Backup: docs/migrations/backups/20261212_flo_code_aliases.json
-- Admin only (service role); RLS on with no policies. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.in_season_tournament_codes (
  in_season_tournament_id uuid        NOT NULL REFERENCES public.in_season_tournaments(id) ON DELETE CASCADE,
  code                    text        NOT NULL,
  school_id               integer     NOT NULL REFERENCES public.schools(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (in_season_tournament_id, code)
);
ALTER TABLE public.in_season_tournament_codes ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.in_season_tournament_codes TO service_role;

CREATE TABLE IF NOT EXISTS public.in_season_tournament_codes_girls (
  in_season_tournament_id uuid        NOT NULL REFERENCES public.in_season_tournaments_girls(id) ON DELETE CASCADE,
  code                    text        NOT NULL,
  school_id               integer     NOT NULL REFERENCES public.schools(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (in_season_tournament_id, code)
);
ALTER TABLE public.in_season_tournament_codes_girls ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.in_season_tournament_codes_girls TO service_role;

INSERT INTO public.in_season_tournament_codes (in_season_tournament_id, code, school_id)
SELECT t.id, a.alias, a.school_id
  FROM public.school_aliases a
  JOIN public.in_season_tournaments t ON t.id::text = substring(a.notes from 'tournament ([0-9a-f-]{36})')
 WHERE a.alias_type = 'abbreviation' AND a.school_id IS NOT NULL AND a.notes ~ '^Flo (team list|bracket) code \(tournament '
ON CONFLICT DO NOTHING;

INSERT INTO public.in_season_tournament_codes_girls (in_season_tournament_id, code, school_id)
SELECT t.id, a.alias, a.school_id
  FROM public.school_aliases a
  JOIN public.in_season_tournaments_girls t ON t.id::text = substring(a.notes from 'tournament ([0-9a-f-]{36})')
 WHERE a.alias_type = 'abbreviation' AND a.school_id IS NOT NULL AND a.notes ~ '^Flo (team list|bracket) code \(tournament '
ON CONFLICT DO NOTHING;

DELETE FROM public.school_aliases
 WHERE alias_type = 'abbreviation' AND notes ~ '^Flo (team list|bracket) code \(tournament ';

COMMIT;

-- Verify: codes moved (boys + girls should total the backup's 15, fewer only if a tournament was removed); left = 0
SELECT (SELECT count(*) FROM in_season_tournament_codes) AS boys_codes,
       (SELECT count(*) FROM in_season_tournament_codes_girls) AS girls_codes,
       (SELECT count(*) FROM school_aliases WHERE alias_type = 'abbreviation' AND notes ~ '^Flo (team list|bracket) code \(tournament ') AS left_in_aliases;

-- ROLLBACK: re-insert docs/migrations/backups/20261212_flo_code_aliases.json into school_aliases;
--           DROP TABLE in_season_tournament_codes, in_season_tournament_codes_girls;
