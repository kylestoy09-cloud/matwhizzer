'use client'
// "Have you added info@matwhizzer.com as a MEDIA CONTACT on TrackWrestling yet?" (Kyle 2026-12-15): a pop-up for
// accounts with school access, once a day until Yes or 10 asks. After a Yes, if the program wrestles and no results
// reach us, the next one says so. Rules + storage: src/app/api/school-access/media-ask/route.ts. Signed out, nothing is
// fetched. Wording here is a first draft.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'

export const MEDIA_HOW_TO = 'https://support.trackwrestling.com/en/article/42e91e-adding-media-contacts-and-sending-results'

export function MediaContactAsk() {
  const [m, setM] = useState<{ show: 'ask' | 'missing'; schools: string[] } | null>(null)
  const path = usePathname()
  useEffect(() => {
    let live = true
    createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session || !live) return
      fetch('/api/school-access/media-ask', { cache: 'no-store' }).then(r => r.json()).then(d => { if (live && d.show) setM({ show: d.show, schools: d.schools ?? [] }) }).catch(() => {})
    })
    return () => { live = false }
  }, [path])
  if (!m) return null
  const answer = (a: 'yes' | 'no') => { fetch('/api/school-access/media-ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answer: a }) }).catch(() => {}); setM(null) }
  return <MediaContactBox show={m.show} schools={m.schools} onAnswer={answer} />
}

/** the pop-up itself (the Aesthetic Tool shows it too). Kyle 2026-12-15: the first version "looks gross" and the
 *  follow-up was "aggressive" ("don't say you told us you did something but didn't"): a short question, the address on its
 *  own line, the how-to link, and two equal buttons. */
export function MediaContactBox({ show, schools, onAnswer, inline }: { show: 'ask' | 'missing'; schools: string[]; onAnswer: (a: 'yes' | 'no') => void; inline?: boolean }) {
  const who = schools.length ? schools.join(' and ') : null
  const card = (
    <div className="w-full max-w-sm overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10">
      <div className="h-1.5 bg-amber-400" />
      <div className="px-6 pb-5 pt-5 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">TrackWrestling{who ? ` · ${who}` : ''}</p>
        {show === 'ask' ? (<>
          <h2 className="mt-2 text-xl font-bold leading-snug text-slate-900">Is Mat Whizzer one of your media contacts?</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">Add us on TrackWrestling and your results reach Mat Whizzer after every match.</p>
        </>) : (<>
          <h2 className="mt-2 text-xl font-bold leading-snug text-slate-900">We didn’t receive your latest results from Track</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">Are you sure we’re listed as a media contact?</p>
        </>)}
        <p className="mx-auto mt-4 w-fit rounded-md bg-slate-100 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900">info@matwhizzer.com</p>
        <a href={MEDIA_HOW_TO} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-sky-700 underline underline-offset-2">How to add a media contact on TrackWrestling</a>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button onClick={() => onAnswer('no')} className="rounded-md border border-slate-300 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">{show === 'ask' ? 'Not yet' : 'I’ll check'}</button>
          <button onClick={() => onAnswer('yes')} className="rounded-md bg-slate-900 py-2 text-sm font-semibold text-white hover:bg-slate-800">{show === 'ask' ? 'Yes, added' : 'Yes, we’re listed'}</button>
        </div>
      </div>
    </div>
  )
  if (inline) return card
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">{card}</div>
}
