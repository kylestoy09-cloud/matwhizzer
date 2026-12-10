import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: p } = await db.from('placements').select('*').limit(1); console.log('placements cols', Object.keys(p?.[0] ?? {}).join(','))
const { data: t } = await db.from('tournaments').select('*').eq('season_id', 2026).limit(2); console.log('tournament cols', Object.keys(t?.[0] ?? {}).join(','))
const { data: tl } = await db.from('tournaments').select('level').eq('season_id', 2026).limit(200); const c: Record<string, number> = {}; for (const x of (tl ?? []) as any[]) c[x.level] = (c[x.level] ?? 0) + 1; console.log('levels', c)
