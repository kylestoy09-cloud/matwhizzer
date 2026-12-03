import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('wrestlers').select('*').or('last_name.eq.JohnLibro,and(first_name.eq.John,last_name.eq.Libro)')
console.log(JSON.stringify(data, null, 1))
