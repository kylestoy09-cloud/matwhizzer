// The school-style header for a conference or a section/group (Kyle 2026-12-04: "conferences need to lose their images
// and just have school style headers with the same font"). The school header's sticky color bar and Stardos Stencil
// name, no logo; under it, the scrolling strip with the other program's link and the season picker, as on a school.
import Link from 'next/link'
import { Stardos_Stencil } from 'next/font/google'
import { InlineSeasonPicker } from '@/components/SeasonPicker'

const stardos = Stardos_Stencil({ weight: '700', subsets: ['latin'] })

export function OrgHeader({ name, subtitle, bg, fg, gender, season, otherHref, back }: {
  name: string
  subtitle: string
  bg: string
  fg: string
  gender: 'boys' | 'girls'
  season: number
  otherHref: string          // the same page for the other program
  back: { href: string; label: string }
}) {
  return (
    <>
      <div data-school-bar className="sticky z-20 w-full shadow-md" style={{ top: 'var(--header-h)', backgroundColor: bg }}>
        <div className="px-4 sm:px-6 py-3 sm:py-4">
          <h1 className={`${stardos.className} text-2xl md:text-3xl uppercase tracking-tight leading-none`} style={{ color: fg }}>{name}</h1>
          <p className={`${stardos.className} text-base md:text-lg mt-0.5`} style={{ color: fg, opacity: 0.9 }}>{subtitle}</p>
        </div>
      </div>
      <div className="px-4 py-2 flex flex-wrap items-center gap-1.5 border-t" style={{ borderColor: `${fg}30`, backgroundColor: bg }}>
        <Link href={back.href} className="text-xs font-semibold px-3 py-1 border border-white/30 hover:bg-white/10 transition-colors mr-2 shrink-0" style={{ color: fg }}>
          ← {back.label}
        </Link>
        <Link href={otherHref} className="text-xs font-semibold px-3 py-1 border border-white/30 hover:bg-white/10 transition-colors mr-2 shrink-0" style={{ color: fg }}>
          {gender === 'boys' ? 'View Girls →' : 'View Boys →'}
        </Link>
        <div className="text-xs" style={{ color: `${fg}99` }}>
          <InlineSeasonPicker gender={gender === 'girls' ? 'F' : 'M'} activeSeason={season} />
        </div>
      </div>
    </>
  )
}
