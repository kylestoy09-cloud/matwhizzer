// Does this account live score for a team? (parent scoring, Kyle 2026-12-11) The header shows "Live Scoring" when it
// does. An approved parent who hasn't finished Whizzer Scoring 101 (Kyle 2026-12-14) doesn't get the tab yet: the site
// shows the "take the course" pop-up instead (its words: Approval Center → Parent Requests).
//   GET → { scoring: n, needsCourse, popup?: { title, body, link_text, link_href } }.  Read from the browser; never cached.
import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { parentScoring } from '@/lib/auth/parentScorer'
import { loadTemplate } from '@/lib/approvalMessages'
import { COURSE_PATH } from '@/lib/scoreModes'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }

export async function GET() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ scoring: 0, needsCourse: false }, { headers: NO_STORE })
  const n = (await parentScoring(user.id)).length
  if (!n) return NextResponse.json({ scoring: 0, needsCourse: false }, { headers: NO_STORE })
  if (user.user_metadata?.score_course_done) return NextResponse.json({ scoring: n, needsCourse: false }, { headers: NO_STORE })
  const t = await loadTemplate(createSupabaseAdmin(), 'scoring_course')
  return NextResponse.json({ scoring: 0, needsCourse: true, popup: { title: t.subject, body: t.body, link_text: t.link?.text ?? 'Take the course', link_href: COURSE_PATH } }, { headers: NO_STORE })
}
