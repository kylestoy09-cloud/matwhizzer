'use client'
// 7 Things (approved by Kyle 2026-12-06, from the Aesthetic Tool mock): a thick navy header — a giant stencil 7 with
// THINGS beside it, a red rule, the edition's title under it — the date (white) above a small red number box; then the
// edition. The stencil type is the site look's Stencil font. Live: the Preseason Rankings edition (its 7 categories,
// src/components/site/rankings/RankingLists.tsx). mobile: the phone-width sizes (the mock's Mobile view); unset =
// sizes follow the screen.
import type { CSSProperties, ReactNode } from 'react'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import { PreseasonLists, RANK_NAVY, RANK_RED, useRankMeta } from './RankingLists'
import { SevenThingsEdition } from './SevenThingsEdition'
import type { PublicEdition } from '@/lib/sevenThingsShared'
import { easternDate, weekNumber, weekStart } from '@/lib/challenge'

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// under: a small extra under the No. box (Kyle 2026-12-07: the week-1 Preseason Rankings button sits there)
export function SevenThingsHeader({ label, date, issue, font, mobile, under }: { label: string; date: string; issue: number; font: string; mobile?: boolean; under?: ReactNode }) {
  const S: CSSProperties = { fontFamily: font }
  // phone / wide / follows the screen (written out whole so Tailwind sees every class)
  const r = (phone: string, wide: string, both: string) => (mobile === undefined ? both : mobile ? phone : wide)
  return (
    <header style={{ background: RANK_NAVY }} className={`${r('px-4 py-4', 'px-6 py-6', 'px-4 py-4 sm:px-6 sm:py-6')}`}>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-end gap-2.5">
          <span className="leading-[0.8] text-white" style={{ ...S, fontSize: mobile === undefined ? 'clamp(76px, 14vw, 112px)' : mobile ? 76 : 112 }}>7</span>
          <div className="pb-1">
            <p className={`${r('text-3xl', 'text-5xl', 'text-3xl sm:text-5xl')} uppercase leading-none text-white`} style={S}>Things</p>
            <div className="mt-2 h-[3px] w-full" style={{ background: RANK_RED }} />
            <p className={`mt-2 ${r('text-[10px] tracking-[0.18em]', 'text-xs tracking-[0.25em]', 'text-[10px] tracking-[0.18em] sm:text-xs sm:tracking-[0.25em]')} font-bold uppercase text-slate-300`}>{label}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={`${r('text-xs', 'text-sm', 'text-xs sm:text-sm')} font-semibold text-white`}>{date}</p>
          <div style={{ background: RANK_RED }} className={`ml-auto mt-2 w-fit ${r('px-1.5 py-1', 'px-2 py-1.5', 'px-1.5 py-1 sm:px-2 sm:py-1.5')} text-center text-white`}>
            <p className="text-[8px] font-bold uppercase tracking-widest leading-tight">No.</p>
            <p className={`${r('text-lg', 'text-2xl', 'text-lg sm:text-2xl')} leading-none tabular-nums`} style={S}>{issue}</p>
          </div>
          {under && <div className="mt-2">{under}</div>}
        </div>
      </div>
    </header>
  )
}

/** the live card: the Preseason Rankings edition (No. 1, dated with the preseason ranking week).
 *  edition (the Aesthetic Tool mock, Kyle 2026-12-07): the newest 7 Things Hub edition in its place, with a Preseason
 *  Rankings button during week 1 */
export function SevenThingsCard({ gender, mobile, font: fontOverride, children, edition }: { gender: 'M' | 'F'; mobile?: boolean; font?: string; children?: ReactNode; edition?: PublicEdition | null }) {
  const look = useSiteLook()
  const font = fontOverride ?? fontStack(look.font) ?? "'Stardos Stencil', serif"
  const meta = useRankMeta(gender)
  if (edition) return <SevenThingsEdition edition={edition} gender={gender} mobile={mobile} font={font} preseasonButton={weekNumber(weekStart(easternDate())) === 1} />
  return (
    <article className="min-w-0 max-w-full overflow-hidden border border-slate-200 bg-white">
      <SevenThingsHeader label="Preseason Rankings" issue={1} date={meta?.preseason ? fmtDate(meta.preseason.date) : ''} font={font} mobile={mobile} />
      {children ?? <PreseasonLists gender={gender} mobile={mobile} numberStyle={{ fontFamily: font }} />}
    </article>
  )
}
