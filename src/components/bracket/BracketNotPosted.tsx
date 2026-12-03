// A district / region / state weight page for a season whose bracket isn't on file yet (the season turned over, the
// postseason is months away). The page keeps its header, weight tabs and the weight's history instead of a 404: the
// parent pages link every weight of the live season (boys 2026-27 went live 2026-12-02).
import Link from 'next/link'

export function BracketNotPosted({ back, backLabel, header, nav, seasonLabel, children }: {
  back: string; backLabel: string; header: React.ReactNode; nav: React.ReactNode; seasonLabel: string | undefined; children?: React.ReactNode
}) {
  return (
    <div className="max-w-fit mx-auto px-4 py-8">
      <Link href={back} className="inline-flex items-center text-sm text-slate-500 hover:text-slate-800 mb-6 transition-colors">
        ← {backLabel}
      </Link>
      {header}
      {nav}
      <p className="mb-4 text-sm text-slate-600 border border-slate-300 bg-slate-50 px-3 py-2">
        {seasonLabel ? `The ${seasonLabel}` : 'This season’s'} bracket isn’t posted yet.
      </p>
      {children}
    </div>
  )
}
