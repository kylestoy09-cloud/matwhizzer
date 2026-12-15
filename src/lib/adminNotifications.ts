// Admin notifications (Kyle 2026-12-13: "we should get notified as admin… anytime these things happen that require
// notifications, the update goes there"). One list per side: everything waiting on Mat Whizzer for that side, read
// live from where each thing is kept, so an item leaves the list the moment it is handled. The count rides on the
// bell under the wrench in the admin panel (AdminIconRail). A thing with no side (an athletic director's account
// request, an email we couldn't read, a prize to mail) shows on both.
// TO ADD A NOTIFICATION: add a block below that pushes { kind, title, detail, at, href }.
import type { SupabaseClient } from '@supabase/supabase-js'
import { KIND_LABEL, type RequestKind } from '@/lib/schoolRequests'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type AdminNote = { kind: string; title: string; detail: string | null; at: string | null; href: string }

export async function adminNotifications(g: 'M' | 'F', db: Db): Promise<AdminNote[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const out: AdminNote[] = []
  // a table that isn't there yet (a migration not run) just adds nothing
  const rows = async <T,>(q: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> => { try { const r = await q; return r.error ? [] : r.data ?? [] } catch { return [] } }

  const [score, owners, change, acct, uploads, duals, mail, prizes] = await Promise.all([
    rows<{ user_id: string; school_id: number; score_requested_at: string }>(db.from('school_team_members').select('user_id, school_id, score_requested_at').eq('program', g).eq('can_score', false).not('score_requested_at', 'is', null)),
    rows<{ school_id: number; program: string; active: boolean | null }>(db.from('school_access').select('school_id, program, active').eq('access', 'owner')),
    rows<{ school_id: number; kind: RequestKind; action: string; note: string | null; created_at: string; proposed: Record<string, string> | null }>(db.from('school_change_requests').select('school_id, kind, action, note, created_at, proposed').eq('status', 'open').eq('program', g)),
    rows<{ name: string; role: string; program: string | null; school_id: number | null; org_name: string | null; created_at: string }>(db.from('account_requests').select('name, role, program, school_id, org_name, created_at').eq('status', 'open')),
    rows<{ school_id: number; file_name: string; seasons: string | null; created_at: string }>(db.from('school_uploads').select('school_id, file_name, seasons, created_at').eq('status', 'new').eq('program', g)),
    rows<{ away_school_id: number | null; home_school_id: number | null; meet_date: string | null; submitted_at: string }>(db.from('live_duals').select('away_school_id, home_school_id, meet_date, submitted_at').eq('by_parent', true).eq('status', 'live').eq('gender', g).not('submitted_at', 'is', null)),
    rows<{ kind: string; gender: string | null; subject: string | null; team1: string | null; team2: string | null; received_at: string }>(db.from('emailed_results').select('kind, gender, subject, team1, team2, received_at').eq('status', 'new')),
    rows<{ week_start: string; full_name: string | null; submitted_at: string }>(db.from('daily_challenge_claims').select('week_start, full_name, submitted_at').eq('sandbox', false).not('submitted_at', 'is', null).is('mailed_at', null)),
  ])

  const ids = [...new Set([...score.map(r => r.school_id), ...change.map(r => r.school_id), ...acct.map(r => r.school_id), ...uploads.map(r => r.school_id), ...duals.flatMap(d => [d.away_school_id, d.home_school_id])].filter((x): x is number => x != null))]
  const [sch, sn] = await Promise.all([
    ids.length ? rows<{ id: number; display_name: string }>(db.from('schools').select('id, display_name').in('id', ids)) : Promise.resolve([]),
    ids.length ? rows<{ school_id: number; display_name: string; season_id: number }>(db.from('school_season_names').select('school_id, display_name, season_id').eq('gender', g).in('school_id', ids).order('season_id')) : Promise.resolve([]),
  ])
  const name = new Map(sch.map(s => [s.id, s.display_name]))
  for (const r of sn) name.set(r.school_id, r.display_name)   // the newest season's name ("Dover/Roxbury")
  const S = (id: number | null) => (id == null ? 'a school' : name.get(id) ?? `School ${id}`)
  const team = side === 'girls' ? 'girls' : 'boys'

  // a parent asking to live score where the program has no head coach account (with one, the coach decides)
  const coached = new Set(owners.filter(a => a.active !== false && a.program === g).map(a => a.school_id))
  const who = new Map((score.length ? await rows<{ id: string; username: string | null }>(db.from('users').select('id, username').in('id', [...new Set(score.map(r => r.user_id))])) : []).map(u => [u.id, u.username]))
  for (const r of score) if (!coached.has(r.school_id)) out.push({ kind: 'Scoring request', title: `${who.get(r.user_id) ?? 'A user'} asks to live score for ${S(r.school_id)} ${team}`, detail: 'No head coach account at this program yet, so it is ours to approve.', at: r.score_requested_at, href: '/admin/school-requests?tab=parents' })

  for (const r of change) out.push({
    kind: 'School request',
    title: r.kind === 'schedule' && r.action === 'change' ? `${S(r.school_id)} ${team} asks us to add a tournament${r.proposed?.tournament ? `: ${r.proposed.tournament}` : ''}`
      : r.action === 'dispute' ? `${S(r.school_id)} ${team} disputes ${r.kind === 'schedule' ? r.proposed?.event ?? 'a schedule event' : `the ${(KIND_LABEL[r.kind] ?? r.kind).toLowerCase()}`}`
      : r.action === 'confirm' ? `${S(r.school_id)} ${team} confirmed the ${(KIND_LABEL[r.kind] ?? r.kind).toLowerCase()}`
      : `${S(r.school_id)} ${team} asks for a new logo / colors`,
    detail: r.note, at: r.created_at, href: '/admin/school-requests',
  })

  const ROLE: Record<string, string> = { head_coach: 'head coach', ad: 'athletic director', assistant: 'assistant coach', youth: 'youth / club program' }
  for (const r of acct) if (r.program == null || r.program === 'MF' || r.program === g) out.push({ kind: 'Account request', title: `${r.name} (${ROLE[r.role] ?? r.role}) asks for a login: ${r.school_id ? S(r.school_id) : r.org_name ?? 'no school given'}`, detail: null, at: r.created_at, href: '/admin/school-requests?tab=access' })

  for (const r of uploads) out.push({ kind: 'School upload', title: `${S(r.school_id)} ${team} sent a file: ${r.file_name}`, detail: r.seasons ? `Covers ${r.seasons}` : null, at: r.created_at, href: '/admin/school-requests' })

  // parent duals are confirmed on the Dual Result Import (Kyle 2026-12-14): link to that day's task, else the newest one
  const { data: importTasks } = await db.from('admin_tasks').select('id, dashboard, process_key').eq('gender', g).like('process_key', 'dual_import:%').order('process_key', { ascending: false }).limit(60)
  const importHref = (date: string | null) => { const t = (importTasks ?? []).find(x => x.process_key === `dual_import:${date}`) ?? importTasks?.[0]; return t ? `/admin/${g === 'F' ? 'girls' : 'boys'}/${t.dashboard}?task=${t.id}` : `/admin/${g === 'F' ? 'girls' : 'boys'}` }
  for (const d of duals) out.push({ kind: 'Parent-scored dual', title: `${S(d.away_school_id)} at ${S(d.home_school_id)}${d.meet_date ? ` (${d.meet_date})` : ''} was scored by a parent and sent in`, detail: 'Approve it on the Dual Result Import to post the result, or reject it.', at: d.submitted_at, href: importHref(d.meet_date) })

  // a parent's dual that doesn't match the official result that came in (src/lib/parentDualCheck.ts)
  const dis = await rows<{ dual_meet_id: string; what: string; live_value: string | null; import_value: string | null; posted: boolean; created_at: string }>(db.from('dual_import_disagreements').select('dual_meet_id, what, live_value, import_value, posted, created_at').eq('gender', g).not('card_id', 'is', null).is('resolved_at', null))
  for (const x of dis) out.push({ kind: 'Parent dual differs', title: `A parent-scored dual doesn’t match the official result: ${x.what}`, detail: `Parent: ${x.live_value ?? '—'} · Official: ${x.import_value ?? '—'}${x.posted ? ' (the official one is on the site)' : ' (not posted)'}`, at: x.created_at, href: importHref(null) })

  // a top-14 wrestler on his team left on the B team by the one-a-school rule (src/lib/lineupPlace.ts; Kyle 2026-12-14)
  const bteam = await rows<{ wrestler_id: string; school_id: number | null; weight_class: string | null; hammer_score: number; last_calculated_at: string }>(db.from('wrestler_hammer_scores').select('wrestler_id, school_id, weight_class, hammer_score, last_calculated_at').eq('gender', g).eq('lineup->>alert', 'true').order('last_calculated_at', { ascending: false }).order('hammer_score', { ascending: false }).limit(60))
  if (bteam.length) {
    const newest = bteam[0].last_calculated_at.slice(0, 10), cur = bteam.filter(b => b.last_calculated_at.slice(0, 10) === newest)
    const people = await rows<{ id: string; first_name: string | null; last_name: string | null }>(db.from('wrestlers').select('id, first_name, last_name').in('id', cur.map(b => b.wrestler_id)))
    const sch = await rows<{ id: number; display_name: string }>(db.from('schools').select('id, display_name').in('id', cur.map(b => b.school_id).filter((x): x is number => x != null)))
    const pn = new Map(people.map(w => [w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()])), sn = new Map(sch.map(x => [x.id, x.display_name]))
    for (const b of cur) out.push({ kind: 'Top 14 on B team', title: `${pn.get(b.wrestler_id) ?? 'A wrestler'} (${sn.get(b.school_id ?? -1) ?? '—'}, ${b.weight_class}) is top 14 on the team but has no open weight`, detail: `WRR ${Number(b.hammer_score).toFixed(1)}: second at ${b.weight_class} and at the two weights either side. Left off the boards until placed by hand.`, at: b.last_calculated_at, href: `/admin/${side}/rankings-hub` })
  }

  for (const m of mail) {
    if (m.kind === 'dual' && (m.gender == null || m.gender === g)) out.push({ kind: 'Emailed result', title: `Dual result by email: ${m.team1 ?? '?'} vs ${m.team2 ?? '?'}`, detail: m.subject, at: m.received_at, href: `/admin/${side}/import` })
    else if (m.kind !== 'dual') out.push({ kind: 'Emailed result', title: 'An email came in that isn’t a dual result', detail: m.subject, at: m.received_at, href: `/admin/${side}/import` })
  }

  // a winner who says the prize hasn't arrived a week after it was mailed (Kyle 2026-12-14)
  const late = await rows<{ week_start: string; full_name: string | null; receipt_no_at: string }>(db.from('daily_challenge_claims').select('week_start, full_name, receipt_no_at').eq('sandbox', false).not('receipt_no_at', 'is', null).is('received_at', null).not('address1', 'is', null))
  for (const p of late) out.push({ kind: 'Prize not received', title: `Daily Challenge winner says the prize hasn’t arrived: ${p.full_name ?? 'winner'} (week of ${p.week_start})`, detail: null, at: p.receipt_no_at, href: `/admin/${side}/content/daily-challenge` })
  for (const p of prizes) out.push({ kind: 'Prize to mail', title: `Daily Challenge winner sent an address: ${p.full_name ?? 'winner'} (week of ${p.week_start})`, detail: null, at: p.submitted_at, href: `/admin/${side}/content/daily-challenge` })

  // a scorer's Help note from the score tool (Kyle 2026-12-14), until it's resolved on the Help Desk
  for (const t of await rows<{ description: string; submitted_by_name: string | null; submitted_by_email: string; created_at: string }>(db.from('help_desk_tickets').select('description, submitted_by_name, submitted_by_email, created_at').eq('status', 'open').like('description', '[Score tool]%')))
    out.push({ kind: 'Score tool help', title: `${t.submitted_by_name ?? t.submitted_by_email} needs help with the score tool`, detail: t.description.replace('[Score tool] ', '').slice(0, 300), at: t.created_at, href: '/admin/help-desk' })

  // a coach's note from the school area's Help page (Kyle 2026-12-15; it is also emailed to info@matwhizzer.com)
  for (const t of await rows<{ description: string; submitted_by_name: string | null; submitted_by_email: string; created_at: string }>(db.from('help_desk_tickets').select('description, submitted_by_name, submitted_by_email, created_at').eq('status', 'open').like('description', '[School area]%')))
    out.push({ kind: 'School Profile help', title: `${t.submitted_by_name ?? t.submitted_by_email} sent a note from their School Profile`, detail: t.description.replace('[School area] ', '').slice(0, 300), at: t.created_at, href: '/admin/help-desk' })

  // New Wrestler in a live-scored dual (Kyle 2026-12-15: "we'll add off the official results"): listed once the dual is
  // final, until its official bout has a wrestler on that side (edit the bout on the dual's page)
  const fresh = await rows<{ card_id: string; weight: number; away_new_name: string | null; home_new_name: string | null }>(db.from('live_bouts').select('card_id, weight, away_new_name, home_new_name').or('away_new_name.not.is.null,home_new_name.not.is.null').limit(500))
  if (fresh.length) {
    const duals = await rows<{ card_id: string; dual_meet_id: string | null; meet_date: string; finalized_at: string | null }>(db.from('live_duals').select('card_id, dual_meet_id, meet_date, finalized_at').in('card_id', [...new Set(fresh.map(f => f.card_id))]).eq('gender', g).eq('status', 'final').not('dual_meet_id', 'is', null))
    const byCard = new Map(duals.map(d => [d.card_id, d]))
    const official = duals.length ? await rows<{ dual_meet_id: string; weight_class: number; wrestler_a_id: string | null; wrestler_b_id: string | null }>(db.from(g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches').select('dual_meet_id, weight_class, wrestler_a_id, wrestler_b_id').in('dual_meet_id', duals.map(d => d.dual_meet_id as string))) : []
    for (const f of fresh) {
      const d = byCard.get(f.card_id)
      if (!d) continue
      const o = official.find(x => x.dual_meet_id === d.dual_meet_id && Number(x.weight_class) === Number(f.weight))
      // official bout: wrestler_a = home, wrestler_b = away
      const open = [f.home_new_name && o && !o.wrestler_a_id ? f.home_new_name : null, f.away_new_name && o && !o.wrestler_b_id ? f.away_new_name : null].filter(Boolean)
      for (const name of open) out.push({ kind: 'New wrestler to add', title: `Live-scored dual ${d.meet_date}: ${f.weight} lb has a New Wrestler${name !== 'New Wrestler' ? ` (typed: ${name})` : ''}`, detail: 'Add the wrestler from the official results, then set them on this bout.', at: d.finalized_at, href: `/meets/${d.dual_meet_id}` })
    }
  }

  return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}
