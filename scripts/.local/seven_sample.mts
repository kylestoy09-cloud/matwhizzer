// builds src/components/site/rankings/sevenThingsSample.ts — a sample From Yesterday edition (boys, Dec 7 results) for
// the Aesthetic Tool (Kyle 2026-12-07: "could you actually show a sample of that with the sections and a report")
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const DATE = '2026-12-07'
const { payload } = await computeSnapshot(DATE, '2026-27', 2027, db as never)
const { data: dms } = await db.from('dual_meets').select('team1_school_id, team2_school_id, team1_score, team2_score').eq('meet_date', DATE)
const ids = [...new Set((dms ?? []).flatMap(d => [d.team1_school_id, d.team2_school_id]))]
const { data: sch } = await db.from('schools').select('id, display_name, section, locale_section').in('id', ids)
const S = new Map(sch!.map(s => [s.id, s]))
const secOf = (id: number) => { const s = S.get(id)!; return s.section === 'Non-Public' ? s.locale_section : s.section }
const t = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
const KEYS = { 'North I': 'north_i', 'North II': 'north_ii', Central: 'central', South: 'south' } as const
const tabs = []
for (const [label, key] of Object.entries(KEYS)) {
  const d = payload[key]
  const things: string[] = []
  // the section's duals, winner first
  for (const m of (dms ?? []).filter(m => secOf(m.team1_school_id) === label || secOf(m.team2_school_id) === label)) {
    const f = m.team1_score >= m.team2_score
    const w = S.get(f ? m.team1_school_id : m.team2_school_id)!.display_name, l = S.get(f ? m.team2_school_id : m.team1_school_id)!.display_name
    things.push(`<b>${w}</b> opened its season over ${l}, <b>${Math.max(m.team1_score, m.team2_score)}–${Math.min(m.team1_score, m.team2_score)}</b>.`)
  }
  const p = d.fastest_pin
  if (p[0]) things.push(`<b>${p[0].wrestler_name}</b> (${p[0].school_name}) needed just <mark>${t(p[0].fall_time_sec)}</mark> to pin ${p[0].opponent_name} at ${p[0].weight_class}.`)
  if (p[1]) things.push(`${p[1].wrestler_name} (${p[1].school_name}) was close behind with a ${t(p[1].fall_time_sec)} fall at ${p[1].weight_class}.`)
  if (d.team_pins[0]) things.push(`${d.team_pins[0].school_name} led the section with <b>${d.team_pins[0].count} pins</b> in a single dual.`)
  if (d.first_career_wins.length) things.push(`<mark>${d.first_career_wins.length}</mark> wrestlers picked up the <u>first varsity win</u> of their careers.`)
  const report = { completed_at: new Date().toISOString(), tables: [] as { panel: string; headers: string[]; rows: string[][] }[] }
  if (p.length) report.tables.push({ panel: 'Fastest Pin', headers: ['#', 'Time', 'Wrestler', 'School', 'Opponent', 'Wt'], rows: p.map((r, i) => [String(i + 1), t(r.fall_time_sec), r.wrestler_name, r.school_name, r.opponent_name, String(r.weight_class)]) })
  if (d.team_pins.length) report.tables.push({ panel: 'Most Pins in a Match', headers: ['School', 'Count', 'Avg Time'], rows: d.team_pins.slice(0, 3).map(r => [r.school_name, String(r.count), r.avg_time_sec != null ? t(r.avg_time_sec) : '—']) })
  if (d.first_career_wins.length) report.tables.push({ panel: 'First Career Wins', headers: ['Wrestler', 'School', 'Wt', 'Opponent', 'Result'], rows: d.first_career_wins.slice(0, 4).map(r => [r.wrestler_name, r.school_name, String(r.weight_class), r.opponent_name, r.result_type]) })
  tabs.push({ key: `section:${label}`, label, things: things.slice(0, 7), report })
}
const ed = { id: 'sample-from-yesterday', title: 'From Yesterday', issue: 2, date: '2026-12-08', publish_at: null, live: false, tabs }
writeFileSync('src/components/site/rankings/sevenThingsSample.ts', `// A sample From Yesterday edition for the Aesthetic Tool (Kyle 2026-12-07: "could you actually show a sample of that with
// the sections and a report"): the four boys sections, built from the real Dec 7 results and Snap Shot rows (profile
// names) by scripts/.local/seven_sample.mts. Display only — nothing reads it but the mock.
import type { PublicEdition } from '@/lib/sevenThingsShared'

// season-literal-ok-start: a fixed sample day, not a season
export const SAMPLE_FROM_YESTERDAY: PublicEdition = ${JSON.stringify(ed, null, 1)}
// season-literal-ok-end
`)
console.log(tabs.map(x => `${x.label}: ${x.things.length} things, ${x.report.tables.length} tables`))
console.log(tabs[2].things)
