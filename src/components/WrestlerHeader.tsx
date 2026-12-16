'use client'

import { useEffect, useState } from 'react'
import { FollowButton } from '@/components/site/FollowButton'
import Link from 'next/link'
import { Stardos_Stencil } from 'next/font/google'

const stardos = Stardos_Stencil({ weight: '700', subsets: ['latin'] })

// ── WCAG contrast helpers (same pipeline as SchoolHeader) ─────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return null
  const n = parseInt(clean, 16)
  if (isNaN(n)) return null
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map(c => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1)
  const l2 = relativeLuminance(hex2)
  const lighter = Math.max(l1, l2)
  const darker  = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

function pickTextColor(bg: string, candidates: (string | null | undefined)[]): string {
  const valid = candidates.filter((c): c is string => !!c && c.toLowerCase() !== bg.toLowerCase())
  let best = { color: '#FFFFFF', ratio: 0 }
  for (const c of valid) {
    const ratio = contrastRatio(bg, c)
    if (ratio > best.ratio) best = { color: c, ratio }
  }
  if (best.ratio >= 4.5) return best.color
  const wc = contrastRatio(bg, '#FFFFFF')
  const bc = contrastRatio(bg, '#000000')
  return wc >= bc ? '#FFFFFF' : '#000000'
}

// ── Grade label expansion ─────────────────────────────────────────────────────

function expandGrade(g: string | null): string | null {
  if (!g) return null
  switch (g.trim()) {
    case 'Fr': return 'Freshman'
    case 'So': return 'Sophomore'
    case 'Jr': return 'Junior'
    case 'Sr': return 'Senior'
    default:   return g
  }
}

// ── Props ──────────────────────────────────────────────────────────────────────

export type WrestlerHeaderProps = {
  schoolName: string | null
  mascotName: string | null
  logoUrl: string | null
  primaryColor: string | null
  secondaryColor: string | null
  headerBackground: string | null
  wrestlerName: string
  grade: string | null
  active?: string | null   // years active ("2013-14 – 2016-17"), shown when there is no grade
  primaryWeight: number | null
  // her own school on a team of several schools (src/lib/homeSchools.ts): its logo is the picture, the weight sits
  // smaller at the bottom, and its name follows her grade (Kyle 2026-12-15)
  homeSchool?: { name: string; logo: string | null; link: string | null } | null
  schoolLink: string | null
  note?: string | null     // the admin Status note, in italics under the name (Kyle 2026-11-17)
  activeText?: string | null   // replaces the grade line ("Wrestled 2024-2026")
  followId?: string | null     // a Follow button for this wrestler (Kyle 2026-12-06, mock first)
}

// ── Component ─────────────────────────────────────────────────────────────────

export function WrestlerHeader({
  schoolName,
  mascotName,
  logoUrl,
  primaryColor,
  secondaryColor,
  headerBackground,
  wrestlerName,
  grade,
  active,
  primaryWeight,
  homeSchool,
  schoolLink,
  note,
  activeText,
  followId = null,
}: WrestlerHeaderProps) {
  const bgColor   = headerBackground ?? secondaryColor ?? '#1a1a2e'
  const textColor = pickTextColor(bgColor, [primaryColor, secondaryColor])

  // Wrestler bar pins directly below the school bar — measured live
  const [wrestlerBarTop, setWrestlerBarTop] = useState(211) // the header (--header-h) + ~44 school bar
  useEffect(() => {
    const bar = document.querySelector('[data-wrestler-school-bar]')
    if (!bar) return
    const compute = () => setWrestlerBarTop((parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 167) + (bar as HTMLElement).offsetHeight)
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [])

  const schoolInner = (
    <div className="flex items-center gap-2 min-w-0">
      {/* School logo — circle, slightly larger than the text line-height */}
      {logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center shrink-0 p-0.5">
          <img src={logoUrl} alt="" aria-hidden className="w-full h-full object-contain" />
        </div>
      )}
      <span
        className={`${stardos.className} text-base uppercase tracking-tight leading-none truncate`}
        style={{ color: textColor }}
      >
        {schoolName ?? '—'}
      </span>
      {mascotName && (
        <span className="text-xs shrink-0" style={{ color: textColor, opacity: 0.75 }}>
          {mascotName}
        </span>
      )}
    </div>
  )

  const fullGrade = expandGrade(grade)

  return (
    <>
      {/* ── STICKY 1: school logo + name + mascot — compact bar ──────────────── */}
      <div
        data-wrestler-school-bar
        className="sticky z-20 w-full border-b"
        style={{ top: 'var(--header-h)', backgroundColor: bgColor, borderColor: `${textColor}20` }}
      >
        <div className="px-4 sm:px-6 py-2.5 flex items-center">
          {schoolLink ? (
            <Link href={schoolLink} className="hover:opacity-80 transition-opacity min-w-0">
              {schoolInner}
            </Link>
          ) : (
            schoolInner
          )}
        </div>
      </div>

      {/* ── STICKY 2: weight badge + wrestler name + grade ────────────────────── */}
      <div
        className="sticky z-10 w-full shadow-md"
        style={{ top: wrestlerBarTop, backgroundColor: bgColor }}
      >
        <div className="px-4 sm:px-6 py-3 flex items-center gap-4">
          {/* Weight badge — inverted color pair so it pops against the bar */}
          {homeSchool?.logo ? (
            <div className="relative w-14 h-14 shrink-0">
              <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center overflow-hidden p-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={homeSchool.logo} alt={homeSchool.name} className="w-full h-full object-contain" />
              </div>
              <span
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full px-1.5 py-px text-[11px] font-bold leading-none tabular-nums ring-1"
                style={{ backgroundColor: textColor, color: bgColor, ['--tw-ring-color' as string]: bgColor }}
              >
                {primaryWeight ?? '?'}
              </span>
            </div>
          ) : (
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 font-bold"
            style={{ backgroundColor: textColor, color: bgColor }}
          >
            <span className="text-sm leading-none tabular-nums">
              {primaryWeight ?? '?'}
            </span>
          </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1
                className="text-2xl md:text-3xl font-bold leading-tight"
                style={{ color: textColor }}
              >
                {wrestlerName}
              </h1>
              {followId && <FollowButton kind="wrestler" id={followId} color={textColor} />}
            </div>
            {note && (
              <p className="text-sm italic mt-0.5" style={{ color: textColor, opacity: 0.9 }}>
                {note}
              </p>
            )}
            {activeText ? (
              <p className="text-sm mt-0.5" style={{ color: textColor, opacity: 0.8 }}>
                {activeText}
              </p>
            ) : fullGrade ? (
              <p className="text-sm mt-0.5" style={{ color: textColor, opacity: 0.8 }}>
                {fullGrade}
              </p>
            ) : active && (
              <p className="text-sm mt-0.5" style={{ color: textColor, opacity: 0.8 }}>
                Active {active}
              </p>
            )}
            {homeSchool && (
              <p className="text-sm mt-0.5 font-semibold" style={{ color: textColor }}>
                {homeSchool.link ? <Link href={homeSchool.link} className="hover:underline">{homeSchool.name}</Link> : homeSchool.name}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
