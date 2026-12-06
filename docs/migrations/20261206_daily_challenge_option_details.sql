-- Daily Challenge: a detail for each option, shown with the answer (Kyle 2026-12-06: "we ask, who has the most state
-- titles, and list 4 schools, when the answer is revealed, i want to reveal the total as well").
-- option_details[i] goes with options[i] ("34 state titles"); blank = nothing shown for that option. Never sent to a
-- player before they've answered (src/app/api/challenge/route.ts).
ALTER TABLE daily_challenges ADD COLUMN IF NOT EXISTS option_details text[];

-- check: the column is there
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'daily_challenges' AND column_name = 'option_details';
