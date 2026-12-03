import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('history_finishes').select('*').in('wrestler_id', ['687c092a-0cd3-4528-b6de-e8c24a0560d9','a931dee5-ca64-46dd-ae30-6fb782c88962'])
console.log(data)
