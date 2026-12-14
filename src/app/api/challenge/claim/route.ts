// A Daily Challenge winner's prize: GET their open claims; POST { id, full_name, shirt_size, address1,
// address2, city, state, zip } to send where to mail it. Sandbox: { sandbox, asOf, player } (admin).
import { NextRequest, NextResponse } from 'next/server'
import { challengeContext } from '@/lib/challengeServer'
import { loadChallengeMessages } from '@/lib/challengeMessages'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
// Kyle 2026-12-07: small, medium, large, x large, xx large
const SIZES = ['S', 'M', 'L', 'XL', 'XXL']

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const ctx = await challengeContext({ sandbox: sp.get('sandbox'), asOf: sp.get('asOf'), player: sp.get('player') })
  if (!ctx) return NextResponse.json({ signedIn: false, claims: [] })
  const { data, error } = await ctx.db.from('daily_challenge_claims').select('*').eq('sandbox', ctx.sandbox).eq('player', ctx.player).order('week_start', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // the words on the form (set by Mat Whizzer), only fetched for someone with a prize
  const form = (data ?? []).length ? (await loadChallengeMessages(createSupabaseAdmin())).form : undefined
  return NextResponse.json({ signedIn: true, sizes: SIZES, claims: data ?? [], form: form ? { subject: form.subject, body: form.body } : undefined })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const ctx = await challengeContext(b)
  if (!ctx) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  // "No thanks" (Kyle 2026-12-07): the winner passes on the prize
  if (b.action === 'decline') {
    const { data, error } = await ctx.db.from('daily_challenge_claims').update({ declined_at: new Date().toISOString() }).eq('id', Number(b.id)).eq('player', ctx.player).eq('sandbox', ctx.sandbox).is('submitted_at', null).is('mailed_at', null).select('id').maybeSingle()
    if (error) return NextResponse.json({ error: /declined_at/.test(error.message) ? 'Not ready yet — try again later' : error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'That prize was not found' }, { status: 404 })
    return NextResponse.json({ ok: true })
  }
  // "Did it arrive?" (Kyle 2026-12-14), asked a week after the prize is marked mailed. Yes: the name, size and address
  // are erased, and only the fact that it arrived is kept. Not yet: noted for Mat Whizzer, and asked again next time.
  if (b.action === 'received' || b.action === 'not_received') {
    const patch = b.action === 'received'
      ? { received_at: new Date().toISOString(), full_name: null, shirt_size: null, address1: null, address2: null, city: null, state: null, zip: null }
      : { receipt_no_at: new Date().toISOString() }
    const { data, error } = await ctx.db.from('daily_challenge_claims').update(patch).eq('id', Number(b.id)).eq('player', ctx.player).eq('sandbox', ctx.sandbox).not('mailed_at', 'is', null).is('received_at', null).select('id').maybeSingle()
    if (error) return NextResponse.json({ error: /received_at|receipt_no_at/.test(error.message) ? 'Not ready yet — try again later' : error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'That prize was not found' }, { status: 404 })
    return NextResponse.json({ ok: true })
  }
  const f = (k: string) => String(b[k] ?? '').trim()
  // name, address, city, ZIP (Kyle 2026-12-07); a state is kept if one is sent
  if (!f('full_name') || !f('address1') || !f('city') || !f('zip')) return NextResponse.json({ error: 'Fill in your name, address, city and ZIP' }, { status: 400 })
  if (!SIZES.includes(f('shirt_size'))) return NextResponse.json({ error: 'Pick a shirt size' }, { status: 400 })
  if (!/^\d{5}(-\d{4})?$/.test(f('zip'))) return NextResponse.json({ error: 'ZIP code should be 5 digits' }, { status: 400 })
  const { data, error } = await ctx.db.from('daily_challenge_claims').update({
    full_name: f('full_name'), shirt_size: f('shirt_size'), address1: f('address1'), address2: f('address2') || null,
    city: f('city'), state: f('state') ? f('state').toUpperCase().slice(0, 2) : null, zip: f('zip'), submitted_at: new Date().toISOString(),
  }).eq('id', Number(b.id)).eq('player', ctx.player).eq('sandbox', ctx.sandbox).is('mailed_at', null).is('declined_at', null).is('submitted_at', null).select('id').maybeSingle()   // not after a waive or a send
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'That prize was not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
