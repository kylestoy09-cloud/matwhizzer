// 7 Things Hub (Kyle 2026-12-07). Admins only. src/lib/sevenThings.ts has the rules.
// GET  ?gender                     the draft, the published editions (newest first) and the tabs a blank edition can add
// GET  ?gender&id=<id>             one edition in full (to edit)
// GET  ?gender&preview=draft|latest|<id>  one edition as a reader sees it (a draft shows the No. it will get)
// POST { gender, action: 'start', kind, covers_date? }       start the draft (one per side)
// POST { gender, action: 'save', id, title?, covers_date?, tabs }   save the draft (or a published edition's fixes)
// POST { gender, action: 'publish', id }                       put it live and number it
// POST { gender, action: 'unpublish', id }                     back to a draft, before it goes live
// POST { gender, action: 'discard', id }                       throw the draft away
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { SEVEN_THINGS_TAG } from '@/lib/sevenThingsPublic'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { buildTournamentReport, readSettings, writeSettings } from '@/lib/tournamentReport'
import { shownTournaments, type DayTournaments } from '@/lib/tournamentReportShared'
import { buildReport, cleanHtml, cleanPhotos, cleanTags, fromYesterdayTabs, syncTagRows, FROM_YESTERDAY, publicShape, publishTime, table, tabOptions, THINGS, type Edition, type Kind, type Pick, type Side, type Tab } from '@/lib/sevenThings'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const side = (g: unknown): Side | null => (g === 'M' || g === 'F' ? g : null)

async function admin() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return user && (await isAdminUser(user.id)) ? user : null
}

/** the No. the next published edition gets: after the newest one out (the Preseason Rankings edition is No. 1) */
async function nextIssue(g: Side): Promise<number> {
  const { data: top } = await createSupabaseAdmin().from(table(g)).select('issue').eq('status', 'scheduled').order('issue', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
  return Math.max(1, Number(top?.issue ?? 1)) + 1
}

/** an edition left the published list: the ones numbered after it move up one, so the numbers have no gap */
async function closeIssueGap(g: Side, issue: number | null) {
  if (issue == null) return
  const db = createSupabaseAdmin()
  const { data } = await db.from(table(g)).select('id, issue').eq('status', 'scheduled').gt('issue', issue).order('issue')
  for (const e of (data ?? []) as { id: string; issue: number }[]) await db.from(table(g)).update({ issue: e.issue - 1 }).eq('id', e.id)
}

async function load(g: Side, id: string): Promise<Edition | null> {
  const { data, error } = await createSupabaseAdmin().from(table(g)).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data as Edition | null
}

/** a saved tab, cleaned: 7 boxes of allowed HTML, picks as sent, the report rebuilt from the picks when completed */
function cleanTab(t: Partial<Tab>, keep: Tab | undefined): Tab {
  const things = Array.from({ length: THINGS }, (_, i) => cleanHtml(String(t.things?.[i] ?? '')))
  // the week's report marks (taken off it: weekly false; its place there: wpos) are set on the This Week's Report screen,
  // so they come from the saved line, never from the hub's copy (which may not have them yet)
  const was = new Map((keep?.picks ?? []).map(p => [p.id, p]))
  const picks: Pick[] = (Array.isArray(t.picks) ? t.picks : []).slice(0, 500).map(p => {
    const old = was.get(String(p.id))
    const weekly = old && typeof old.weekly === 'boolean' ? old.weekly : p.weekly ? true : undefined
    return {
      id: String(p.id), panel: String(p.panel).slice(0, 200), order: Number(p.order) || 0,
      headers: (p.headers ?? []).map(String).slice(0, 20), cells: (p.cells ?? []).map(x => String(x).slice(0, 300)).slice(0, 20),
      ...(p.daily === false ? { daily: false } : {}), ...(weekly !== undefined ? { weekly } : {}),
      ...(typeof old?.wpos === 'number' ? { wpos: old.wpos } : {}),
    }
  }).filter(p => p.daily !== false || p.weekly === true)
  // the report stays as completed; "complete" (report: true) freezes the current picks into it
  const report = (t.report as unknown) === true ? buildReport(picks) : t.report === null ? null : keep?.report ?? null
  // the locked #tags, one list per box, only those whose # is still in the box (Kyle 2026-12-09)
  const tags = cleanTags(t.tags !== undefined ? t.tags : keep?.tags, things)
  return { key: String(t.key ?? keep?.key), label: String(t.label ?? keep?.label ?? '').slice(0, 80), on: !!t.on, things, report_on: !!t.report_on, picks, report, tags }
}

export async function GET(req: NextRequest) {
  if (!(await admin())) return bad('Forbidden', 403)
  const p = req.nextUrl.searchParams
  const g = side(p.get('gender'))
  if (!g) return bad('gender must be M or F')
  const db = createSupabaseAdmin()
  try {
    const prev = p.get('preview')
    if (prev) {
      const q = db.from(table(g)).select('*')
      const { data, error } = prev === 'draft' ? await q.eq('status', 'draft').maybeSingle() : prev === 'latest'
        ? await q.order('status').order('publish_at', { ascending: false, nullsFirst: true }).limit(1).maybeSingle()   // the draft, else the newest published
        : await q.eq('id', prev).maybeSingle()
      if (error) return bad(error.message, 500)
      if (!data) return NextResponse.json({ edition: null })
      const shaped = publicShape(data as Edition, g)
      if (shaped.issue == null) shaped.issue = await nextIssue(g)
      // its match day's Tournament Report, as it will go out: in when he turned it on, or — a From Yesterday draft he
      // hasn't chosen for — as publishing will set it (on)
      let tournaments: DayTournaments | null = null
      const e = data as Edition
      if (e.covers_date) {
        const settings = await readSettings(db, g, e.covers_date)
        if (settings.on === true || (settings.on === null && e.status === 'draft' && e.kind === 'from_yesterday')) {
          const rep = await buildTournamentReport(db, g, (await getWorkingSeason(g)).label, e.covers_date)
          if (shownTournaments(rep, settings).length) { tournaments = { data: rep, settings }; shaped.tournaments = true }
        }
      }
      return NextResponse.json({ edition: shaped, tournaments })
    }
    if (p.get('id')) {
      const e = await load(g, p.get('id')!)
      return e ? NextResponse.json({ edition: e }) : bad('No such edition', 404)
    }
    const season = await getWorkingSeason(g)
    const [{ data: draft, error: e1 }, { data: eds, error: e2 }, options] = await Promise.all([
      db.from(table(g)).select('*').eq('status', 'draft').maybeSingle(),
      db.from(table(g)).select('id, kind, title, covers_date, publish_at, issue, status').eq('status', 'scheduled').order('publish_at', { ascending: false }).limit(60),
      tabOptions(db, g, season.id),
    ])
    if (e1 || e2) return bad((e1 ?? e2)!.message, 500)
    // the match days (Kyle 2026-12-16: "im getting confused on what days matches are included since im late on reports"):
    // every day of the season through today with a dual or a tournament on file, so the hub can show which have an edition
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
    const counts = new Map<string, { duals: number; tournaments: number }>()
    const at = (d: string) => { if (!counts.has(d)) counts.set(d, { duals: 0, tournaments: 0 }); return counts.get(d)! }
    for (let from = 0; ; from += 1000) {
      const q = db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select(g === 'F' ? 'meet_date, meet_kind' : 'meet_date').eq('season_id', season.id).lte('meet_date', today).order('id').range(from, from + 999)
      const { data, error } = await q
      if (error) return bad(error.message, 500)
      for (const m of (data ?? []) as unknown as { meet_date: string | null; meet_kind?: string | null }[]) if (m.meet_date && (g !== 'F' || !m.meet_kind || m.meet_kind === 'dual')) at(m.meet_date).duals++
      if (!data || data.length < 1000) break
    }
    const { data: tours } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('start_date, end_date').eq('season', season.label).lte('start_date', today).limit(2000)
    for (const t of (tours ?? []) as { start_date: string | null; end_date: string | null }[]) {
      if (!t.start_date) continue
      const end = t.end_date && t.end_date >= t.start_date ? (t.end_date > today ? today : t.end_date) : t.start_date
      for (let d = t.start_date, n = 0; d <= end && n < 7; d = new Date(Date.parse(`${d}T12:00:00Z`) + 864e5).toISOString().slice(0, 10), n++) at(d).tournaments++
    }
    const days = [...counts].map(([date, c]) => ({ date, ...c })).sort((a, b) => b.date.localeCompare(a.date))
    return NextResponse.json({ draft, editions: eds ?? [], options, season: season.id, days, now: new Date().toISOString() })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}

export async function POST(req: NextRequest) {
  const user = await admin()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = side(b.gender)
  if (!g) return bad('gender must be M or F')
  const db = createSupabaseAdmin()
  const T = table(g)
  const by = user.email ?? ''
  try {
    if (b.action === 'start') {
      const kind: Kind = b.kind === 'custom' ? 'custom' : 'from_yesterday'
      const { data: have } = await db.from(T).select('id, kind').eq('status', 'draft').maybeSingle()
      if (have) return bad(`A ${have.kind === 'custom' ? 'blank' : 'From Yesterday'} draft is open — finish or discard it first`, 409)
      const season = await getWorkingSeason(g)
      const covers = typeof b.covers_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.covers_date) ? b.covers_date : null
      const { data, error } = await db.from(T).insert({
        season_id: season.id, kind, title: kind === 'from_yesterday' ? FROM_YESTERDAY : '', covers_date: covers,
        tabs: kind === 'from_yesterday' ? fromYesterdayTabs(g) : [], created_by: by,
      }).select('*').single()
      if (error) return bad(error.message, 500)
      return NextResponse.json({ edition: data })
    }
    const cur = b.id ? await load(g, String(b.id)) : null
    if (!cur) return bad('No such edition', 404)

    if (b.action === 'save') {
      const tabs = (Array.isArray(b.tabs) ? b.tabs : cur.tabs).slice(0, 60).map((t: Partial<Tab>) => cleanTab(t, cur.tabs.find(x => x.key === t.key)))
      // From Yesterday is standard: its title, and every tab's report on
      const fy = cur.kind === 'from_yesterday'
      const patch: Record<string, unknown> = {
        tabs: fy ? tabs.map((t: Tab) => ({ ...t, report_on: true })) : tabs,
        // From Yesterday's title can be changed (Kyle 2026-12-16: "let me edit from yesterday as a title in case i am ever
        // late"); left blank it is From Yesterday
        title: fy ? (String(b.title ?? cur.title).trim().slice(0, 120) || FROM_YESTERDAY) : String(b.title ?? cur.title).slice(0, 120),
        updated_at: new Date().toISOString(),
      }
      // the match day (From Yesterday) / the report's day (blank): set while it's a draft
      if (typeof b.covers_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.covers_date) && cur.status === 'draft') patch.covers_date = b.covers_date
      // the author line (Kyle 2026-12-10): blank = K. Stoy
      if (typeof b.author === 'string') patch.author = b.author.trim().slice(0, 60) || null
      // the article's pictures (Kyle 2026-12-18): the whole list as sent; a save that doesn't send it keeps what's there
      if (Array.isArray(b.photos)) patch.photos = cleanPhotos(b.photos)
      let { data, error } = await db.from(T).update(patch).eq('id', cur.id).select('*').single()
      // before docs/migrations/20261218_seven_things_photos.sql is run there is no photos column: save the rest
      if (error && 'photos' in patch && /photos/.test(error.message)) {
        delete patch.photos
        ;({ data, error } = await db.from(T).update(patch).eq('id', cur.id).select('*').single())
      }
      // before docs/migrations/20261210_seven_things_author.sql is run there is no author column: save the rest
      if (error && 'author' in patch && /author/.test(error.message)) {
        delete patch.author
        ;({ data, error } = await db.from(T).update(patch).eq('id', cur.id).select('*').single())
      }
      if (error) return bad(error.message, 500)
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })   // the home page and Insight show it on the next load
      // the tag rows profiles read; the tags themselves are already saved in the tabs
      const tagRows = await syncTagRows(db, g, data as Edition).catch(e => `error: ${e instanceof Error ? e.message : String(e)}`)
      return NextResponse.json({ edition: data, tag_rows: tagRows })
    }

    if (b.action === 'publish') {
      if (cur.status !== 'draft') return bad('Already published')
      if (cur.kind === 'from_yesterday' && !cur.covers_date) return bad('Pick the match day first')
      if (cur.kind === 'custom' && !cur.title.trim()) return bad('Give it a title first')
      if (!cur.tabs.some(t => t.on)) return bad('Turn on at least one tab')
      const issue = await nextIssue(g)
      const at = publishTime(cur.kind, cur.covers_date).toISOString()
      const { data, error } = await db.from(T).update({ status: 'scheduled', publish_at: at, issue, published_by: by, updated_at: new Date().toISOString() }).eq('id', cur.id).select('*').single()
      if (error) return bad(error.message, 500)
      // the match day's Tournament Report goes out inside a From Yesterday edition (Kyle 2026-12-16) unless he left it out;
      // saved as on even with no results yet, so a tournament imported later joins the edition
      if (cur.kind === 'from_yesterday' && cur.covers_date) {
        const tr = await readSettings(db, g, cur.covers_date)
        if (tr.on === null) await writeSettings(db, g, cur.covers_date, { ...tr, on: true }, by).catch(() => null)
      }
      // the Season dashboard's task for this match day is done (src/lib/scheduleTasks.ts)
      if (cur.kind === 'from_yesterday' && cur.covers_date) await db.from('admin_tasks').update({ completed_at: new Date().toISOString(), completed_by: by }).eq('gender', g).eq('process_key', `seven_things:${cur.covers_date}`).is('completed_at', null)
      try { await db.rpc('log_admin_activity', { p_admin_email: by, p_action: 'publish', p_entity_type: T, p_entity_id: cur.id, p_details: { issue, publish_at: at, title: cur.title } }) } catch { /* non-fatal */ }
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })   // the home page and Insight show it on the next load
      return NextResponse.json({ edition: data })
    }

    if (b.action === 'unpublish') {
      if (cur.status !== 'scheduled') return bad('Not published')
      // a live one can be taken down too (Kyle 2026-12-16: "i posted by accident"): off the site, back to the draft; the
      // editions after it move up a number
      const wasLive = !!cur.publish_at && new Date(cur.publish_at) <= new Date()
      const { data: have } = await db.from(T).select('id').eq('status', 'draft').maybeSingle()
      if (have) return bad('Another draft is open — finish or discard it first', 409)
      const { data, error } = await db.from(T).update({ status: 'draft', publish_at: null, issue: null, updated_at: new Date().toISOString() }).eq('id', cur.id).select('*').single()
      if (error) return bad(error.message, 500)
      await closeIssueGap(g, cur.issue)
      if (wasLive) { try { await db.rpc('log_admin_activity', { p_admin_email: by, p_action: 'take_down', p_entity_type: T, p_entity_id: cur.id, p_details: { issue: cur.issue, title: cur.title, covers_date: cur.covers_date } }) } catch { /* non-fatal */ } }
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })   // the home page and Insight show it on the next load
      return NextResponse.json({ edition: data })
    }

    // one line's W box, saved now (Kyle 2026-12-08: This Week's Report in the hub, "saved immediately upon clicking or
    // unclicking a box"): on every tab of this edition that has the line; a line with neither box left goes
    if (b.action === 'weekly') {
      const pid = String(b.pick ?? ''), on = b.on === true
      if (!pid) return bad('pick is required')
      let hit = 0
      const tabs = cur.tabs.map(t => ({ ...t, picks: t.picks.flatMap(p => {
        if (p.id !== pid) return [p]
        hit++
        if (!on && p.daily === false) return []
        // a Daily Report line is on the week's report unless taken off (Kyle 2026-12-10); a weekly-only line keeps weekly: true
        const { weekly: _w, ...rest } = p
        return [on ? (p.daily === false ? { ...rest, weekly: true } : rest) : { ...rest, weekly: false }]
      }) }))
      if (!hit) return bad('That line is no longer in the edition', 404)
      const { data, error } = await db.from(T).update({ tabs, updated_at: new Date().toISOString() }).eq('id', cur.id).select('*').single()
      if (error) return bad(error.message, 500)
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })   // This Week's Report on the site follows
      return NextResponse.json({ edition: data })
    }
    // the week's report in Kyle's order (2026-12-10: "give me the ability to change order"): { positions: { pickId: n } }
    if (b.action === 'weekly_order') {
      const pos = (b.positions ?? {}) as Record<string, unknown>
      const tabs = cur.tabs.map(t => ({ ...t, picks: t.picks.map(p => (typeof pos[p.id] === 'number' ? { ...p, wpos: Math.max(0, Math.floor(pos[p.id] as number)) } : p)) }))
      const { error } = await db.from(T).update({ tabs, updated_at: new Date().toISOString() }).eq('id', cur.id)
      if (error) return bad(error.message, 500)
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })
      return NextResponse.json({ ok: true })
    }
    // delete a published edition (Kyle 2026-12-16: "i need to be able to delete an article too, i posted by accident"): off the
    // site and gone from the hub; the whole edition is kept in the admin log, and the editions after it move up a number
    if (b.action === 'delete') {
      if (cur.status !== 'scheduled') return bad('Only a published edition is deleted here: a draft is discarded')
      const { error: logErr } = await db.rpc('log_admin_activity', { p_admin_email: by, p_action: 'delete', p_entity_type: T, p_entity_id: cur.id, p_details: { edition: cur } })
      if (logErr) return bad(`Not deleted: the copy for the admin log could not be saved (${logErr.message})`, 500)
      await syncTagRows(db, g, { id: cur.id, tabs: [] }).catch(() => null)
      const { error } = await db.from(T).delete().eq('id', cur.id).eq('status', 'scheduled')
      if (error) return bad(error.message, 500)
      await closeIssueGap(g, cur.issue)
      // its match day's task on the Season dashboard is open again
      if (cur.kind === 'from_yesterday' && cur.covers_date) await db.from('admin_tasks').update({ completed_at: null, completed_by: null }).eq('gender', g).eq('process_key', `seven_things:${cur.covers_date}`)
      revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })
      return NextResponse.json({ ok: true })
    }
    if (b.action === 'discard') {
      if (cur.status !== 'draft') return bad('Only a draft can be thrown away')
      const { error } = await db.from(T).delete().eq('id', cur.id).eq('status', 'draft')
      if (error) return bad(error.message, 500)
      return NextResponse.json({ ok: true })
    }
    return bad('Unknown action')
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}
