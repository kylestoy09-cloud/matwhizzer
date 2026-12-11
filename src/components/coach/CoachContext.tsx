'use client'
// Where the coach area lives (Kyle 2026-12-11, the demo at /schoolaccess): the real one at /coach/{school}/{side}, or the
// demo, whose pages are the same with fake data that goes nowhere. Pages build their links from here; a link to the public
// site shows in the demo, grayed out, with "demo" under it.
import { createContext, useContext } from 'react'

// today: the demo's own date (it's always mid-season there)
type Ctx = { base: string; demo: boolean; today?: string }
const CoachCtx = createContext<Ctx | null>(null)
export const CoachProvider = CoachCtx.Provider

/** the coach area's base path for this school program, and whether this is the demo */
export function useCoachNav(schoolId: number, side: string): Ctx {
  return useContext(CoachCtx) ?? { base: `/coach/${schoolId}/${side}`, demo: false }
}
export const useIsDemo = () => !!useContext(CoachCtx)?.demo

/** a link to the public site; in the demo it's shown grayed out with "demo" under it (quiet: plain text, for a name in a list) */
export function PublicLink({ href, children, className, quiet }: { href: string; children: React.ReactNode; className?: string; quiet?: boolean }) {
  const demo = useIsDemo()
  if (demo && quiet) return <span>{children}</span>
  if (demo) return (
    <span className="inline-flex cursor-not-allowed flex-col items-center leading-tight text-slate-400" title="In the demo this goes nowhere">
      <span className={`${className ?? ''} !text-slate-400 !no-underline`}>{children}</span>
      <span className="text-[9px] uppercase tracking-wider">demo</span>
    </span>
  )
  return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>
}
