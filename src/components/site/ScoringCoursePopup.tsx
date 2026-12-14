'use client'
// "Take Whizzer Scoring 101" (Kyle 2026-12-14): an approved parent who hasn't finished the course gets this pop-up each
// visit (once per browser session) until they do. Its words are saved on Approval Center → Parent Requests. Signed
// out, nothing is fetched (public pages stay cached).
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'

type Pop = { title: string; body: string; link_text: string; link_href: string }
const KEY = 'mw-scoring-course-later'

export function ScoringCoursePopup() {
  const [pop, setPop] = useState<Pop | null>(null)
  const path = usePathname()
  useEffect(() => {
    let live = true
    try { if (sessionStorage.getItem(KEY)) return } catch { /* private mode */ }
    createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session || !live) return
      fetch('/api/score/mine', { cache: 'no-store' }).then(r => r.json()).then(d => { if (live && d.needsCourse && d.popup) setPop(d.popup) }).catch(() => {})
    })
    return () => { live = false }
  }, [path])
  if (!pop) return null
  const later = () => { try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ } setPop(null) }
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
        <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
        <div className="px-4 py-3">
          <h2 className="text-lg font-bold text-slate-900">{pop.title}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{pop.body}</p>
          <div className="mt-4 flex items-center gap-3">
            <a href={pop.link_href} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">{pop.link_text} →</a>
            <button onClick={later} className="ml-auto text-sm text-slate-500 underline">Later</button>
          </div>
        </div>
      </div>
    </div>
  )
}
