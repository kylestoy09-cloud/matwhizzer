import { createClient } from '@supabase/supabase-js'
import { recordDualPredictions } from '../../src/lib/dualPredictions'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const r: any = await recordDualPredictions(db as never, 'M', { seasonId: 2027, dates: ['2026-12-07'], how: 'rebuild', redo: true, dryRun: true })
console.log("duals it would predict:", r.rows.length, "· Kingsway dual in it:", r.rows.some((x: any) => x.dual_meet_id === "9e7dbba2-68bf-48cb-b6d1-9fd150569f92"))
