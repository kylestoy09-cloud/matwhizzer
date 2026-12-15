'use client'
// The coach area's frame (Kyle 2026-12-11: "the back end wil look like the admin back end - but limited to one gender
// and one program"): a top bar with the school and program, and the pages — Users, School, Roster, Schedule, Score, Results,
// Stats, Coaches Corner, Import, Downloads, Help — down the left (across the top on a phone).
// The ☰ at the top left (Kyle 2026-12-11: "a hamburger in the top left so that it drops down to go to setting or back to
// the site").
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

export const COACH_PAGES = [
  { key: 'users', label: 'Users' },
  { key: 'school', label: 'School' },
  { key: 'roster', label: 'Roster' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'score', label: 'Score' },
  { key: 'results', label: 'Results' },
  { key: 'stats', label: 'Stats' },
  { key: 'corner', label: 'Coaches Corner' },
  { key: 'import', label: 'Import' },
  { key: 'downloads', label: 'Downloads' },
  { key: 'sponsors', label: 'Sponsor Banners' },
  { key: 'help', label: 'Help' },
] as const

/** Boys / Girls switch (Kyle 2026-12-11: one coach can run both programs). Real area: only the programs this login runs,
 *  and the same page on the other program. Demo: girls isn't set up, so picking it explains. The ⓘ says what it's for. */
function ProgramSwitch({ side, sides, demo, path, base }: { side: 'boys' | 'girls'; sides: ('boys' | 'girls')[]; demo: boolean; path: string | null; base: string }) {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<null | 'info' | 'demo'>(null)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open && !info) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setOpen(false); setInfo(null) } }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open, info])
  const label = (x: 'boys' | 'girls') => (x === 'girls' ? 'Girls' : 'Boys') + ' Wrestling'
  const options: ('boys' | 'girls')[] = demo ? ['boys', 'girls'] : sides
  const hrefFor = (x: 'boys' | 'girls') => (path ?? base).replace(base, base.replace(new RegExp(`/${side}$`), `/${x}`))
  if (options.length < 2) return <span className="text-slate-300">· {label(side)}</span>
  return (
    <span ref={ref} className="relative inline-flex items-center gap-1 text-slate-300">
      ·
      <button onClick={() => { setOpen(o => !o); setInfo(null) }} aria-expanded={open} className="inline-flex items-center gap-1 rounded px-1 hover:bg-slate-800 hover:text-white">{label(side)} <span className="text-[10px]">▾</span></button>
      <button onClick={() => { setInfo(i => (i === 'info' ? null : 'info')); setOpen(false) }} aria-label="About switching programs" className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-400 text-[10px] font-bold leading-none text-slate-300 hover:border-white hover:text-white">i</button>
      {open && (
        <span className="absolute left-2 top-7 z-40 block w-48 border border-slate-200 bg-white py-1 text-sm text-slate-800 shadow-lg">
          {options.map(x => x === side
            ? <span key={x} className="block px-3 py-1.5 font-semibold">✓ {label(x)}</span>
            : demo
              ? <button key={x} onClick={() => { setOpen(false); setInfo('demo') }} className="block w-full px-3 py-1.5 text-left hover:bg-slate-100">{label(x)}</button>
              : <Link key={x} href={hrefFor(x)} onClick={() => setOpen(false)} className="block px-3 py-1.5 hover:bg-slate-100">{label(x)}</Link>)}
        </span>
      )}
      {info && (
        <span className="fixed inset-x-2 top-28 z-40 block whitespace-normal sm:absolute sm:inset-x-auto sm:left-2 sm:top-7 sm:w-72 border border-slate-200 bg-white p-3 text-sm font-normal text-slate-700 shadow-lg">
          {info === 'demo' && <b className="mb-1 block text-slate-900">The demo is set up for boys only</b>}
          Coach both the boys and the girls program? One login runs both: switch between them right here. Each program keeps its own roster, schedule, results, stats and users.
        </span>
      )}
    </span>
  )
}

export function CoachShell({ schoolId, side, name, logo, color, preview, toCheck = 0, children, base: baseIn, topBar, mediaAsk, sides = [side], parentAsk = 0 }: {
  schoolId: number; side: 'boys' | 'girls'; name: string; logo: string | null; color: string | null; preview: boolean; toCheck?: number; children: React.ReactNode
  // the demo (/schoolaccess): its own base path, and its bar over everything
  base?: string; topBar?: React.ReactNode
  // the program isn't a media contact yet: the TrackWrestling how-to, first thing on every page (Kyle 2026-12-11)
  mediaAsk?: boolean
  // the programs at this school this login runs (Kyle 2026-12-11): two = the Boys / Girls switch in the header
  sides?: ('boys' | 'girls')[]
  // parents Mat Whizzer let score before the program had a head coach, waiting for the coach's keep / remove (2026-12-11)
  parentAsk?: number
}) {
  const path = usePathname()
  const base = baseIn ?? `/coach/${schoolId}/${side}`
  const publicPage = `/${side}/schools/${schoolId}`
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])
  const item = 'block px-4 py-2 text-sm text-slate-800 hover:bg-slate-100'
  return (
    <div className="min-h-screen">
      {topBar}
      <header className={`sticky ${topBar ? 'top-12' : 'top-0'} z-30 flex h-12 items-center gap-3 bg-slate-900 px-4 text-white`} style={color ? { borderBottom: `3px solid ${color}` } : undefined}>
        <div ref={menuRef} className="relative">
          <button onClick={() => setMenu(m => !m)} aria-label="Menu" aria-expanded={menu} className="-ml-1 px-1 text-2xl leading-none text-slate-200 hover:text-white">☰</button>
          {menu && (
            <div onClick={() => setMenu(false)} className="absolute left-0 top-9 w-56 border border-slate-200 bg-white py-1 shadow-lg">
              <Link href={`${base}/settings`} className={item}>Settings</Link>
              <Link href={`/${side}`} className={item}>Back to the site</Link>
              {baseIn ? <span className={`${item} cursor-not-allowed text-slate-400`}>Our public page <span className="text-[10px] uppercase">demo</span></span> : <Link href={publicPage} className={item}>Our public page</Link>}
              {/* an admin previewing can pick another school; a coach has just this program (Kyle 2026-12-11) */}
              {preview && <Link href="/coach" className={`${item} border-t border-slate-100`}>Other school</Link>}
            </div>
          )}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo && <img src={logo} alt="" className="h-8 w-8 object-contain" />}
        <div className="flex min-w-0 flex-1 items-center gap-1 whitespace-nowrap">
          <b className="min-w-0 truncate">{name}</b> <ProgramSwitch side={side} sides={sides} demo={!!baseIn} path={path} base={base} />
        </div>
        {preview && <span className="rounded bg-amber-400 px-2 py-0.5 text-xs font-semibold text-black">Admin preview</span>}
      </header>
      <nav className={`sticky z-20 flex overflow-x-auto bg-slate-800 text-sm sm:fixed sm:bottom-0 sm:left-0 sm:w-44 sm:flex-col sm:overflow-visible ${topBar ? 'top-24 sm:top-24' : 'top-12 sm:top-12'}`}>
        {COACH_PAGES.map(p => {
          const on = path?.startsWith(`${base}/${p.key}`)
          return (
            <Link key={p.key} href={`${base}/${p.key}`}
              className={`whitespace-nowrap px-4 py-2.5 ${on ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-200 hover:bg-slate-700'}`}>{p.label}
              {p.key === 'schedule' && toCheck > 0 && <span className="ml-2 rounded-full bg-amber-400 px-1.5 text-xs font-bold text-black">{toCheck}</span>}</Link>
          )
        })}
      </nav>
      <main className="p-4 sm:ml-44 sm:p-6">
        {/* parents Mat Whizzer let score before you joined (Kyle 2026-12-11): keep them or not, on Users */}
        {parentAsk > 0 && !path?.startsWith(`${base}/users`) && (
          <div className="mb-4 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <b>Parent scorers:</b> before you joined, Mat Whizzer let {parentAsk === 1 ? 'a parent' : `${parentAsk} parents`} score your matches live. Do you still want {parentAsk === 1 ? 'them' : 'each of them'} to? <Link href={`${base}/users`} className="font-semibold underline">Decide on Users →</Link>
          </div>
        )}
        {mediaAsk && (
          <div className="mb-4 border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
            <b className="text-base">Is Mat Whizzer a Media Contact?</b>
            <p className="mt-1">Add info@matwhizzer.com as a media contact on TrackWrestling so you can send your results to us after every match.</p>
            <a href="https://support.trackwrestling.com/en/article/42e91e-adding-media-contacts-and-sending-results" target="_blank" rel="noreferrer"
              className="mt-2 inline-block bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-800">How to add a media contact on TrackWrestling →</a>
          </div>
        )}
        {/* another school put events on this schedule: check them (Kyle 2026-12-11: "next time other school logs on - they can dispute it") */}
        {toCheck > 0 && !path?.startsWith(`${base}/schedule`) && (
          <Link href={`${base}/schedule`} className="mb-4 block border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {toCheck === 1 ? 'Another school added an event' : `Other schools added ${toCheck} events`} to your schedule. Check {toCheck === 1 ? 'it' : 'them'} →
          </Link>
        )}
        {children}
      </main>
    </div>
  )
}
