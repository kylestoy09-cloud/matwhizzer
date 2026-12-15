-- 2026-12-15  Approval Center: templates Kyle adds himself ("i need a way to add templates").
-- A saved template gets a name. Built-in replies keep their names in code (label stays null for them); the ones added
-- by hand are saved under key custom:<tab>:<id> with their name here.
ALTER TABLE outreach_templates ADD COLUMN IF NOT EXISTS label text;

-- verify: 1
SELECT count(*) AS label_column FROM information_schema.columns WHERE table_name = 'outreach_templates' AND column_name = 'label';
