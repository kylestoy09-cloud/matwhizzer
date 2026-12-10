import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: ir } = await db.from('individual_rankings').select('stage, stage_entity, week_id').eq('week_id', 19).not('manual_rank', 'is', null).limit(5000)
const c: Record<string, number> = {}; for (const r of ir ?? []) c[`${r.stage}|${r.stage_entity}`] = (c[`${r.stage}|${r.stage_entity}`] ?? 0) + 1
console.log('ranking boards week 19:', Object.entries(c).slice(0, 12))
const { data: hs } = await db.from('wrestler_hammer_scores').select('*').limit(1); console.log('hammer cols', Object.keys(hs?.[0] ?? {}).join(','))
const { data: ev } = await db.from('boys_schedule_events').select('kind').limit(5000); const k: Record<string, number> = {}; for (const e of ev ?? []) k[e.kind] = (k[e.kind] ?? 0) + 1; console.log('event kinds', k)
const { data: te } = await db.from('tournament_entries').select('*').not('region_placement', 'is', null).limit(1); console.log('entry sample', JSON.stringify(te?.[0]).slice(0, 300))
const { data: t } = await db.from('tournaments').select('*').eq('season_id', 2026).limit(3); console.log('tournament cols', Object.keys(t?.[0] ?? {}).join(','), JSON.stringify(t?.map(x => [x.name, x.tournament_type ?? x.type ?? x.level]).slice(0, 3)))
