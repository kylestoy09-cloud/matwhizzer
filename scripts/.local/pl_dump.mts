import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('social_template_placements').select('template_key, placement, locked')
writeFileSync('/private/tmp/claude-501/-Users-thebrain/2aacf534-d9c7-4250-b65a-67b9befaca80/scratchpad/harness/placements.json', JSON.stringify({ placements: Object.fromEntries((data ?? []).map(r => [r.template_key, { placement: r.placement, locked: r.locked }])) }))
console.log(data?.length)
