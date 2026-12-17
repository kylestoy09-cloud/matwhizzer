// In-season tournament intake (Kyle 2026-12-03: seed → results → team scores). Admin only. src/lib/tournamentIntake.ts
//   GET  ?gender&tid&codes=A,B,C        → each PDF school code's school (guess) and the tournament's teams to pick from
//   GET  ?gender&tid&draw=1             → the saved draw (for the results fit in the browser)
//   POST { gender, tid, action: 'seed', draws, codes }     → saves the draw, seeds, teams
//   POST { gender, tid, action: 'list_schools', names }    → a pasted wrestler list's school names → teams (nothing saved)
//   POST { gender, tid, action: 'results', bouts }        → saves bouts + placements (profiles made for first bouts)
//   GET  ?gender&tid&team_seeds=1 / POST { action: 'team_seeds', order: [school ids] } → a dual tournament's team ranking
//   POST { gender, tid, action: 'score' }                 → our calculation (not saved) — the preview
//   POST { gender, tid, action: 'team_scores', rows, source } → saves standings ('official' pasted, or 'calculated')
import { getSiteLook } from '@/lib/siteLookServer'
import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { PUBLIC_DATA_TAG } from '@/lib/supabase/public-cached'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { lookUpLastNames, listSchools, guessCodes, loadDraws, saveDraw, saveTeamScores, teamScoreSchools, scoreAndPost, setTeamScoreSchool, clearTeamScoreSchool, scoreTournament, teamSeeds, saveTeamSeeds, rememberListPick, holdResults, savedTeamScores, pendingResults, confirmResults, discardResults } from '@/lib/tournamentIntake'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 300
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M', tid = sp.get('tid') ?? ''
  if (!UUID.test(tid)) return NextResponse.json({ error: 'tid needed' }, { status: 400 })
  if (sp.get('pending')) return NextResponse.json({ ...(await pendingResults(g, tid)), look: (await getSiteLook()).bracket })
  if (sp.get('team_scores')) {
    const db = createSupabaseAdmin(), P = g === 'F' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants'
    const { data: parts } = await db.from(P).select('school_id, schools(display_name)').eq('in_season_tournament_id', tid).limit(2000)
    const teams = (parts ?? []).map(p => ({ id: p.school_id as number, name: ((p as { schools?: { display_name?: string } | null }).schools?.display_name ?? '') as string })).sort((a, b) => a.name.localeCompare(b.name))
    return NextResponse.json({ ...(await savedTeamScores(tid, db)), teams })
  }
  if (sp.get('draw')) return NextResponse.json(await loadDraws(g, tid))
  if (sp.get('team_seeds')) return NextResponse.json(await teamSeeds(g, tid))
  return NextResponse.json({ codes: await guessCodes(g, tid, (sp.get('codes') ?? '').split(',')) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : 'M', tid = String(b.tid ?? '')
  if (!UUID.test(tid)) return NextResponse.json({ error: 'tid needed' }, { status: 400 })
  const db = createSupabaseAdmin(), who = user.email ?? null
  // the school names on a pasted wrestler list → the tournament's teams (nothing saved)
  if (b.action === 'last_names') return NextResponse.json(await lookUpLastNames(g, tid, (Array.isArray(b.lines) ? b.lines : []).slice(0, 2000).map((l: { key?: unknown; name?: unknown; school_id?: unknown }) => ({ key: String(l.key ?? ''), name: String(l.name ?? ''), school_id: Number.isInteger(l.school_id) ? l.school_id as number : null })), db))
  if (b.action === 'list_pick') return NextResponse.json(await rememberListPick(String(b.name ?? ''), Number(b.school_id), db))
  if (b.action === 'list_schools') return NextResponse.json(await listSchools(g, tid, Array.isArray(b.names) ? b.names : [], db))
  let out: Record<string, unknown>
  if (b.action === 'seed') out = await saveDraw(g, tid, b.draws ?? [], b.codes ?? {}, who, db)
  else if (b.action === 'results') {
    // held, not saved: nothing goes on the site until the bracket is confirmed on the Bracket tab (Kyle 2026-12-13)
    out = await holdResults(g, tid, b.bouts ?? [], typeof b.file === 'string' ? b.file.slice(0, 200) : null, who, db)
  }
  else if (b.action === 'confirm_results') out = await confirmResults(g, tid, who, db)
  else if (b.action === 'discard_results') out = await discardResults(g, tid, db)
  else if (b.action === 'score') {
    const rows = await scoreTournament(g, tid, db)
    const { data: s } = rows.length ? await db.from('schools').select('id, display_name').in('id', rows.map(r => r.school_id)) : { data: [] }
    const nm = new Map((s ?? []).map(x => [x.id, x.display_name]))
    return NextResponse.json({ rows: rows.map(r => ({ ...r, school_name: nm.get(r.school_id) ?? '' })) })
  } else if (b.action === 'team_seeds') out = await saveTeamSeeds(g, tid, Array.isArray(b.order) ? b.order.map(Number) : [], db)
  else if (b.action === 'team_scores') {
    const rows = b.source === 'calculated' ? b.rows ?? [] : await teamScoreSchools(g, tid, b.rows ?? [], db)
    out = await saveTeamScores(tid, rows, b.source === 'calculated' ? 'calculated' : 'official', db)
    if (!out.error) out = { ...out, unmatched: rows.filter((r: { school_id: number | null }) => r.school_id == null).length }
  } else if (b.action === 'score_and_post') out = await scoreAndPost(g, tid, db)
  else if (b.action === 'team_score_unlink') out = await clearTeamScoreSchool(tid, String(b.name ?? ''), db)
  else if (b.action === 'team_score_school') out = await setTeamScoreSchool(tid, String(b.name ?? ''), Number(b.school_id), db)
  else return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  if (out.error) return NextResponse.json(out, { status: 500 })
  // what the public pages read is cached for five minutes: a change here shows on the next load, not after the wait
  // (Kyle 2026-12-17: confirmed Beast of the East and the page still said "No bouts recorded")
  try { revalidateTag(PUBLIC_DATA_TAG, { expire: 0 }); revalidatePath(`/tournaments/${tid}`); revalidatePath(`/tournaments/${tid}/bracket`) } catch { /* the cache runs out on its own */ }
  await logAdmin(db, { admin_email: who, action: `tournament_${b.action}`, entity_type: g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments', entity_id: tid, details: out })
  return NextResponse.json(out)
}
