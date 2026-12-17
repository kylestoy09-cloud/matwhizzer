// Admin → Banners → Sponsor Banners (Kyle 2026-12-15): Mat Whizzer's sponsors, their banners and the page splits.
//   GET → { sponsors, banners (with times shown + clicks), splits, schoolBanners (count), schoolList (every school's own banners, to look at), needsMigration? }
//   POST json { action: 'sponsor', id?, name, contact, phone, email, package, notes, starts_on, ends_on, active }
//   POST json { action: 'sponsor_delete', id }                      its banners go with it
//   POST form { action: 'banner', sponsor_id, side, link, pages (comma list), file, file_phone? }   a new banner
//   POST json { action: 'banner_update', id, side?, link?, pages?, active? }
//   POST form { action: 'banner_image', id, file?, file_phone? }    swap an image
//   POST json { action: 'banner_delete', id }
//   POST json { action: 'split', page ('*' = whole site), seconds, slots, school_slots }
//   POST json { action: 'split_reset', page }                       back to the whole-site numbers
//   POST json { action: 'thanks', on, message, font, schoolFont }               the thank-you bar under a school sponsor's banner
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { thanksLook, schoolThanks, layoutSettings } from '@/lib/sponsors'
import { cleanPageLayout, isLayoutPage } from '@/lib/sponsorPages'
import { LOOK_FONTS } from '@/lib/siteLook'
import { NEEDS_SPONSOR_TABLES, bannerTotals, cleanLink, noSponsorTables, uploadBannerImage, type BannerRow } from '@/lib/sponsors'
import { cleanSplit, isSponsorPage } from '@/lib/sponsorPages'

export const dynamic = 'force-dynamic'
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const txt = (v: unknown, n = 200) => { const s = String(v ?? '').trim().slice(0, n); return s || null }
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null)
const side = (v: unknown) => (v === 'M' || v === 'F' ? v : 'B')
const pages = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => String(x).trim()).filter(isSponsorPage))]

export async function GET() {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const [sp, bn, spl, sch] = await Promise.all([
    db.from('sponsors').select('*').order('name'),
    db.from('sponsor_banners').select('*').eq('owner', 'whizzer').order('created_at'),
    db.from('sponsor_page_splits').select('page, seconds, slots, school_slots'),
    db.from('sponsor_banners').select('*').eq('owner', 'school').order('created_at', { ascending: false }),
  ])
  if (sp.error) return NextResponse.json({ sponsors: [], banners: [], splits: [], schoolBanners: 0, needsMigration: true })
  const rows = (bn.data ?? []) as BannerRow[]
  const mine = (sch.data ?? []) as BannerRow[]
  const totals = await bannerTotals(db, [...rows, ...mine].map(r => r.id))
  const zero = { shows: 0, clicks: 0, shows30: 0, clicks30: 0 }
  const ids = [...new Set(mine.map(r => r.school_id).filter((x): x is number => x != null))]
  const { data: names } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const nameOf = new Map((names ?? []).map(r => [r.id as number, r.display_name as string]))
  const schoolList = mine.map(r => ({ ...r, school: nameOf.get(r.school_id ?? -1) ?? 'School', ...(totals.get(r.id) ?? zero) }))
  // the thank-you bar's saved look, and Cedar Grove (60) as the sample school on the tab
  const [thanks, sample] = await Promise.all([thanksLook(db), schoolThanks(db, [60], 'M')])
  // Page Layout (two banners): the saved placements, and a real page of each kind for the tool to show
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const last = async (t: string, col: string) => ((await db.from(t).select('id').lte(col, col === 'created_at' ? new Date().toISOString() : today).order(col, { ascending: false }).limit(1)).data?.[0]?.id ?? null) as string | null
  const [layout, mM, mF, tM, tF, jM, wM, wF] = await Promise.all([
    layoutSettings(db), last('dual_meets', 'meet_date'), last('dual_meets_girls', 'meet_date'), last('in_season_tournaments', 'start_date'), last('in_season_tournaments_girls', 'start_date'),
    last('jamborees_girls', 'created_at').catch(() => null),
    db.from('wrestler_hammer_scores').select('wrestler_id').eq('gender', 'M').order('season', { ascending: false }).limit(1).then(r => (r.data?.[0]?.wrestler_id ?? null) as string | null),
    db.from('wrestler_hammer_scores').select('wrestler_id').eq('gender', 'F').order('season', { ascending: false }).limit(1).then(r => (r.data?.[0]?.wrestler_id ?? null) as string | null),
  ])
  const examples = { M: { meet: mM, tournament: tM, jamboree: null, wrestler: wM, school: 60 }, F: { meet: mF, tournament: tF, jamboree: jM, wrestler: wF, school: 285 } }
  return NextResponse.json({ layout, examples, thanks, thanksSample: sample.get(60) ?? null, sponsors: sp.data ?? [], banners: rows.map(r => ({ ...r, ...(totals.get(r.id) ?? zero) })), splits: spl.data ?? [], schoolBanners: mine.length, schoolList })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const who = user.email ?? null, now = new Date().toISOString()
  const fail = (m: string) => bad(noSponsorTables(m) ? NEEDS_SPONSOR_TABLES : m, 500)
  const isForm = (req.headers.get('content-type') ?? '').includes('multipart/form-data')

  if (isForm) {
    const f = await req.formData()
    const action = f.get('action')
    if (action === 'banner') {
      const sponsor_id = String(f.get('sponsor_id') ?? '')
      if (!sponsor_id) return bad('Pick the sponsor')
      const up = await uploadBannerImage(db, f.get('file') as File | null, 'whizzer')
      if (up.error) return bad(up.error)
      const phone = f.get('file_phone') as File | null
      const up2 = phone && typeof phone !== 'string' && phone.size ? await uploadBannerImage(db, phone, 'whizzer') : {}
      if (up2.error) return bad(`Phone image: ${up2.error}`)
      const { data, error } = await db.from('sponsor_banners').insert({ owner: 'whizzer', sponsor_id, side: side(f.get('side')), image_url: up.url, image_phone_url: up2.url ?? null, link_url: cleanLink(f.get('link')), pages: pages(f.get('pages')), updated_by: who }).select('id').single()
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_banner_add', entity_type: 'sponsor_banner', entity_id: data.id, details: { sponsor_id } })
      return NextResponse.json({ ok: true, id: data.id })
    }
    if (action === 'banner_image') {
      const id = String(f.get('id') ?? '')
      const patch: Record<string, unknown> = { updated_at: now, updated_by: who }
      for (const [field, col] of [['file', 'image_url'], ['file_phone', 'image_phone_url']] as const) {
        const file = f.get(field) as File | null
        if (!file || typeof file === 'string' || !file.size) continue
        const up = await uploadBannerImage(db, file, 'whizzer')
        if (up.error) return bad(up.error)
        patch[col] = up.url
      }
      if (f.get('clear_phone') === '1') patch.image_phone_url = null
      const { error } = await db.from('sponsor_banners').update(patch).eq('id', id).eq('owner', 'whizzer')
      return error ? fail(error.message) : NextResponse.json({ ok: true })
    }
    return bad('Unknown action')
  }

  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  switch (b.action) {
    case 'sponsor': {
      const name = txt(b.name, 120)
      if (!name) return bad('The sponsor needs a name')
      const starts = day(b.starts_on), ends = day(b.ends_on)
      if (starts && ends && ends < starts) return bad('The last day is before the first day')
      const row = { name, contact: txt(b.contact), phone: txt(b.phone, 40), email: txt(b.email, 200), package: txt(b.package), notes: txt(b.notes, 2000), starts_on: starts, ends_on: ends, active: b.active !== false, updated_at: now, updated_by: who }
      const r = b.id ? await db.from('sponsors').update(row).eq('id', String(b.id)).select('id').single() : await db.from('sponsors').insert(row).select('id').single()
      if (r.error) return fail(r.error.message)
      await logAdmin(db, { admin_email: who, action: b.id ? 'sponsor_save' : 'sponsor_add', entity_type: 'sponsor', entity_id: r.data.id, details: { name } })
      return NextResponse.json({ ok: true, id: r.data.id })
    }
    case 'sponsor_delete': {
      const { error } = await db.from('sponsors').delete().eq('id', String(b.id))
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_delete', entity_type: 'sponsor', entity_id: String(b.id), details: {} })
      return NextResponse.json({ ok: true })
    }
    case 'banner_update': {
      const patch: Record<string, unknown> = { updated_at: now, updated_by: who }
      if ('side' in b) patch.side = side(b.side)
      if ('link' in b) patch.link_url = cleanLink(b.link)
      if ('pages' in b) patch.pages = pages(b.pages)
      if (typeof b.active === 'boolean') patch.active = b.active
      const { error } = await db.from('sponsor_banners').update(patch).eq('id', String(b.id)).eq('owner', 'whizzer')
      return error ? fail(error.message) : NextResponse.json({ ok: true })
    }
    case 'banner_delete': {
      const { error } = await db.from('sponsor_banners').delete().eq('id', String(b.id)).eq('owner', 'whizzer')
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_banner_delete', entity_type: 'sponsor_banner', entity_id: String(b.id), details: {} })
      return NextResponse.json({ ok: true })
    }
    case 'split': {
      const page = b.page === '*' ? '*' : isSponsorPage(b.page) ? b.page : null
      if (!page) return bad('Unknown page')
      const s = cleanSplit(b as never)
      const { error } = await db.from('sponsor_page_splits').upsert({ page, ...s, updated_at: now, updated_by: who }, { onConflict: 'page' })
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_split_save', entity_type: 'sponsor_page', entity_id: page, details: s })
      return NextResponse.json({ ok: true })
    }
    case 'thanks': {
      const value = { on: b.on !== false, message: txt(b.message, 200) ?? '', font: typeof b.font === 'string' && LOOK_FONTS[b.font] ? b.font : 'Site default', schoolFont: typeof b.schoolFont === 'string' && LOOK_FONTS[b.schoolFont] ? b.schoolFont : 'Site default' }
      const { error } = await db.from('sponsor_settings').upsert({ key: 'thanks', value, updated_at: now, updated_by: who }, { onConflict: 'key' })
      if (error) return bad(/sponsor_settings|schema cache/.test(error.message) ? 'Run docs/migrations/20261215_sponsor_settings.sql first' : error.message, 500)
      await logAdmin(db, { admin_email: who, action: 'sponsor_thanks_save', entity_type: 'sponsor_setting', entity_id: 'thanks', details: value })
      return NextResponse.json({ ok: true })
    }
    case 'layout_page': {
      if (!isLayoutPage(b.page)) return bad('Unknown page')
      const cur = await layoutSettings(db)
      const value = { ...cur, pages: { ...cur.pages, [b.page]: cleanPageLayout(b.layout) } }
      const { error } = await db.from('sponsor_settings').upsert({ key: 'layout', value, updated_at: now, updated_by: who }, { onConflict: 'key' })
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_layout_page', entity_type: 'sponsor_setting', entity_id: String(b.page), details: value.pages[b.page] })
      return NextResponse.json({ ok: true })
    }
    case 'layout_set': {
      const cur = await layoutSettings(db)
      const value = { ...cur, ...(typeof b.live === 'boolean' ? { live: b.live } : {}), ...(b.seconds != null ? { seconds: Math.max(3, Math.min(120, Math.round(Number(b.seconds) || 15))) } : {}) }
      const { error } = await db.from('sponsor_settings').upsert({ key: 'layout', value, updated_at: now, updated_by: who }, { onConflict: 'key' })
      if (error) return fail(error.message)
      await logAdmin(db, { admin_email: who, action: 'sponsor_layout_set', entity_type: 'sponsor_setting', entity_id: 'layout', details: { live: value.live, seconds: value.seconds } })
      return NextResponse.json({ ok: true })
    }
    case 'split_reset': {
      if (!isSponsorPage(b.page)) return bad('Unknown page')
      const { error } = await db.from('sponsor_page_splits').delete().eq('page', b.page)
      return error ? fail(error.message) : NextResponse.json({ ok: true })
    }
  }
  return bad('Unknown action')
}
