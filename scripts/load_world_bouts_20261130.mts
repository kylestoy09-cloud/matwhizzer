// Researched bouts of the NJSIAA world-stage reps (scripts/data/world_bouts_20261130.txt) → boys_world_bouts.
// Each line finds its rep (name as on the reps list, year, event); nothing is written unless every line finds one and
// each medalist's run fits his finish (a champion's last bout won, a silver's lost). Re-running replaces that rep's
// bouts. Dry run unless --apply.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
const apply = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const SRC: Record<string, (n: string) => string> = {
  WR: n => `https://wrestlingrecords.com/wrestler/${n.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '-')}/`,
}
const lines = readFileSync('scripts/data/world_bouts_20261130.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'))
const { data: reps } = await db.from('boys_world_entries').select('id, name, finish, place, match_status, event:boys_world_events(year, event)').in('match_status', ['auto', 'confirmed'])
const key = (n: string, y: number, e: string) => `${n}|${y}|${e}`
const repOf = new Map((reps ?? []).map((r: any) => [key(r.name, r.event.year, r.event.event), r]))
const by = new Map<number, any[]>(); const problems: string[] = []
for (const l of lines) {
  const [name, year, event, round, opp, country, wl, score, type, src] = l.split('|').map(s => s.trim())
  const rep = repOf.get(key(name, Number(year), event))
  if (!rep) { problems.push(`no NJSIAA rep for: ${l}`); continue }
  const rows = by.get(rep.id) ?? []
  const wpTitle = `${event === 'Olympics' ? `Wrestling at the ${year} Summer Olympics` : `${year} World Wrestling Championships`}`
  rows.push({ entry_id: rep.id, sort: rows.length + 1, round: round || null, opponent: opp, opponent_country: country, won: wl === 'W', score: score || null, result_type: type || null,
    source: src.split('+').map(s => s === 'WR' ? SRC.WR(name) : `Wikipedia: ${wpTitle}`).join(' · ') })
  by.set(rep.id, rows)
}
for (const [id, rows] of by) {
  const rep = (reps ?? []).find((r: any) => r.id === id) as any
  const last = rows[rows.length - 1]
  if (rep.place === 1 && !last.won) problems.push(`${rep.name} ${rep.event.year}: champion but last bout lost`)
  if (rep.place === 2 && last.won) problems.push(`${rep.name} ${rep.event.year}: silver but last bout won`)
  if (rep.place === 1 && rows.some((r: any) => !r.won)) problems.push(`note: ${rep.name} ${rep.event.year} champion with a loss (pool format?)`)
}
const noBouts = (reps ?? []).filter((r: any) => !by.has(r.id)).map((r: any) => `${r.name} ${r.event.year} ${r.event.event} ${r.finish}`)
console.log(`${lines.length} bouts for ${by.size} rep-years; NJSIAA rep-years without bouts: ${noBouts.length}`); noBouts.forEach(x => console.log('   ', x))
problems.forEach(p => console.log('!', p))
if (problems.some(p => !p.startsWith('note:'))) process.exit(1)
if (!apply) { console.log('dry run'); process.exit(0) }
for (const [id, rows] of by) {
  const d = await db.from('boys_world_bouts').delete().eq('entry_id', id); if (d.error) throw new Error(d.error.message)
  const i = await db.from('boys_world_bouts').insert(rows); if (i.error) throw new Error(i.error.message)
}
const { count } = await db.from('boys_world_bouts').select('id', { count: 'exact', head: true }); console.log('saved; bouts in table:', count)
