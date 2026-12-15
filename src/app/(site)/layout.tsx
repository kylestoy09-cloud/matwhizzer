import Image from 'next/image'
import { WinnerNotice } from '@/components/challenge/WinnerNotice'
import { MessagePopup } from '@/components/site/MessagePopup'
import { ScoringCoursePopup } from '@/components/site/ScoringCoursePopup'
import { SchoolAccessWelcome } from '@/components/site/SchoolAccessWelcome'
import { MediaContactAsk } from '@/components/site/MediaContactAsk'
import { Suspense } from 'react'
import { SponsorBanner } from '@/components/site/SponsorBanner'
import { HeaderNav } from '@/components/HeaderNav'
import { Footer } from '@/components/Footer'
import { StagingBanner } from '@/components/StagingBanner'
import { SiteLookProvider } from '@/components/site/SiteLookProvider'
import { getSiteLook } from '@/lib/siteLookServer'
import { fontsCss } from '@/lib/siteLook'
import { SiteRankHover } from '@/components/site/RankHover'

// the saved look (Aesthetic Tool) frames every public page: its fonts load from Google Fonts in the
// browser, the header follows its layout, and pages read it through SiteLookProvider
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const look = await getSiteLook()
  const css = fontsCss([look.font, look.titleFont])
  return (
    <SiteLookProvider look={look}>
      {css && <link rel="stylesheet" href={css} precedence="default" />}
      <StagingBanner />
      <HeaderNav layout={look.headerLayout} />
      <WinnerNotice />
      {/* message center (live 2026-12-11; src/lib/userMessages.ts) */}
      <MessagePopup />
      <ScoringCoursePopup />
      <SchoolAccessWelcome />
      <MediaContactAsk />
      <main className="flex-1 relative z-10">
        {/* sponsor banner (src/lib/sponsorPages.ts; off the site until SPONSORS_LIVE). The home pages place their own, under the home bar */}
        <Suspense fallback={null}><SponsorBanner skipHome /></Suspense>
        <SiteRankHover>{children}</SiteRankHover>
      </main>
      <div className="bg-white flex justify-center py-6 mt-8">
        <Image
          src="/images/Mat Whizzer Logo Navy - No Outline.png"
          alt="Mat Whizzer"
          width={48}
          height={48}
          className="h-10 w-auto opacity-60"
        />
      </div>
      <Footer />
    </SiteLookProvider>
  )
}
