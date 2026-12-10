// The signed-in fan's 7 Things List (Kyle 2026-12-09): GET → which lists they're on and how; POST { gender, on, mode,
// section } joins / changes / leaves one; POST { action: 'off-all' } leaves both (the footer's one-click link).
// Testing (src/lib/sevenThingsList.ts LIST_TESTING): only admins may join; everyone else gets allowed: false.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { LIST_SHOWN } from '@/lib/sevenThingsListFlag'
import { LIST_TESTING, listSections, myLists, setMyList, type ListMode } from '@/lib/sevenThingsList'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

async function who() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!LIST_SHOWN) return { user, allowed: false }   // off the site for everyone (src/lib/sevenThingsListFlag.ts)
  if (!user) return { user: null, allowed: !LIST_TESTING }
  return { user, allowed: !LIST_TESTING || (await isAdminUser(user.id)) }
}

export async function GET() {
  const { user, allowed } = await who()
  const sections = { M: listSections('M'), F: listSections('F') }
  if (!user || !allowed) return NextResponse.json({ signedIn: !!user, allowed, testing: LIST_TESTING, sections }, { headers })
  try {
    return NextResponse.json({ signedIn: true, allowed, testing: LIST_TESTING, sections, lists: await myLists(createSupabaseAdmin(), user.id) }, { headers })
  } catch (e) {
    return NextResponse.json({ signedIn: true, allowed, testing: LIST_TESTING, sections, error: (e as Error).message }, { headers, status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { user, allowed } = await who()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401, headers })
  const b = await req.json().catch(() => ({}))
  const db = createSupabaseAdmin()
  try {
    // leaving is always allowed
    if (b.action === 'off-all') {
      await setMyList(db, user.id, 'M', { on: false, mode: 'all', section: null })
      await setMyList(db, user.id, 'F', { on: false, mode: 'all', section: null })
      return NextResponse.json({ lists: await myLists(db, user.id) }, { headers })
    }
    const g = b.gender === 'F' ? 'F' : b.gender === 'M' ? 'M' : null
    if (!g) return NextResponse.json({ error: 'gender required' }, { status: 400, headers })
    if (b.on && !allowed) return NextResponse.json({ error: 'The 7 Things List is coming soon' }, { status: 403, headers })
    await setMyList(db, user.id, g, { on: !!b.on, mode: (b.mode as ListMode) ?? 'all', section: typeof b.section === 'string' ? b.section : null })
    return NextResponse.json({ lists: await myLists(db, user.id) }, { headers })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500, headers })
  }
}
