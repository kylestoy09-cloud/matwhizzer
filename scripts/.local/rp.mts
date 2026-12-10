import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('ranking_published').select('*').eq('ranking_type', 'team').order('published_at', { ascending: false }).limit(12)
console.log(error?.message); for (const r of data ?? []) { const { results, ...rest } = r as any; console.log(JSON.stringify(rest), "results", Array.isArray(results) ? results.length : typeof results, Array.isArray(results) && results[0] ? JSON.stringify(results[0]).slice(0,200) : "") }
