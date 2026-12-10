import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: rows } = await db.from('daily_challenges').select('*').eq('sandbox', false).order('challenge_date', { ascending: false }).limit(10)
const { data: eds } = await db.from('boys_seven_things').select('id, title, covers_date, publish_at, issue, status, tabs').order('updated_at', { ascending: false })
writeFileSync('/private/tmp/claude-501/-Users-thebrain/2aacf534-d9c7-4250-b65a-67b9befaca80/scratchpad/harness/data.json', JSON.stringify({ rows, editions: eds }))
console.log('questions', rows?.length, rows?.map(r => r.challenge_date).slice(0, 3), '· editions', eds?.length)
