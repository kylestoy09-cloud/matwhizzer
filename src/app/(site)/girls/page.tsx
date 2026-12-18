import { HomeTop } from '@/components/site/HomeTop'
import { NightMap } from '@/components/site/NightMap'
import { tonightMap } from '@/lib/nightMap'
import { newestEdition } from '@/lib/sevenThingsPublic'
import { Suspense } from 'react'
import { SponsorBanner } from '@/components/site/SponsorBanner'
import { BannerPreviewSlot, HomeBanner } from '@/components/site/HomeBannerBar'
import { HomeVideo } from '@/components/site/HomeVideo'
import { currentHomeVideo } from '@/lib/homeVideo'
import { createSupabaseAdmin } from '@/lib/supabase/service'

// The girls home (Kyle 2026-12-07): the 7 Things card with the poll beside it (under it on a phone) and My Schools /
// My Wrestlers under 7 Things; then the Classic Match of the Week when its switch is on. The State Champions list and
// everything below it (On the Podium, postseason team scores, tournament buttons) came off ("the girls home page needs
// to get rid of the state champions list and everything below that").
export default async function GirlsPage() {
  const homeVideo = await currentHomeVideo(createSupabaseAdmin() as never, 'F')
  const tonight = await tonightMap('F')   // Tonight in Jersey, above 7 Things (Kyle 2026-12-17); off on a night with nothing scheduled
  const sevenThings = await newestEdition('F')   // the newest 7 Things edition that is out, else the Preseason Rankings card
  return (
    <>
    {/* the Home Page Banner tool's preview frame only (draws nothing for visitors) */}
    <BannerPreviewSlot />
    {/* the Home Page Banner (Kyle 2026-12-10, approved from the mock: "ship the home page banner bar"): one live banner per visit */}
    <HomeBanner />
    {/* the sponsor banner sits just below the home bar (Kyle 2026-12-15) */}
    <Suspense fallback={null}><SponsorBanner page="home" /></Suspense>
    <div className="max-w-5xl mx-auto px-4 py-10">
      <div className="space-y-10">
        {tonight && <NightMap data={tonight} />}
        <HomeTop gender="F" next challenge edition={sevenThings} />
        {homeVideo && <HomeVideo video={homeVideo} />}
      </div>
    </div>
    </>
  )
}
