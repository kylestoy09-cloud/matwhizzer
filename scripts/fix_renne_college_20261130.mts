// Kyle 2026-11-30: "j. renne is listed with no college. he went to Kutztown and he is the same as the hackettstown
// wrestler". 2019 NCAA DII 125 "J. Renne" (college printed "?") → Kutztown (134), matched to Joe Renne (Hackettstown,
// NJSIAA postseason 2013–2016).
import { createClient } from '@supabase/supabase-js'
import { setCollegeEntry, decideCollegeEntry } from '@/lib/ncaa/review'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const ENTRY = 51870, KUTZTOWN = 134, JOE = 'c9d14669-ca08-45cf-972a-72b8da5d7817'
const { data: before } = await db.from('boys_college_entries').select('id, name, college_id, college_raw, wrestler_id, match_status').eq('id', ENTRY).single()
console.log('before', JSON.stringify(before))
console.log('college', await setCollegeEntry(db as never, 'M', ENTRY, KUTZTOWN))
console.log('match', await decideCollegeEntry(db as never, 'M', ENTRY, 'accept', JOE, 'kyle (via Claude 2026-11-30)'))
const { data: after } = await db.from('boys_college_entries').select('id, name, college_id, wrestler_id, match_status').eq('id', ENTRY).single()
console.log('after', JSON.stringify(after))
