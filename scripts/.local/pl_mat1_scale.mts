// Kyle 2026-12-08: "make the list a little bigger" on Boys Mat 1 (its list moved up, keeping its old height) — 125%.
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: cur } = await db.from('social_template_placements').select('placement').eq('template_key', 'boys-mat-1').single()
const placement = { ...(cur!.placement as any), rank: { ...(cur!.placement as any).rank, scale: 1.25 } }
const { error } = await db.from('social_template_placements').update({ placement, updated_at: new Date().toISOString() }).eq('template_key', 'boys-mat-1')
console.log(error?.message ?? JSON.stringify(placement.rank))
