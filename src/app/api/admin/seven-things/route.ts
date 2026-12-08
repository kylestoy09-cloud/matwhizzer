// 7 Things Hub (Kyle 2026-12-07). Admins only. src/lib/sevenThings.ts has the rules.
// GET  ?gender                     the draft, the published editions (newest first) and the tabs a blank edition can add
// GET  ?gender&id=<id>             one edition in full (to edit)
// GET  ?gender&preview=draft|latest|<id>  one edition as a reader sees it (a draft shows the No. it will get)
// POST { gender, action: 'start', kind, covers_date? }       start the draft (one per side)
// POST { gender, action: 'save', id, title?, covers_date?, tabs }   save the draft (or a published edition's fixes)
// POST { gender, action: 'publish', id }                       schedule it (8 AM) and number it
// POST { gender, action: 'unpublish', id }                     back to a draft, before it goes live
// POST { gender, action: 'discard', id }                       throw the draft away
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { buildReport, cleanHtml, fromYesterdayTabs, FROM_YESTERDAY, publicShape, publishTime, table, tabOptions, THINGS, type Edition, type Kind, type Pick, type Side, type Tab } from '@/lib/sevenThings'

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

async function load(g: Side, id: string): Promise<Edition | null> {
  const { data, error } = await createSupabaseAdmin().from(table(g)).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data as Edition | null
}

/** a saved tab, cleaned: 7 boxes of allowed HTML, picks as sent, the report rebuilt from the picks when completed */
function cleanTab(t: Partial<Tab>, keep: Tab | undefined): Tab {
  const things = Array.from({ length: THINGS }, (_, i) => cleanHtml(String(t.things?.[i] ?? '')))
  const picks: Pick[] = (Array.isArray(t.picks) ? t.picks : []).slice(0, 500).map(p => ({
    id: String(p.id), panel: String(p.panel).slice(0, 200), order: Number(p.order) || 0,
    headers: (p.headers ?? []).map(String).slice(0, 20), cells: (p.cells ?? []).map(x => String(x).slice(0, 300)).slice(0, 20),
  }))
  // the report stays as completed; "complete" (report: true) freezes the current picks into it
  const report = (t.report as unknown) === true ? buildReport(picks) : t.report === null ? null : keep?.report ?? null
  return { key: String(t.key ?? keep?.key), label: String(t.label ?? keep?.label ?? '').slice(0, 80), on: !!t.on, things, report_on: !!t.report_on, picks, report }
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
      const shaped = publicShape(data as Edition)
      if (shaped.issue == null) shaped.issue = await nextIssue(g)
      return NextResponse.json({ edition: shaped })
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
    return NextResponse.json({ draft, editions: eds ?? [], options, season: season.id, now: new Date().toISOString() })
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
        title: fy ? FROM_YESTERDAY : String(b.title ?? cur.title).slice(0, 120),
        updated_at: new Date().toISOString(),
      }
      // the match day (From Yesterday) / the report's day (blank): set while it's a draft
      if (typeof b.covers_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.covers_date) && cur.status === 'draft') patch.covers_date = b.covers_date
      const { data, error } = await db.from(T).update(patch).eq('id', cur.id).select('*').single()
      if (error) return bad(error.message, 500)
      return NextResponse.json({ edition: data })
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
      try { await db.rpc('log_admin_activity', { p_admin_email: by, p_action: 'publish', p_entity_type: T, p_entity_id: cur.id, p_details: { issue, publish_at: at, title: cur.title } }) } catch { /* non-fatal */ }
      return NextResponse.json({ edition: data })
    }

    if (b.action === 'unpublish') {
      if (cur.status !== 'scheduled') return bad('Not published')
      if (cur.publish_at && new Date(cur.publish_at) <= new Date()) return bad('Already live — it can still be edited and saved')
      const { data: have } = await db.from(T).select('id').eq('status', 'draft').maybeSingle()
      if (have) return bad('Another draft is open — finish or discard it first', 409)
      const { data, error } = await db.from(T).update({ status: 'draft', publish_at: null, issue: null, updated_at: new Date().toISOString() }).eq('id', cur.id).select('*').single()
      if (error) return bad(error.message, 500)
      return NextResponse.json({ edition: data })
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
