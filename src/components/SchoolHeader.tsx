import Link from 'next/link'
import mascotIndex from '@/data/mascot-index.json'
import { Stardos_Stencil } from 'next/font/google'
import { FollowSchoolButton } from '@/components/FollowSchoolButton'
import { FollowButton } from '@/components/site/FollowButton'
import { InlineSeasonPicker } from '@/components/SeasonPicker'

const stardos = Stardos_Stencil({ weight: '700', subsets: ['latin'] })

// ── WCAG contrast helpers ─────────────────────────────────────────────────────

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

// ── SVG mascot lookup ─────────────────────────────────────────────────────────

function findMascotSvg(schoolId: number): string | null {
  const file = mascotIndex[String(schoolId) as keyof typeof mascotIndex] ?? null
  return file ? `/mascots/${encodeURIComponent(file)}` : null
}

// ── Props ──────────────────────────────────────────────────────────────────────

export interface SchoolHeaderProps {
  schoolId: number
  schoolParam: string
  schoolName: string
  mascot: string | null
  nickname: string | null
  colorPrimary: string | null
  colorSecondary: string | null
  colorTertiary: string | null
  headerBackground: string | null
  logoUrl: string | null
  gender: 'boys' | 'girls'
  activeTab: string
  activeSeason: number
  tags: string[]
  districtLabel: string | null
  districtNum: string | null
  regionLabel: string | null
  regionNum: string | null
  classLabel: string | null
  secSlug: string | null
  grpSlug: string | null
  conferenceSlug: string | null
  athleticConference: string | null
  websiteUrl: string | null
  twitterHandle: string | null
  streamUrl?: string | null   // the program's streaming page (NFHS / Hudl)
  streams?: { label: string; url: string }[]   // its Hudl and / or NFHS Network pages (Kyle 2026-11-19: both until the microcheck picks)
  headCoach?: string | null
  address?: string | null      // street address, under the mascot
  enrollment?: number | null   // the NJSIAA classification's enrollment, under the address (Kyle 2026-12-04)
  otherGenderHasProgram?: boolean
  stateRank?: number | null   // the State team ranking (top 25), in front of the name (Kyle 2026-12-06)
  followV2?: boolean          // the new Follow button (Kyle 2026-12-06, mock first)
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SchoolHeader({
  schoolId,
  schoolParam,
  schoolName,
  mascot,
  colorPrimary,
  colorSecondary,
  colorTertiary,
  headerBackground,
  logoUrl,
  gender,
  activeTab,
  activeSeason,
  tags,
  districtLabel,
  districtNum,
  regionLabel,
  regionNum,
  classLabel,
  secSlug,
  grpSlug,
  conferenceSlug,
  athleticConference,
  websiteUrl,
  twitterHandle,
  streamUrl,
  streams,
  headCoach,
  address,
  enrollment = null,
  otherGenderHasProgram = true,
  stateRank = null,
  followV2 = false,
}: SchoolHeaderProps) {
  const bgColor    = headerBackground ?? colorSecondary ?? '#1a1a2e'
  const textColor  = pickTextColor(bgColor, [colorPrimary, colorSecondary, colorTertiary])
  const svgPath    = findMascotSvg(schoolId)
  const logoSrc    = logoUrl ?? svgPath
  const mascotLine = mascot?.replace(/\s*Wrestling\.?\s*$/i, '').trim() || null
  const genderBase = gender === 'girls' ? '/girls' : '/boys'
  const tabSuffix  = activeTab !== 'overview' ? `&tab=${activeTab}` : ''

  // Shared pill sizing — used for classification links AND action buttons
  const pillClass = 'text-xs font-semibold px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 transition-colors whitespace-nowrap'

  // The fragment lets the sticky bar and the scrollable pills row be siblings
  // inside <main>, so the sticky element's containing block spans the full
  // page height rather than being capped by a short wrapper div.
  return (
    <>
      {/* ── STICKY: logo + name + mascot + head coach + address ────────────── */}
      <div data-school-bar className="sticky z-20 w-full shadow-md" style={{ top: 'var(--header-h)', backgroundColor: bgColor }}>
        <div className="px-4 sm:px-6 py-3 sm:py-4 flex items-center gap-4">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-white/10 flex items-center justify-center shrink-0 p-1.5">
            {logoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoSrc} alt="" aria-hidden="true" className="w-full h-full object-contain" />
            ) : null}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1
                className={`${stardos.className} text-2xl md:text-3xl uppercase tracking-tight leading-none`}
                style={{ color: textColor }}
              >
                {stateRank != null && <span className="mr-2 opacity-80">#{stateRank}</span>}{schoolName}
              </h1>
              {/* the new Follow button sits by the name, as on the wrestler profile (Kyle 2026-12-06) */}
              {followV2 && <FollowButton kind="school" id={schoolId} color={textColor} />}
            </div>
            {mascotLine && (
              <p
                className={`${stardos.className} text-base md:text-lg mt-0.5`}
                style={{ color: textColor, opacity: 0.9 }}
              >
                {mascotLine}
              </p>
            )}
            {headCoach && (
              <p className="text-xs mt-1" style={{ color: textColor, opacity: 0.75 }}>
                Head Coach: <span className="font-medium" style={{ opacity: 1 }}>{headCoach}</span>
              </p>
            )}
            {address && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`block text-xs ${headCoach ? 'mt-0.5' : 'mt-1'} hover:underline`}
                style={{ color: textColor, opacity: 0.75 }}
              >
                {address}
              </a>
            )}
            {enrollment != null && (
              <p className="text-xs mt-0.5" style={{ color: textColor, opacity: 0.75 }}>Enrollment: <span className="font-medium tabular-nums" style={{ opacity: 1 }}>{enrollment.toLocaleString()}</span></p>
            )}
          </div>
        </div>
      </div>

      {/* ── SCROLLS AWAY: cross-program link + season + location tags ───────── */}
      <div
        className="px-4 py-2 flex flex-wrap items-center gap-1.5 border-t"
        style={{ borderColor: `${textColor}30`, backgroundColor: bgColor }}
      >
        {otherGenderHasProgram && (
          <Link
            href={gender === 'boys' ? `/girls/schools/${schoolParam}` : `/boys/schools/${schoolParam}`}
            className="text-xs font-semibold px-3 py-1 border border-white/30 hover:bg-white/10 transition-colors mr-2 shrink-0"
            style={{ color: textColor }}
          >
            {gender === 'boys' ? 'View Girls Program →' : 'View Boys Program →'}
          </Link>
        )}

        <div className="text-xs" style={{ color: `${textColor}99` }}>
          <InlineSeasonPicker gender={gender === 'girls' ? 'F' : 'M'} activeSeason={activeSeason} />
        </div>

        {tags.map(tag => (
          <span
            key={tag}
            className="text-[11px] px-2 py-0.5 rounded-full bg-white/10"
            style={{ color: textColor, opacity: 0.75 }}
          >
            {tag}
          </span>
        ))}
      </div>

      {/* ── SCROLLS AWAY: classification pills + action buttons (single wrap row) */}
      <div className="w-full px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-1.5" style={{ backgroundColor: bgColor }}>
        {districtLabel && districtNum && (
          <Link href={`${genderBase}/districts/${districtNum}`} className={pillClass} style={{ color: textColor }}>
            {districtLabel}
          </Link>
        )}
        {regionLabel && regionNum && (
          <Link href={`${genderBase}/regions/${regionNum}`} className={pillClass} style={{ color: textColor }}>
            {regionLabel}
          </Link>
        )}
        {classLabel && secSlug && grpSlug && (
          <Link href={`/sections/${secSlug}/${grpSlug}?gender=${gender}`} className={pillClass} style={{ color: textColor }}>
            {classLabel}
          </Link>
        )}
        {athleticConference && conferenceSlug && (
          <Link href={`/conferences/${conferenceSlug}?gender=${gender}`} className={pillClass} style={{ color: textColor }}>
            {athleticConference}
          </Link>
        )}
        {!followV2 && <FollowSchoolButton schoolId={schoolId} compact />}
        {websiteUrl && (
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={pillClass}
            style={{ color: textColor }}
          >
            Website ↗
          </a>
        )}
        {/* the program's streaming page, named for the site it's on (Kyle 2026-11-18) */}
        {(streams ?? (streamUrl ? [{ label: /hudl\./i.test(streamUrl) ? 'Hudl' : /nfhsnetwork\./i.test(streamUrl) ? 'NFHS Network' : new URL(streamUrl).hostname.replace(/^www\./, ''), url: streamUrl }] : [])).map(s => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className={pillClass} style={{ color: textColor }}>
            Stream @ {s.label}
          </a>
        ))}
        {twitterHandle && (
          <a
            href={`https://x.com/${twitterHandle.replace('@', '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className={pillClass}
            style={{ color: textColor }}
          >
            {twitterHandle.startsWith('@') ? twitterHandle : `@${twitterHandle}`}
          </a>
        )}
      </div>
    </>
  )
}
