'use client'
// The coach area's frame (Kyle 2026-12-11: "the back end wil look like the admin back end - but limited to one gender
// and one program"): a top bar with the school and program, and the pages — Users, School, Roster, Schedule, Score, Results,
// Stats, Coaches Corner, Import, Downloads — down the left (across the top on a phone).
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
] as const

export function CoachShell({ schoolId, side, name, logo, color, preview, toCheck = 0, children, base: baseIn, topBar, mediaAsk }: {
  schoolId: number; side: 'boys' | 'girls'; name: string; logo: string | null; color: string | null; preview: boolean; toCheck?: number; children: React.ReactNode
  // the demo (/schoolaccess): its own base path, and its bar over everything
  base?: string; topBar?: React.ReactNode
  // the program isn't a media contact yet: the TrackWrestling how-to, first thing on every page (Kyle 2026-12-11)
  mediaAsk?: boolean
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
        <div className="min-w-0 flex-1 truncate">
          <b>{name}</b> <span className="text-slate-300">· {side === 'girls' ? 'Girls' : 'Boys'} Wrestling</span>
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
        {mediaAsk && (
          <div className="mb-4 border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
            <b className="text-base">Is Mat Whizzer a Media Contact?</b>
            <p className="mt-1">Add Mat Whizzer as a media contact on TrackWrestling and your results come to us automatically after every match.</p>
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
