'use client'
// Insight (2026-11-07, Kyle): the nav's Insight section (was About), one per side at /boys/insight and
// /girls/insight. The standard page header, then its tabs: Daily Report, Rankings, Daily Challenge,
// Polls, Off-Season, Collegiate, About (the header's Insight menu lists the same). Each tab is its own page under the side's insight folder; the tab follows the URL.
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { StdHeader } from '@/components/site/StdPage'
import { SiteTabs } from '@/components/site/SiteTabs'

export const INSIGHT_TABS = [
  { key: 'daily-report', label: 'Daily Report' },
  { key: 'rankings', label: 'Rankings' },
  { key: 'daily-challenge', label: 'Daily Challenge' },
  { key: 'polls', label: 'Polls' },
  { key: 'off-season', label: 'Off-Season' },   // Kyle 2026-11-13: after Polls, before About (live 2026-11-14)
  { key: 'collegiate', label: 'Collegiate' },   // Kyle 2026-11-18: the college list, before About
  { key: 'world-stage', label: 'World Stage' },  // Kyle 2026-11-30: NJSIAA wrestlers on Team USA (boys: men's freestyle)
  { key: 'about', label: 'About' },
] as const

// turned off (Kyle 2026-12-10: "turn off the collegiate and off season tabs on the insight page"): out of the tabs and the
// header's Insight menu; their pages still open from a link (a profile's college line, the old /college address)
const OFF = new Set<string>(['off-season', 'collegiate'])
/** The side's tabs: World Stage is boys only for now (men's freestyle; no women's list yet) */
export const insightTabs = (side: 'boys' | 'girls') => INSIGHT_TABS.filter(t => !OFF.has(t.key) && (side === 'boys' || t.key !== 'world-stage'))

export function InsightShell({ side, children }: { side: 'boys' | 'girls'; children: ReactNode }) {
  const pathname = usePathname()
  const base = `/${side}/insight`
  const tabs = insightTabs(side)
  const active = tabs.find(t => pathname.startsWith(`${base}/${t.key}`))?.key ?? 'daily-report'
  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <StdHeader
        title={`${side === 'boys' ? 'Boys' : 'Girls'} Insight`}
        // no description line under the title (Kyle 2026-12-07: "the insight page has the description how the site works. remove that")
        summaryKey="about" hideSummary
        tabs={<SiteTabs items={tabs.map(t => ({ key: t.key, label: t.label, href: `${base}/${t.key}` }))} active={active} />}
      />
      {children}
    </div>
  )
}
