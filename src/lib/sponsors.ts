// Sponsor banners, server side (Kyle 2026-12-15): what a page's banner may show, the saved splits, uploads and counts.
// Rules + page list: src/lib/sponsorPages.ts. Tables: docs/migrations/20261215_sponsor_banners.sql.
import { randomUUID } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_LAYOUT, DEFAULT_SPLIT, DEFAULT_THANKS, LAYOUT_NONE, cleanPageLayout, cleanSplit, type Ad, type AdFeed, type LayoutSettings, type SchoolThanks, type Split, type ThanksLook } from '@/lib/sponsorPages'
import { schoolBanner } from '@/lib/schoolBanner'
import { LOOK_FONTS } from '@/lib/siteLook'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export const SPONSOR_BUCKET = 'sponsor-banners'
export const NEEDS_SPONSOR_TABLES = 'Run docs/migrations/20261215_sponsor_banners.sql first'
export const noSponsorTables = (msg: string) => /sponsor|schema cache|does not exist|bucket/i.test(msg)
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

export type BannerRow = {
  id: string; owner: 'whizzer' | 'school'; sponsor_id: string | null; school_id: number | null; side: 'M' | 'F' | 'B'; sponsor_name: string | null
  image_url: string; image_phone_url: string | null; link_url: string | null; pages: string[]; active: boolean; created_at: string; updated_at: string
}
const ad = (b: BannerRow, name: string): Ad => ({ id: b.id, name, img: b.image_url, img_phone: b.image_phone_url, link: b.link_url })
const runsOn = (b: BannerRow, page: string, g: 'M' | 'F') => b.active && (b.side === 'B' || b.side === g) && (!b.pages.length || b.pages.includes(page))

/** the split for a page: its own row, else the whole site's, else the default */
export async function splitFor(db: Db, page: string): Promise<Split> {
  const { data } = await db.from('sponsor_page_splits').select('page, seconds, slots, school_slots').in('page', [page, '*'])
  const row = (data ?? []).find(r => r.page === page) ?? (data ?? []).find(r => r.page === '*')
  return row ? cleanSplit(row) : DEFAULT_SPLIT
}

/** the thank-you bar's saved wording and font (defaults before docs/migrations/20261215_sponsor_settings.sql) */
export async function thanksLook(db: Db): Promise<ThanksLook> {
  const { data } = await db.from('sponsor_settings').select('value').eq('key', 'thanks').maybeSingle()
  const v = (data?.value ?? {}) as Partial<ThanksLook>
  return { on: v.on !== false, message: typeof v.message === 'string' && v.message.trim() ? v.message.trim().slice(0, 200) : DEFAULT_THANKS.message, font: typeof v.font === 'string' && LOOK_FONTS[v.font] ? v.font : DEFAULT_THANKS.font, schoolFont: typeof v.schoolFont === 'string' && LOOK_FONTS[v.schoolFont] ? v.schoolFont : 'Site default' }
}
/** each school's thank-you bar look: header colors and logo as its school page draws them */
export async function schoolThanks(db: Db, ids: number[], g: 'M' | 'F'): Promise<Map<number, SchoolThanks>> {
  const out = new Map<number, SchoolThanks>()
  if (!ids.length) return out
  const { data } = await db.from('schools').select('id, display_name, primary_color, secondary_color, color_tertiary, header_background, logo_url, logo_direction').in('id', ids)
  for (const r of data ?? []) {
    const c = schoolBanner(r.header_background, r.primary_color, r.secondary_color, r.color_tertiary)
    out.set(r.id as number, { name: r.display_name as string, program: `${g === 'F' ? 'Girls' : 'Boys'} Wrestling`, bg: c.bg, text: c.text, logo: (r.logo_url as string | null) ?? null, faces: r.logo_direction === 'left' || r.logo_direction === 'right' ? r.logo_direction : null })
  }
  return out
}

/** the two-banner layout as saved (sponsor_settings 'layout'): off, 15 seconds and no page placed until it is set */
export async function layoutSettings(db: Db): Promise<LayoutSettings> {
  const { data } = await db.from('sponsor_settings').select('value').eq('key', 'layout').maybeSingle()
  const v = (data?.value ?? {}) as Partial<LayoutSettings>
  const pages: LayoutSettings['pages'] = {}
  for (const [k, x] of Object.entries(v.pages ?? {})) pages[k] = cleanPageLayout(x)
  return { live: v.live === true, seconds: Math.max(3, Math.min(120, Math.round(Number(v.seconds) || DEFAULT_SPLIT.seconds))), pages }
}
/** one page type's two windows, for the banner */
export async function layoutFor(db: Db, key: string): Promise<NonNullable<AdFeed['layout']>> {
  const l = await layoutSettings(db)
  const p = l.pages[key] ?? DEFAULT_LAYOUT
  const none = LAYOUT_NONE.has(key)
  return { live: l.live, seconds: l.seconds, whizzer: none ? { ...p.whizzer, off: true } : p.whizzer, school: none ? { ...p.school, off: true } : p.school }
}

/** everything a page's banner may show: the Whizzer sponsors for it, and each school's sponsors for it */
export async function adFeed(db: Db, page: string, g: 'M' | 'F', schoolIds: number[], twoWindows = false): Promise<AdFeed> {
  const split = await splitFor(db, page)
  const [{ data: wb, error }, { data: sp }] = await Promise.all([
    db.from('sponsor_banners').select('*').eq('owner', 'whizzer').eq('active', true),
    db.from('sponsors').select('id, name, active, starts_on, ends_on'),
  ])
  if (error) return { ...split, whizzer: [], schools: [] }
  const day = today()
  const live = new Map((sp ?? []).filter(s => s.active && (!s.starts_on || s.starts_on <= day) && (!s.ends_on || s.ends_on >= day)).map(s => [s.id as string, s.name as string]))
  const whizzer = ((wb ?? []) as BannerRow[]).filter(b => b.sponsor_id && live.has(b.sponsor_id) && runsOn(b, page, g)).map(b => ad(b, live.get(b.sponsor_id!)!)).slice(0, 40)
  let schools: AdFeed['schools'] = []
  if (schoolIds.length && (twoWindows || split.school_slots > 0)) {
    const [{ data: sb }, { data: wv }] = await Promise.all([
      db.from('sponsor_banners').select('*').eq('owner', 'school').eq('active', true).in('school_id', schoolIds),
      db.from('sponsor_school_waivers').select('school_id').eq('program', g).eq('page', page).in('school_id', schoolIds),
    ])
    const waived = new Set((wv ?? []).map(w => w.school_id as number))
    const by = new Map<number, Ad[]>()
    for (const b of (sb ?? []) as BannerRow[]) {
      if (b.school_id == null || waived.has(b.school_id) || !runsOn(b, page, g)) continue
      by.set(b.school_id, [...(by.get(b.school_id) ?? []), ad(b, b.sponsor_name ?? 'Sponsor')])
    }
    // a big pool (the standings): a random 30 schools per answer, at most 12 banners each
    schools = [...by.entries()].sort(() => Math.random() - 0.5).slice(0, 30).map(([school_id, ads]) => ({ school_id, ads: ads.sort(() => Math.random() - 0.5).slice(0, 12) }))
  }
  if (!schools.length) return { ...split, whizzer, schools }
  const look = await thanksLook(db)
  if (!look.on) return { ...split, whizzer, schools }
  const th = await schoolThanks(db, schools.map(s => s.school_id), g)
  return { ...split, whizzer, schools: schools.map(s => ({ ...s, thanks: th.get(s.school_id) })), thanksLook: look }
}

/** shown / clicked, added to today's count (never fails the caller) */
export async function countBanner(db: Db, id: string, page: string, shows: number, clicks: number) {
  try { await db.rpc('sponsor_banner_count', { p_banner: id, p_page: page, p_shows: shows, p_clicks: clicks }) } catch { /* a count is never worth an error */ }
}

/** totals per banner: all time and the last 30 days */
export async function bannerTotals(db: Db, ids: string[]): Promise<Map<string, { shows: number; clicks: number; shows30: number; clicks30: number }>> {
  const out = new Map<string, { shows: number; clicks: number; shows30: number; clicks30: number }>()
  if (!ids.length) return out
  const since = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('sponsor_banner_stats').select('banner_id, day, shows, clicks').in('banner_id', ids).range(from, from + 999)
    if (error || !data?.length) break
    for (const r of data) {
      const t = out.get(r.banner_id as string) ?? { shows: 0, clicks: 0, shows30: 0, clicks30: 0 }
      t.shows += Number(r.shows); t.clicks += Number(r.clicks)
      if ((r.day as string) >= since) { t.shows30 += Number(r.shows); t.clicks30 += Number(r.clicks) }
      out.set(r.banner_id as string, t)
    }
    if (data.length < 1000) break
  }
  return out
}

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
/** a banner image → the public bucket; folder = whizzer or school-<id> */
export async function uploadBannerImage(db: Db, file: File | null, folder: string): Promise<{ url?: string; error?: string }> {
  if (!file || typeof file === 'string') return { error: 'Pick an image' }
  if (!TYPES[file.type]) return { error: 'A JPG, PNG, WebP or GIF image, please' }
  if (file.size > 2 * 1024 * 1024) return { error: 'Images up to 2 MB' }
  const path = `${folder}/${randomUUID()}.${TYPES[file.type]}`
  const { error } = await db.storage.from(SPONSOR_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return { error: noSponsorTables(error.message) ? NEEDS_SPONSOR_TABLES : error.message }
  return { url: db.storage.from(SPONSOR_BUCKET).getPublicUrl(path).data.publicUrl }
}

/** a link someone typed: http(s) only, with https:// added when it's missing */
export function cleanLink(v: unknown): string | null {
  const s = String(v ?? '').trim().slice(0, 500)
  if (!s) return null
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:' ? x.toString() : null } catch { return null }
}

/** every sponsor of a school program, for the school page's Sponsors tab (Kyle 2026-12-15: "that page will always list
 *  all of a school's sponsors"): each banner that is on, wherever it travels and whatever the school waived */
export async function schoolSponsors(db: Db, schoolId: number, g: 'M' | 'F'): Promise<Ad[]> {
  const { data, error } = await db.from('sponsor_banners').select('*').eq('owner', 'school').eq('school_id', schoolId).eq('active', true).in('side', [g, 'B']).order('sponsor_name')
  return error ? [] : ((data ?? []) as BannerRow[]).map(b => ad(b, b.sponsor_name ?? 'Sponsor'))
}
