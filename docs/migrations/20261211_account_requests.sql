-- 2026-12-11 — Create-login requests from the coach-area demo (/schoolaccess).
-- Kyle: "have a create login button - they then have to put name and email we have on file to create account. if they do
-- that, it works automatically, if they don't match it will submit the request to us and we'll confirm and approve."
-- A sign-up that matches School Contacts is set up at once (no row here); one that doesn't waits here for Admin →
-- School Requests → Account requests (Approve sets up the account, Decline closes it).
CREATE TABLE IF NOT EXISTS public.account_requests (
  id           bigserial PRIMARY KEY,
  name         text NOT NULL,
  email        text NOT NULL,
  role         text NOT NULL,              -- head_coach | ad | assistant | youth
  program      text,                       -- 'M' | 'F' | null (AD / youth)
  school_id    integer REFERENCES public.schools(id),
  org_name     text,                       -- a school not on the list, or a youth / club program
  phone        text,
  note         text,
  status       text NOT NULL DEFAULT 'open',   -- open | approved | declined
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_by  text,
  resolved_at  timestamptz
);
CREATE INDEX IF NOT EXISTS account_requests_status_idx ON public.account_requests (status, created_at);
ALTER TABLE public.account_requests ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.account_requests TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.account_requests_id_seq TO service_role;

-- verify: expect 1, 0
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'account_requests') AS tbl,
       (SELECT count(*) FROM public.account_requests) AS rows;
