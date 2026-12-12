'use client'
// The coach-area demo's frame (/schoolaccess, Kyle 2026-12-11): the real coach shell around the real coach pages, with
// every /api/coach request answered in the browser (src/lib/demo/demoServer.ts) so nothing goes anywhere. The bar on
// top of every page: it's a demo, nothing is saved, and Create login.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { CoachProvider } from '@/components/coach/CoachContext'
import { CoachShell } from '@/components/coach/CoachShell'
import { demoFetch, demoToCheck, demoTodayIso, onDemoChange, DEMO_SCHOOL } from '@/lib/demo/demoServer'
import { CreateLogin } from './CreateLogin'
import { MediaContactPopup } from './MediaContactPopup'

type W = Window & { __mwDemoFetch?: typeof fetch; __mwRealFetch?: typeof fetch }
/** answer /api/coach in the browser while the demo is open (put in place before any page asks) */
function installDemoFetch() {
  if (typeof window === 'undefined') return
  const w = window as W
  if (w.__mwDemoFetch && window.fetch === w.__mwDemoFetch) return
  const real = w.__mwRealFetch ?? window.fetch.bind(window)
  w.__mwRealFetch = real
  w.__mwDemoFetch = (async (input: RequestInfo | URL, init?: RequestInit) => (await demoFetch(input, init)) ?? real(input, init)) as typeof fetch
  window.fetch = w.__mwDemoFetch
}

export function DemoFrame({ children }: { children: React.ReactNode }) {
  installDemoFetch()
  useEffect(() => {
    installDemoFetch()
    // leaving the demo: the real fetch back
    return () => { const w = window as W; if (w.__mwRealFetch) window.fetch = w.__mwRealFetch }
  }, [])
  const [signup, setSignup] = useState(false)
  // the schedule's to-check badge and note: gone once they answer it
  const toCheck = useSyncExternalStore(onDemoChange, demoToCheck, () => 1)
  // one line, 48px (the coach shell's header and menu sit under it)
  const bar = (
    <div className="sticky top-0 z-40 flex h-12 items-center gap-3 overflow-hidden bg-amber-400 px-4 text-black">
      <span className="rounded bg-black px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-300">Demo</span>
      <span className="hidden truncate text-sm font-semibold md:inline">Click anything: score a match, add users, post, download.</span>
      <span className="hidden truncate text-xs lg:inline">Nothing here is saved. Leave or reload and it starts over.</span>
      <span className="text-[11px] leading-tight lg:hidden">Nothing is saved</span>
      <span className="ml-auto flex shrink-0 items-center gap-3">
        <button onClick={() => location.assign('/schoolaccess')} className="text-xs underline">Start over</button>
        <button onClick={() => setSignup(true)} className="bg-black px-4 py-1.5 text-sm font-bold text-white hover:bg-slate-800">Create login</button>
      </span>
    </div>
  )
  return (
    <CoachProvider value={{ base: '/schoolaccess', demo: true, today: demoTodayIso() }}>
      <CoachShell schoolId={DEMO_SCHOOL} side="boys" name="Collingswood" color="#0000FF" preview={false} toCheck={toCheck} base="/schoolaccess" topBar={bar}
        logo="https://vhffduvgcljvhtlyqgcd.supabase.co/storage/v1/object/public/school-logos/colored/512/238.png">
        {children}
      </CoachShell>
      {signup && <CreateLogin onClose={() => setSignup(false)} />}
      {/* the media contact ask: a first-visit pop-up here (the real coach area keeps its box) */}
      <MediaContactPopup />
    </CoachProvider>
  )
}
