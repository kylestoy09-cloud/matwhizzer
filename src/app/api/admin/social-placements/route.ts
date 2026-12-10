// Social Media → Daily Challenge (and 7 Things fonts): each template's placement of the Daily Challenge badge and the "Play today's" line
// (Kyle 2026-12-08). GET → { placements: { [template_key]: { placement, locked } } }; POST { template, placement, locked }.
// Admins only. Table: social_template_placements (docs/migrations/20261208_social_template_placements.sql).
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PLAIN_FONTS, SOCIAL_TEMPLATES } from '@/lib/socialTemplates'
import { LOOK_FONTS } from '@/lib/siteLook'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const missing = (m: string) => /social_template_placements/.test(m) ? 'Run docs/migrations/20261208_social_template_placements.sql first' : m
const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : null }

export async function GET() {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const { data, error } = await createSupabaseAdmin().from('social_template_placements').select('template_key, placement, locked')
  if (error) return bad(missing(error.message), 500)
  return NextResponse.json({ placements: Object.fromEntries((data ?? []).map(r => [r.template_key, { placement: r.placement, locked: r.locked }])) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const tpl = SOCIAL_TEMPLATES.find(t => t.key === b.template)
  if (!tpl) return bad('Unknown template')
  const p = b.placement ?? {}
  // the Rankings layout (Kyle 2026-12-08: "the header needs to be moved. let me move to the correct spot for the header and
  // rankings list"): how far the header block and the list are moved from the template's set layout; kept beside the
  // template's Daily Challenge placement
  if (b.rank) {
    const off = (o: { dx?: unknown; dy?: unknown } | undefined) => ({ dx: num(o?.dx, -1080, 1080) ?? 0, dy: num(o?.dy, -1080, 1080) ?? 0 })
    // scale: the list's size (Kyle 2026-12-08: "make the list a little bigger"), 1 = as set
    const scale = Math.max(0.6, Math.min(2, Number(b.rank.scale) || 1))
    const rank = { title: off(b.rank.title), rows: off(b.rank.rows), scale }
    const db = createSupabaseAdmin()
    const { data: cur, error: e1 } = await db.from('social_template_placements').select('placement, locked').eq('template_key', tpl.key).maybeSingle()
    if (e1) return bad(missing(e1.message), 500)
    const { error } = await db.from('social_template_placements').upsert({ template_key: tpl.key, placement: { ...((cur?.placement as object) ?? {}), rank }, locked: cur?.locked ?? false, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'template_key' })
    if (error) return bad(missing(error.message), 500)
    return NextResponse.json({ ok: true })
  }
  // a 7 Things template keeps only its fonts (Kyle 2026-12-08: "ability to change the fonts for the 7 things graphics"):
  // the item text, the date and the number — any of the Aesthetic Tool's fonts, '' = the site's
  if (tpl.use === 'seven') {
    const any = (v: unknown) => (v && Object.prototype.hasOwnProperty.call(LOOK_FONTS, String(v)) ? String(v) : '')
    const fonts = { text: any(p.fonts?.text), date: any(p.fonts?.date), number: any(p.fonts?.number), footer: any(p.fonts?.footer) }
    // and the "Go to matwhizzer.com for the other 6 things" line: where it sits and its size (Kyle 2026-12-08), locked
    const footer = p.footer ? { x: num(p.footer.x, 0, 1080), y: num(p.footer.y, 0, 1080), size: num(p.footer.size, 12, 80) } : null
    if (footer && Object.values(footer).some(v => v == null)) return bad('Bad placement')
    // the line's words (Kyle 2026-12-08: "let me edit the go to matwhizzer text"): two lines
    const lines = Array.isArray(p.lines) ? p.lines.slice(0, 2).map((l: unknown) => String(l ?? '').slice(0, 120)) : null
    const { error } = await createSupabaseAdmin().from('social_template_placements').upsert({ template_key: tpl.key, placement: { fonts, ...(footer ? { footer } : {}), ...(lines ? { lines } : {}) }, locked: b.locked === true, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'template_key' })
    if (error) return bad(missing(error.message), 500)
    return NextResponse.json({ ok: true })
  }
  const badge = { x: num(p.badge?.x, -400, 1080), y: num(p.badge?.y, -200, 1080), w: num(p.badge?.w, 120, 1080) }
  const footer = { x: num(p.footer?.x, 0, 1080), y: num(p.footer?.y, 0, 1080), size: num(p.footer?.size, 12, 80) }
  if (Object.values(badge).some(v => v == null) || Object.values(footer).some(v => v == null)) return bad('Bad placement')
  const font = (v: unknown) => ((PLAIN_FONTS as readonly string[]).includes(String(v)) ? String(v) : '')   // '' = the site's font
  const fonts = { question: font(p.fonts?.question), footer: font(p.fonts?.footer) }
  const { error } = await createSupabaseAdmin().from('social_template_placements').upsert({ template_key: b.template, placement: { badge, footer, fonts }, locked: b.locked === true, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'template_key' })
  if (error) return bad(missing(error.message), 500)
  return NextResponse.json({ ok: true })
}
