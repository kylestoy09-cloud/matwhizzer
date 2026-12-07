// Daily Challenge winners (admin): each decided week's two winners and their prize claims (shirt size,
// mailing address), and marking a prize mailed. ?sandbox=1 for the sandbox's.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { playerNames, finalizeWeeks, easternDate, type Db } from '@/lib/challenge'
import { notifyWinner } from '@/lib/challengeServer'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const sandbox = req.nextUrl.searchParams.get('sandbox') === '1'
  const db = createSupabaseAdmin()
  const [{ data: weeks }, { data: claims }] = await Promise.all([
    db.from('daily_challenge_weeks').select('*').eq('sandbox', sandbox).order('week_start', { ascending: false }),
    db.from('daily_challenge_claims').select('*').eq('sandbox', sandbox).order('week_start', { ascending: false }),
  ])
  const ids = [...new Set((claims ?? []).map(c => c.user_id).filter(Boolean))] as string[]
  const names = await playerNames(db as unknown as Db, ids)
  const emails = new Map<string, string>()
  for (const id of ids) { const { data } = await db.auth.admin.getUserById(id); if (data?.user?.email) emails.set(id, data.user.email) }
  return NextResponse.json({
    weeks: weeks ?? [],
    claims: (claims ?? []).map(c => ({ ...c, name: c.player.startsWith('sandbox:') ? c.player.slice(8) : names.get(c.user_id) ?? 'Player', email: c.user_id ? emails.get(c.user_id) ?? null : null })),
  })
}

// POST { action: 'pick' } — pick the winners of every finished week not yet decided (Kyle 2026-12-07: pushed by hand on
// Monday mornings): the top player (most correct, least time) and one random player who played that week; each gets the
// "You won" notice on the site and an email. A week is decided once.
export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (b?.action !== 'pick') return NextResponse.json({ error: 'action must be pick' }, { status: 400 })
  const sandbox = b.sandbox === true
  const db = createSupabaseAdmin() as unknown as Db
  // the sandbox picks as of its own date (asOf), the real game as of today
  const asOf = sandbox && /^\d{4}-\d{2}-\d{2}$/.test(String(b.asOf ?? '')) ? String(b.asOf) : easternDate()
  const weeks = await finalizeWeeks(db, sandbox, asOf, c => notifyWinner(db, c))
  return NextResponse.json({ ok: true, decided: weeks })
}

export async function PATCH(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!Number(b?.id)) return NextResponse.json({ error: 'id is required' }, { status: 400 })
  const { error } = await createSupabaseAdmin().from('daily_challenge_claims').update({ mailed_at: b.mailed ? new Date().toISOString() : null }).eq('id', Number(b.id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
