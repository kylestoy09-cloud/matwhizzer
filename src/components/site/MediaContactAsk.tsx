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

/** the pop-up itself (the Aesthetic Tool shows it too) */
export function MediaContactBox({ show, schools, onAnswer, inline }: { show: 'ask' | 'missing'; schools: string[]; onAnswer: (a: 'yes' | 'no') => void; inline?: boolean }) {
  const who = schools.length ? schools.join(' and ') : 'your program'
  const card = (
    <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
      <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
      <div className="px-4 py-3">
        {show === 'ask' ? (<>
          <h2 className="text-lg font-bold text-slate-900">Have you added info@matwhizzer.com as a MEDIA CONTACT on TrackWrestling yet?</h2>
          <p className="mt-2 text-sm text-slate-700">It’s how {who} sends results to Mat Whizzer after every match.</p>
        </>) : (<>
          <h2 className="text-lg font-bold text-slate-900">We haven’t received your results</h2>
          <p className="mt-2 text-sm text-slate-700">You told us info@matwhizzer.com was added as a MEDIA CONTACT on TrackWrestling, but {who} has wrestled since and no results have reached us. So Mat Whizzer isn’t marked as a media contact yet.</p>
          <p className="mt-2 text-sm font-semibold text-slate-900">Is info@matwhizzer.com added as a media contact now?</p>
        </>)}
        <a href={MEDIA_HOW_TO} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-sky-700 underline">How to add a media contact on TrackWrestling →</a>
        <div className="mt-4 flex items-center gap-3">
          <button onClick={() => onAnswer('yes')} className="bg-emerald-700 px-5 py-1.5 text-sm font-semibold text-white">Yes</button>
          <button onClick={() => onAnswer('no')} className="border border-slate-400 px-5 py-1.5 text-sm font-semibold text-slate-700">{show === 'ask' ? 'No' : 'Not yet'}</button>
        </div>
      </div>
    </div>
  )
  if (inline) return card
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">{card}</div>
}
