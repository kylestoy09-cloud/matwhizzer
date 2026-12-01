// Refill 6 dual meets from 2025-26 that were saved with no bouts (season-readiness review 2026-11-30).
// The dual parser read 0 bouts from them: 5 boys meets had a deduction labeled with a weight ("157 post match"),
// the girls meet was listed at 128 / 135. Fixed in src/lib/parseDualMeet*.ts; this re-reads each meet from its saved
// import draft with the fixed parser and adds the bouts to the meet already on record, the way
// src/app/api/admin/import-meets*/route.ts builds them. "Unknown" stays an empty side (as the import saves it).
// Dry run by default; --apply writes. Refuses a meet that has gained bouts since.
import { createClient } from '@supabase/supabase-js'
import { parseDualMeetText } from '@/lib/parseDualMeet'
import { parseDualMeetGirlsText } from '@/lib/parseDualMeetGirls'
import { matchSchoolNames } from '@/lib/matchSchools'
import { matchWrestler, reloadAliases } from '@/lib/matchWrestlers'
import { boutResultToDb } from '@/lib/parseRtf'

const apply = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const SEASON = 2026
const MEETS: ['M' | 'F', string, string, string][] = [
  ['M', 'Cedar Creek', 'Metuchen', '02/07/2026'], ['M', 'Colonia', 'Caldwell', '02/07/2026'], ['M', 'Deptford', 'Buena Regional', '02/02/2026'],
  ['M', 'Ocean Township', 'Montville', '02/07/2026'], ['M', 'Brick Memorial', 'Cedar Creek', '01/17/2026'], ['F', 'Teaneck', 'Bergenfield HS', '01/14/2026'],
]
const iso = (d: string) => { const [m, dd, y] = d.split('/'); return `${y}-${m}-${dd}` }
const { data: drafts } = await db.from('dual_import_drafts').select('id, gender, raw_text, created_at').order('created_at')
await reloadAliases()
let total = 0
for (const [g, a, b, d] of MEETS) {
  const F = g === 'F'
  const meet = drafts!.filter(x => (x.gender ?? 'M') === g && x.raw_text?.includes(`${a} vs. ${b} (${d})`))
    .map(x => (F ? parseDualMeetGirlsText : parseDualMeetText)(x.raw_text).find(m => m.date === d && m.team1Name === a && m.team2Name === b)).find(Boolean)
  if (!meet) throw new Error(`${a} v ${b}: not in a draft`)
  const { data: row, error } = await db.from(F ? 'dual_meets_girls' : 'dual_meets').select('id, team1_school_id, team2_school_id')
    .eq('season_id', SEASON).eq('meet_date', iso(d)).eq('team1_school_name_raw', a).eq('team2_school_name_raw', b).single()
  if (error || !row) throw new Error(`${a} v ${b}: meet row ${error?.message}`)
  const MM = F ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const have = await db.from(MM).select('id', { count: 'exact', head: true }).eq('dual_meet_id', row.id)
  if (have.count) { console.log(`${a} v ${b}: already has ${have.count} bouts, skipped`); continue }
  const school = async (raw: string | null) => raw ? (await matchSchoolNames(raw, { gender: g, seasonId: SEASON })).schoolId : null
  const person = async (name: string | null, sid: number | null, weight: number): Promise<string | null> => {
    if (!name || /^unknown$/i.test(name.trim()) || !sid) return null
    const r = await matchWrestler(name, sid, weight, g)
    if (r.wrestlerId && !r.isNew) return r.wrestlerId
    const parts = name.trim().split(/\s+/)
    console.log(`   new wrestler: ${name} (school ${sid})`)
    if (!apply) return 'NEW'
    const { data: w, error: e } = await db.from('wrestlers').insert({ first_name: parts.slice(0, -1).join(' '), last_name: parts.at(-1), gender: g, is_oos: false, ...(name === 'Joseph Cerminara' ? { graduation_year: 2029 } : {}) }).select('id').single()
    if (e) throw new Error(`create ${name}: ${e.message}`)
    return w.id
  }
  const rows = []
  for (const [idx, m] of meet.matches.entries()) {
    const ws = await school(m.winnerSchoolRaw), ls = await school(m.loserSchoolRaw)
    const wid = m.isDoubleForfeit ? null : await person(m.winnerName, ws, m.weightClass)
    const lid = m.isDoubleForfeit || m.isForfeitWin ? null : await person(m.loserName, ls, m.weightClass)
    const t1 = row.team1_school_id !== null && ws === row.team1_school_id
    const r = boutResultToDb(m.resultType, m.resultDetail)
    rows.push({
      dual_meet_id: row.id, weight_class: m.weightClass, order_index: idx,
      wrestler_a_id: m.isDoubleForfeit ? null : t1 ? wid : lid, wrestler_b_id: m.isDoubleForfeit ? null : t1 ? lid : wid,
      wrestler_a_name_raw: m.isDoubleForfeit ? null : t1 ? m.winnerName : (m.isForfeitWin ? null : m.loserName),
      wrestler_b_name_raw: m.isDoubleForfeit ? null : t1 ? (m.isForfeitWin ? null : m.loserName) : m.winnerName,
      school_a_id: row.team1_school_id, school_b_id: row.team2_school_id, winner_id: wid,
      result_type: r.db_type ?? m.resultType, result_detail: r.db_detail, fall_time_seconds: r.fall_time_seconds, result_time_estimated: r.result_time_estimated,
      winner_score: r.winner_score, loser_score: r.loser_score, team1_points: m.team1Points, team2_points: m.team2Points,
      is_double_forfeit: m.isDoubleForfeit, is_forfeit_win: m.isForfeitWin, validated: false,
    })
  }
  console.log(`${g} ${d} ${a} v ${b}: ${rows.length} bouts${apply ? '' : ' (dry run)'}`)
  if (apply) { const { error: e } = await db.from(MM).insert(rows); if (e) throw new Error(`${a} v ${b}: ${e.message}`) }
  total += rows.length
}
console.log(`${apply ? 'Added' : 'Would add'} ${total} bouts`)
