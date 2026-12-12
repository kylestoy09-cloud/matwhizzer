import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { programOfSide } from '@/lib/auth/coachAccess'
import { requireScorer } from '@/lib/auth/parentScorer'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { ScoreFrame } from './ScoreFrame'

export const dynamic = 'force-dynamic'

// A parent's live scoring for one program (Kyle 2026-12-11): the program's matches and the coach area's scorer, nothing
// else. A parent the head coach switched on (src/lib/auth/parentScorer.ts); a coach or admin may open it too.
export default async function ScoreLayout({ children, params }: { children: React.ReactNode; params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  const id = Number(school), program = programOfSide(side)
  if (!program || !Number.isInteger(id)) notFound()
  const s = await requireScorer(id, program)
  if (!s) {
    const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
    redirect(user ? '/score' : '/signin')
  }
  const { data: sch } = await createSupabaseAdmin().from('schools').select('display_name, logo_url, color_primary, primary_color').eq('id', id).maybeSingle()
  if (!sch) notFound()
  const color = sch.color_primary ?? sch.primary_color ?? null
  return (
    <div>
      <header className="sticky top-0 z-30 flex h-12 items-center gap-3 bg-slate-900 px-4 text-white" style={color ? { borderBottom: `3px solid ${color}` } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {sch.logo_url && <img src={sch.logo_url} alt="" className="h-8 w-8 object-contain" />}
        <div className="min-w-0 flex-1 truncate"><b>{sch.display_name}</b> <span className="text-slate-300">· {side === 'girls' ? 'Girls' : 'Boys'} · Live scoring</span></div>
        <Link href={`/${side}`} className="text-sm text-slate-300 hover:text-white">Back to the site</Link>
      </header>
      <main className="p-4">
        <ScoreFrame base={`/score/${id}/${side}`}>{children}</ScoreFrame>
      </main>
    </div>
  )
}
