// An emailed boys dual result that matches exactly goes in on its own (Kyle 2026-12-16: "i see matches that were 100%
// exact… if that happens, we should be able to push that through"). The email already lands in emailed_results and is
// read (src/app/api/inbound/track-email); this is the gate in front of the import, and the import is the very code the
// Dual Result Import runs (src/lib/importBoysMeets.ts), with no overrides: nothing is decided here that a person would
// have had to decide in the review.
//
// "Exact" is every one of these (anything else waits in the list for him, with the reason shown):
//   · one dual in the email, boys by its weights, dated in the current season and not in the future
//   · the bouts and deductions add up to the final score
//   · every weight is a boys weight as listed, none twice (a JV or mixed card repeats weights), 14 bouts at most
//   · both schools match exactly to an NJ school that is active this season, and every bout is between those two
//   · every wrestler matches exactly: a name confirmed for that school in an earlier import, or the same full name
//     (letters compared, a nickname in parentheses aside) on a wrestler on record at that school who can still be in
//     school. His weight may differ from the one on file (early in a season the weight on file is last year's).
//     Nobody new, no close spelling, no placeholder name, nobody twice
//   · no dual between the two schools is on file for that day
// Boys only: a girls result waits for him (girls duals have partial cards and jamboree pairings to settle).
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseDualMeetText, type ParsedMeet } from '@/lib/parseDualMeet'
import { emailedFields } from '@/lib/parseTrackEmail'
import { scoreOff } from '@/lib/dualMeetCheck'
import { matchSchoolNames } from '@/lib/matchSchools'
import { matchWrestler, reloadAliases, wrestlersAtSchool } from '@/lib/matchWrestlers'
import { stripNickname } from '@/lib/personName'
import { getWorkingSeason } from '@/lib/season-context'
import { importBoysMeets } from '@/lib/importBoysMeets'
import { isPlaceholderName } from '@/app/admin/[side]/import/types'

const BOYS = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285]
export const AUTO_KEY = 'auto_import_emailed_duals:M'
export const AUTO_BY = 'imported automatically'

export type Gate = { ok: boolean; reasons: string[]; seasonId: number | null }

const iso = (d: string) => { const [mm, dd, yy] = d.split('/'); return `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` }

/** on unless he switched it off (site_content, no row = on) */
export async function autoImportOn(db: SupabaseClient): Promise<boolean> {
  const { data } = await db.from('site_content').select('body_md').eq('key', AUTO_KEY).maybeSingle()
  return data?.body_md !== 'off'
}

/** does this email's result match exactly? Reads only. */
export async function emailGate(db: SupabaseClient, body: string): Promise<Gate> {
  const reasons: string[] = []
  const fail = (r: string, seasonId: number | null = null): Gate => ({ ok: false, reasons: [r], seasonId })
  const { gender } = emailedFields(body)
  if (gender === 'F') return fail('a girls result (only boys results go in automatically)')
  if (gender !== 'M') return fail('boys or girls is not clear from the weights')
  const meets = parseDualMeetText(body)
  if (meets.length !== 1) return fail(meets.length ? `${meets.length} duals in one email` : 'not read as a dual')
  const meet: ParsedMeet = meets[0]
  const season = await getWorkingSeason('M')
  if (season.stages.M === 'archived') return fail('the boys season is archived')
  const seasonId = season.id
  const date = iso(meet.date)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < `${season.start_year}-11-01`) return fail(`its date (${meet.date}) is not a day of this season so far`, seasonId)

  const off = scoreOff(meet)
  if (off) reasons.push(`the bouts add up to ${off.bouts[0]}-${off.bouts[1]}, not the final ${meet.team1Score}-${meet.team2Score}`)
  if (meet.matches.length > BOYS.length) reasons.push(`${meet.matches.length} bouts (more than one varsity card)`)
  const seenW = new Set<number>()
  for (const m of meet.matches) {
    if (m.listedWeight != null || !BOYS.includes(m.weightClass)) reasons.push(`${m.listedWeight ?? m.weightClass} is not a boys weight`)
    else if (seenW.has(m.weightClass)) reasons.push(`${m.weightClass} is listed twice`)
    seenW.add(m.weightClass)
  }

  // the two schools
  const [s1, s2] = await Promise.all([meet.team1Name, meet.team2Name].map(n => matchSchoolNames(n, { gender: 'M', seasonId })))
  for (const s of [s1, s2]) if (s.confidence !== 'exact' || s.schoolId == null) reasons.push(`school "${s.rawName}" is not an exact match`)
  if (reasons.length) return { ok: false, reasons: [...new Set(reasons)], seasonId }
  const id1 = s1.schoolId!, id2 = s2.schoolId!
  if (id1 === id2) return fail('both teams read as the same school', seasonId)
  const { data: inactive } = await db.from('inactive_school_seasons').select('school_id').eq('season_id', seasonId).eq('gender', 'M').in('school_id', [id1, id2])
  for (const r of inactive ?? []) reasons.push(`${r.school_id === id1 ? meet.team1Name : meet.team2Name} is marked inactive this season`)

  // every bout is between the two, and every wrestler is an exact match
  await reloadAliases()
  const idOf = (raw: string | null) => (raw === meet.team1Name ? id1 : raw === meet.team2Name ? id2 : null)
  const seenWr = new Map<string, string>()
  const letters = (x: string) => x.toLowerCase().replace(/[^a-z]/g, '')
  const rosters = new Map<number, Set<string>>()
  const atSchool = async (sid: number) => { if (!rosters.has(sid)) rosters.set(sid, new Set((await wrestlersAtSchool(sid, 'M')).map(x => x.wrestlerId))); return rosters.get(sid)! }
  for (const m of meet.matches) {
    if (m.isDoubleForfeit) continue
    const sides: [string | null, string | null][] = [[m.winnerName, m.winnerSchoolRaw], ...(m.isForfeitWin ? [] : [[m.loserName, m.loserSchoolRaw] as [string | null, string | null]])]
    if (!m.isForfeitWin && idOf(m.winnerSchoolRaw) != null && idOf(m.winnerSchoolRaw) === idOf(m.loserSchoolRaw)) reasons.push(`${m.weightClass}: both wrestlers are listed for the same school`)
    for (const [k, [name, raw]] of sides.entries()) {
      if (k === 1 && name == null && raw == null) continue   // the loser Track left unnamed (a medical forfeit): the bout is saved with the winner alone, as the import does
      const sid = idOf(raw)
      if (!name || isPlaceholderName(name)) { reasons.push(`${m.weightClass}: a wrestler has no name`); continue }
      if (sid == null) { reasons.push(`${m.weightClass}: ${name}'s school is not one of the two teams`); continue }
      const w = await matchWrestler(name, sid, m.weightClass, 'M', seasonId)
      if (!w.wrestlerId || w.isNew) { reasons.push(`${name} (${raw}, ${m.weightClass}): not on file at that school`); continue }
      // not 'exact' (name + weight, or a confirmed name): still exact when it is the same full name on a wrestler on
      // record at the school now; a close spelling or a same-name profile with no school is not
      if (w.confidence !== 'exact') {
        const here = (await atSchool(sid)).has(w.wrestlerId)
        if (!here || letters(w.displayName ?? '') !== letters(stripNickname(name))) { reasons.push(`${name} (${raw}, ${m.weightClass}): only a close match on file (${w.displayName ?? 'no name'})`); continue }
      }
      if (seenWr.has(w.wrestlerId)) reasons.push(`${name} is in two bouts (${seenWr.get(w.wrestlerId)} and ${m.weightClass})`)
      seenWr.set(w.wrestlerId, String(m.weightClass))
    }
  }

  const { data: have } = await db.from('dual_meets').select('id').eq('season_id', seasonId).eq('gender', 'M').eq('meet_date', date)
    .or(`and(team1_school_id.eq.${id1},team2_school_id.eq.${id2}),and(team1_school_id.eq.${id2},team2_school_id.eq.${id1})`).limit(1)
  if (have?.length) reasons.push('a dual between these two schools is already on file for that day')
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)], seasonId }
}

export type AutoResult = { imported: boolean; reasons: string[]; bouts?: number; errors?: string[] }

/** imports the email's dual when it matches exactly; marks the email done and writes the admin log. `by`: who asked
 *  (null = on arrival). `force`: his own click, which does not need the on-arrival switch. */
export async function tryAutoImport(db: SupabaseClient, row: { email_id: string; body: string }, opts: { by?: string | null; force?: boolean } = {}): Promise<AutoResult> {
  if (!opts.force && !(await autoImportOn(db))) return { imported: false, reasons: ['automatic import is switched off'] }
  const gate = await emailGate(db, row.body)
  if (!gate.ok || gate.seasonId == null) return { imported: false, reasons: gate.reasons }
  const r = await importBoysMeets(db, { rawText: row.body, schoolOverrides: {}, wrestlerOverrides: {}, gradeChoices: {}, skipped: [], seasonId: gate.seasonId, adminEmail: opts.by ?? 'auto-import (email)' })
  const errors = r.body.errors ?? []
  if (r.status !== 200 || r.body.meetsImported !== 1) return { imported: false, reasons: [r.body.error ?? (r.body.meetsSkippedDup ? 'already on file' : `the import did not save it${errors.length ? `: ${errors.join('; ')}` : ''}`)], errors }
  const meet = parseDualMeetText(row.body)[0]
  await db.from('emailed_results').update({ status: 'done', handled_by: errors.length ? `${AUTO_BY} (${errors.length} to check: see the admin log)` : AUTO_BY, handled_at: new Date().toISOString() }).eq('email_id', row.email_id)
  try {
    await db.rpc('log_admin_activity', { p_admin_email: opts.by ?? 'auto-import (email)', p_action: 'auto_import_dual', p_entity_type: 'emailed_results', p_entity_id: row.email_id,
      p_details: { date: meet?.date, team1: meet?.team1Name, team2: meet?.team2Name, score: `${meet?.team1Score}-${meet?.team2Score}`, bouts: r.body.matchesImported, on_arrival: !opts.by, errors } })
  } catch { /* non-fatal */ }
  return { imported: true, reasons: [], bouts: r.body.matchesImported, errors }
}
