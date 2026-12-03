import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const r = await db.from('seasons').select('*').order('id', { ascending: false }).limit(4)
console.log(r.error, r.data)
