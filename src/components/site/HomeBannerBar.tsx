'use client'
// Home Page Banner (Kyle 2026-12-09): one bar across the top of the home page, built like the Daily Challenge winner bar —
// a bold lead, the rest of the line, a link. One site-wide list (Kyle 2026-12-10): boys and girls home pages share it. The live ones take
// turns: each visit shows the next (kept in the browser). A signed-out-only banner (a sign-up ad) never shows to a fan
// who is signed in, and the other way round. The × hides banners until the page is left or refreshed. Read in the browser, so the
// home page stays cached. BannerBar draws one (the tool's preview and the Aesthetic Tool use it too).
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import type { LiveBanner } from '@/lib/homeBanners'

// A link to a boys/girls page goes to the side the fan is on (Kyle 2026-12-10: "rankings, H2H are gender specific. daily
// challenge isn't but needs a genders page … tacked onto matwhizzer.com/(whatever gender they were on)"): "/h2h" on the
// girls home page → /girls/h2h. Only paths that live under /boys and /girls get the side; /signup and the like stay as typed.
const SIDE_PATHS = new Set(['college', 'districts', 'h2h', 'insight', 'leaderboards', 'postseason', 'rankings', 'regions', 'schedule', 'schools', 'search', 'standings', 'state', 'tournaments', 'wrestler'])
export function sideHref(href: string, path: string | null): string {
  if (!href.startsWith('/') || /^\/(boys|girls)(\/|$)/.test(href)) return href
  const first = href.slice(1).split(/[/?#]/)[0]
  if (!SIDE_PATHS.has(first)) return href
  return `/${(path ?? '').startsWith('/girls') ? 'girls' : 'boys'}${href}`
}

export function BannerBar({ b, onClose }: { b: Pick<LiveBanner, 'lead' | 'body' | 'link_text' | 'link_href' | 'bg_color' | 'border_color' | 'text_color'>; onClose?: () => void }) {
  const path = usePathname()
  const link = b.link_text && b.link_href
    ? (b.link_href.startsWith('/') ? <Link href={sideHref(b.link_href, path)} className="font-bold underline">{b.link_text}</Link> : <a href={b.link_href} target="_blank" rel="noopener noreferrer" className="font-bold underline">{b.link_text}</a>)
    : null
  return (
    <div className="relative border-b px-8 py-2 text-center text-sm" style={{ background: b.bg_color, borderColor: b.border_color, color: b.text_color }}>
      {b.lead && <b>{b.lead}</b>}{b.lead && b.body ? ' ' : ''}{b.body}{link && (b.lead || b.body) ? ' ' : ''}{link}
      {onClose && <button onClick={onClose} aria-label="Hide" title="Hide" className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-base leading-none opacity-70 hover:opacity-100">×</button>}
    </div>
  )
}


/** the home page's bar: the live banners cycle while the page is open (Kyle 2026-12-10: "the home banner messages that
 *  should always be cycling"), every CYCLE_MS, starting each visit from the next one (same turn count on either home page) */
const CYCLE_MS = 10000   // Kyle 2026-12-10: "cycle every 10 seconds"
export function HomeBanner() {
  const [list, setList] = useState<LiveBanner[]>([])
  const [at, setAt] = useState(0)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const key = 'mw-banner'
    if (new URLSearchParams(window.location.search).get('bannerPreview') === '1') return   // the tool's preview frame shows its draft instead
    // the × used to hide banners for the rest of the day (gone 2026-12-10: Kyle tapped it and then saw none; "should always
    // be cycling"); any day-long hide still saved in a browser is cleared
    localStorage.removeItem(`${key}-hidden`)
    Promise.all([
      fetch('/api/home-banners').then(r => r.json()).catch(() => ({ rows: [] })),
      createSupabaseBrowser().auth.getSession().then(({ data }) => !!data.session).catch(() => false),
    ]).then(([d, signedIn]: [{ rows: LiveBanner[] }, boolean]) => {
      const fit = (d.rows ?? []).filter(x => x.audience === 'all' || (x.audience === 'signed_in') === signedIn)
      if (!fit.length) return
      const n = Number(localStorage.getItem(`${key}-turn`) ?? '-1') + 1
      localStorage.setItem(`${key}-turn`, String(n))
      setList(fit); setAt(n % fit.length)
    })
  }, [])
  useEffect(() => {
    if (list.length < 2 || hidden) return
    const t = setInterval(() => setAt(i => (i + 1) % list.length), CYCLE_MS)
    return () => clearInterval(t)
  }, [list, hidden])
  const b = list[at]
  if (!b || hidden) return null
  return <BannerBar key={at} b={b} onClose={() => setHidden(true)} />   // hidden until the page is left or refreshed
}

// ── the Home Page Banner tool's preview (Kyle 2026-12-10: "an aesthetic style tool that allows me to see what the banner
// i create looks like"): the tool opens the real home page in a frame (?bannerPreview=1) and sends it the banner being
// made; this slot draws it where the banner goes, under the header. It draws nothing unless the page is framed by a page
// of this site that sends it a banner, so visitors never see it and no other site can put words on ours.
type Draft = Parameters<typeof BannerBar>[0]['b']
export const PREVIEW_MSG = 'mw-banner-preview'
export function BannerPreviewSlot() {
  const [b, setB] = useState<Draft | null>(null)
  useEffect(() => {
    if (window.parent === window || new URLSearchParams(window.location.search).get('bannerPreview') !== '1') return
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const d = e.data as { type?: string; banner?: Draft | null }
      if (d?.type === PREVIEW_MSG) setB(d.banner ?? null)
    }
    window.addEventListener('message', on)
    window.parent.postMessage({ type: `${PREVIEW_MSG}-ready` }, window.location.origin)   // ask for the banner
    return () => window.removeEventListener('message', on)
  }, [])
  if (!b) return null
  return <BannerBar b={b} onClose={() => {}} />
}
