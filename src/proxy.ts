import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { routeAdmin } from '@/lib/admin-routing'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { isCoachOrAdmin } from '@/lib/auth/coachAccess'
import { SCORER_APIS } from '@/lib/auth/parentScorer'
import { SEASON_HEADER } from '@/lib/seasons'

// The gate in front of the admin panel: every /admin page and every /api/admin route.
// Only admins (app_users.role = 'admin') get through; signing in is not enough, fans have
// accounts too. The daily crons call /api/admin with Authorization: Bearer <CRON_SECRET>.
// (Next 16 runs proxy.ts on the Node.js runtime, so the role lookup here is fine; the old
// Edge middleware couldn't do it in time.) Each admin route also checks on its own, and
// scripts/check-admin-routes.mjs fails the build if one doesn't.

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Homepage personalization: redirect based on wrestling preference cookie
  if (pathname === '/') {
    const pref = request.cookies.get('wrestling_pref')?.value
    if (pref === 'boys') return NextResponse.redirect(new URL('/boys', request.url))
    if (pref === 'girls') return NextResponse.redirect(new URL('/girls', request.url))
    return NextResponse.next()
  }

  // the coach area (2026-12-11): signed-in school accounts (and admins, to preview). Each page and /api/coach route
  // also checks the account's own school and program (src/lib/auth/coachAccess.ts).
  if (pathname.startsWith('/coach') || pathname.startsWith('/api/coach')) return coachGate(request, pathname.startsWith('/api/coach'))

  const isApi = pathname.startsWith('/api/admin')
  if (!isApi && !pathname.startsWith('/admin')) return publicPage(request)
  if (pathname === '/admin/login') return NextResponse.redirect(new URL('/signin', request.url))

  if (isApi) {
    const secret = process.env.CRON_SECRET
    if (secret && (request.headers.get('authorization') === `Bearer ${secret}` || request.headers.get('x-cron-secret') === secret)) {
      return NextResponse.next()
    }
  }

  const { response, supabase } = createSupabaseProxyClient(request)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return isApi
      ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      : NextResponse.redirect(new URL('/signin', request.url))
  }
  if (!(await isAdminUser(user.id))) {
    return isApi
      ? NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      : NextResponse.redirect(new URL('/', request.url))
  }

  return isApi ? response : routeAdmin(request, response)
}

async function coachGate(request: NextRequest, isApi: boolean) {
  const { response, supabase } = createSupabaseProxyClient(request)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return isApi ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) : NextResponse.redirect(new URL('/signin', request.url))
  // live scoring by a parent (Kyle 2026-12-11): these routes check requireScorer themselves
  if (isApi && SCORER_APIS.some(p => request.nextUrl.pathname === p)) return response
  if (!(await isCoachOrAdmin(user.id))) return isApi ? NextResponse.json({ error: 'Forbidden' }, { status: 403 }) : NextResponse.redirect(new URL('/', request.url))
  return response
}

// Public pages (season-readiness review 2026-11-30, Kyle: "put the season in the url"): the season a page shows rides in
// its address, so Vercel's network can keep each address for every visitor (next.config.ts). ?season= is handed to the
// page as a header (src/lib/get-season.ts). A season picked this session (the picker's session cookie, set only for a
// season that isn't the live one) used to be added to the address of every season page; removed 2026-12-06 (see below).
function publicPage(request: NextRequest) {
  const url = request.nextUrl
  const headers = new Headers(request.headers)
  headers.delete(SEASON_HEADER)   // only ever from the address
  const raw = url.searchParams.get('season')
  if (raw && /^\d{4}$/.test(raw)) headers.set(SEASON_HEADER, raw)
  // A page without ?season= is the live season, always (Kyle 2026-12-06: school pages kept opening on last season after a
  // past season was picked anywhere that session). The session pick no longer follows the visitor from page to page.
  return NextResponse.next({ request: { headers } })
}

function createSupabaseProxyClient(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  return { response, supabase }
}

export const config = {
  matcher: ['/', '/admin/:path*', '/api/admin/:path*', '/coach/:path*', '/api/coach/:path*',
    // public pages: the season in the address (publicPage)
    '/boys/:path*', '/girls/:path*', '/standings', '/conferences/:path*', '/groups/:path*', '/sections/:path*', '/ghost-champions', '/postseason/:path*',
    // the Aesthetic Tool's phone frames: their season picker rides in the address too (2026-12-10)
    '/mock-frame/:path*'],
}
