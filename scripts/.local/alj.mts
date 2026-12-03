import { createClient } from '@supabase/supabase-js'
import { loadOurData } from '../../src/lib/trackIntake/teamReview'
import { makeResolver } from '../../src/lib/trackIntake/scheduleReview'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const our = await loadOurData(db as any, 'boys', 2027)
const r = makeResolver(our)
const j = [...our.schools.values()].filter(s => /johnson/i.test(s.name)); console.log(j)
for (const s of j) console.log(s.id, [...(our.namesBySchool.get(s.id) ?? [])], [...r.initialsOf(s.id)])
console.log('resolve ALJ', r.resolve('ALJ'), 'fuzzy', r.fuzzy('ALJ'))
const { data } = await db.from('boys_schedule_listings').select('school_id, raw_name').ilike('raw_name', '%ALJ%'); console.log(data)
