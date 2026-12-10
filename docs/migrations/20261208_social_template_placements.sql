-- docs/migrations/20261208_social_template_placements.sql
--
-- Social Media → Daily Challenge (Kyle 2026-12-08: "let me go through each template and resize/move this badge as i see
-- fit. let me move the play today's challenge text as well … once i set the placement … they are locked in"). One row
-- per template (src/lib/socialTemplates.ts keys): where the Daily Challenge badge and the "Play today's Daily Challenge"
-- line sit on that template (1080×1080 pixels) and whether it's locked. Read and written by /api/admin/social-placements.
-- Service role only.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS social_template_placements (
  template_key  text        PRIMARY KEY,
  placement     jsonb       NOT NULL,          -- { badge: { x, y, w }, footer: { x, y, size } }
  locked        boolean     NOT NULL DEFAULT false,
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE social_template_placements ENABLE ROW LEVEL SECURITY;
GRANT ALL ON social_template_placements TO service_role;

COMMIT;

-- Verify: the table exists and is empty
SELECT count(*) AS social_template_placements_rows FROM social_template_placements;
