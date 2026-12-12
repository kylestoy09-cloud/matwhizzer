-- Results that arrive by email (Kyle 2026-12-12): TrackWrestling result emails sent to info@matwhizzer.com are
-- forwarded to the site's receiving address; each one lands here (src/app/api/inbound/track-email) and is listed on the
-- Dual Result Import to load, check and save. Nothing is imported from this table on its own.
BEGIN;

CREATE TABLE IF NOT EXISTS public.emailed_results (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_id      text NOT NULL UNIQUE,          -- the mail service's id (a webhook sent twice is kept once)
  received_at   timestamptz NOT NULL DEFAULT now(),
  from_addr     text,
  subject       text,
  body          text NOT NULL,
  kind          text NOT NULL DEFAULT 'other' CHECK (kind IN ('dual', 'other')),   -- 'dual' = read as a Track dual
  gender        text CHECK (gender IN ('M', 'F')),                                   -- from the weights; null = can't tell
  track_dual_id text,
  meet_date     date,
  team1         text,
  team2         text,
  team1_score   numeric,
  team2_score   numeric,
  bouts         int,
  status        text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done', 'dismissed')),
  handled_by    text,
  handled_at    timestamptz
);
CREATE INDEX IF NOT EXISTS emailed_results_status_idx ON public.emailed_results (status, received_at DESC);
ALTER TABLE public.emailed_results ENABLE ROW LEVEL SECURITY;   -- no policies: server key only
GRANT ALL ON public.emailed_results TO service_role;

COMMIT;

-- Verify: 0 rows, no error
SELECT count(*) FROM public.emailed_results;

-- ROLLBACK: DROP TABLE public.emailed_results;
