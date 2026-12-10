import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('social_template_placements').select('template_key').limit(1)
console.log(error ? `error: ${error.message}` : `readable, ${data?.length} rows`)
