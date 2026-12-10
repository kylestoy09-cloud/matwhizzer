import { h2hEligibility } from '../../src/lib/h2hEligible'
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const ok = await h2hEligibility('F'); let n = 0
for (let f = 0; ; f += 1000) { const { data } = await db.from('wrestlers').select('id, graduation_year').eq('gender', 'F').eq('is_oos', false).order('id').range(f, f + 999); for (const w of data ?? []) if (ok(w.id, w.graduation_year)) n++; if (!data || data.length < 1000) break }
console.log('girls eligible now', n, '(was 2,300)')
