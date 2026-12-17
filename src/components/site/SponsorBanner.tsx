'use client'
// The sponsor banner at the top of a public page (Kyle 2026-12-15). Rules: src/lib/sponsorPages.ts.
// It is filled in by the browser after the page loads (public pages are shared copies): the page's key and side come
// from the address, the school pool from the school links on the page. Each turn lasts `seconds`; a cycle gives
// `school_slots` of its `slots` turns to the schools' sponsors and the rest to Mat Whizzer's. With nothing to show the
// banner isn't there. Times shown are tallied and sent about once a minute; a click goes through /api/sponsors/go.
import { useEffect, useMemo, useRef, useState } from 'react'
import { fontStack, fontsCss } from '@/lib/siteLook'
import { usePathname, useSearchParams } from 'next/navigation'
import { SponsorWindows } from '@/components/site/SponsorWindows'
import { AD_PHONE, AD_SIZE, SPONSORS_LIVE, cyclePattern, isSponsorPage, pageFor, thanksParts, DEFAULT_THANKS, type Ad, type AdFeed, type SchoolThanks, type ThanksLook } from '@/lib/sponsorPages'

/** the school ids the page links to (its pool), plus any a page names itself with data-sponsor-schools="1,2" */
function schoolsOnPage(): number[] {
  const ids = new Set<number>()
  document.querySelectorAll<HTMLAnchorElement>('main a[href*="/schools/"]').forEach(a => { const m = /\/schools\/(\d+)(?:[/?#]|$)/.exec(a.getAttribute('href') ?? ''); if (m) ids.add(Number(m[1])) })
  document.querySelectorAll<HTMLElement>('[data-sponsor-schools]').forEach(e => (e.dataset.sponsorSchools ?? '').split(',').map(Number).filter(n => n > 0).forEach(n => ids.add(n)))
  return [...ids].sort((a, b) => a - b).slice(0, 150)
}
function sideOfPage(): 'M' | 'F' {
  const g = document.querySelectorAll('main a[href^="/girls/"]').length, b = document.querySelectorAll('main a[href^="/boys/"]').length
  if (g !== b) return g > b ? 'F' : 'M'
  try { return localStorage.getItem('mw_gender') === 'girls' ? 'F' : 'M' } catch { return 'M' }
}

/** the turns, forever: each school turn goes to a school of the pool picked at random, then that school's next sponsor */
function useRotation(feed: AdFeed | null) {
  const [ad, setAd] = useState<Ad | null>(null)
  const [thanks, setThanks] = useState<SchoolThanks | null>(null)
  const [tick, setTick] = useState(0)
  const state = useRef({ at: 0, w: 0, s: new Map<number, number>() })
  useEffect(() => { state.current = { at: 0, w: Math.floor(Math.random() * 1000), s: new Map() } }, [feed])
  useEffect(() => {
    if (!feed) { setAd(null); return }
    const schools = feed.schools.filter(s => s.ads.length)
    if (!feed.whizzer.length && !schools.length) { setAd(null); return }
    const pattern = cyclePattern(feed)
    const turn = () => {
      const st = state.current
      let school = pattern[st.at % pattern.length]
      st.at++
      if (school && !schools.length) school = false
      if (!school && !feed.whizzer.length) school = true
      if (school) {
        const pick = schools[Math.floor(Math.random() * schools.length)]
        const n = st.s.has(pick.school_id) ? st.s.get(pick.school_id)! + 1 : Math.floor(Math.random() * pick.ads.length)
        st.s.set(pick.school_id, n)
        setAd(pick.ads[n % pick.ads.length]); setThanks(pick.thanks ?? null)
      } else { setAd(feed.whizzer[st.w++ % feed.whizzer.length]); setThanks(null) }
      setTick(t => t + 1)
    }
    turn()
    const iv = setInterval(turn, feed.seconds * 1000)
    return () => clearInterval(iv)
  }, [feed])
  return { ad, tick, thanks }
}

function Slot({ ad, page, count }: { ad: Ad; page: string; count: boolean }) {
  const pic = (
    <picture>
      {ad.img_phone && <source media="(max-width: 639px)" srcSet={ad.img_phone} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ad.img} alt={ad.name} width={AD_SIZE.w} height={AD_SIZE.h} className="block h-full w-full object-contain" />
    </picture>
  )
  const box = `mx-auto block w-full max-w-[728px] aspect-[728/90] ${ad.img_phone ? 'max-sm:max-w-[320px] max-sm:aspect-[320/50]' : ''}`
  return ad.link
    ? <a href={count ? `/api/sponsors/go?id=${ad.id}&p=${page}` : ad.link} target="_blank" rel="noopener sponsored nofollow" aria-label={`Sponsor: ${ad.name}`} className={box} data-sponsor-ad={ad.id}>{pic}</a>
    : <div className={box} aria-label={`Sponsor: ${ad.name}`} data-sponsor-ad={ad.id}>{pic}</div>
}

/** the thank-you bar under a school sponsor's banner (Kyle 2026-12-15: "a slim bar under each ad ... same colors as the
 *  school whose sponsor is up ... the school logo on each end so that any face logos are looking to each other"; live
 *  the same day). The logos sit tight to the words. A logo that looks right as drawn is mirrored on the right-hand end,
 *  one that looks left on the left-hand end (schools.logo_direction; not set = neither is mirrored). The wording and
 *  font come from Sponsor Banners → Thank-You Bar. */
export function ThanksBar({ company, school, look }: { company: string; school: SchoolThanks; look?: ThanksLook }) {
  const l = look ?? DEFAULT_THANKS
  const css = fontsCss([l.font, l.schoolFont])
  const logo = (flip: boolean) => school.logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={school.logo} alt="" className="h-6 w-6 shrink-0 object-contain" style={flip ? { transform: 'scaleX(-1)' } : undefined} />
    : null
  return (
    <div className="mx-auto mt-1 flex w-full max-w-[728px] items-center justify-center gap-2 px-2 py-0.5" style={{ backgroundColor: school.bg, color: school.text }} data-sponsor-thanks>
      {css && <link rel="stylesheet" href={css} />}
      {logo(school.faces === 'left')}
      <p className="min-w-0 text-center text-xs font-semibold leading-tight sm:text-sm" style={{ fontFamily: fontStack(l.font) }}>{thanksParts(l.message, company, school).map((x, i) => (x.school ? <span key={i} style={{ fontFamily: fontStack(l.schoolFont) ?? (l.font !== 'Site default' ? 'inherit' : undefined) }}>{x.text}</span> : x.text))}</p>
      {logo(school.faces === 'right')}
    </div>
  )
}

/** the banner. `page` fixes the page key (the home pages place their own, under the home bar); `demo` shows a made-up
 *  feed and counts nothing (Aesthetic Tool). */
export function SponsorBanner({ page: fixed, demo, skipHome }: { page?: string; demo?: AdFeed; skipHome?: boolean }) {
  const pathname = usePathname() ?? '/'
  const search = useSearchParams()?.toString() ?? ''
  // a page whose tabs aren't in its address says which one is open (H2H: Wrestlers / Teams) with a 'mw-sponsor-page' event
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    setSaid(null)
    const hear = (e: Event) => { const k = (e as CustomEvent).detail; if (isSponsorPage(k)) setSaid(k) }
    window.addEventListener('mw-sponsor-page', hear)
    return () => window.removeEventListener('mw-sponsor-page', hear)
  }, [pathname])
  const where = useMemo(() => { const w = pageFor(pathname, search); return fixed ? { page: fixed, gender: w?.gender ?? null, layout: w?.layout ?? fixed } : w && said ? { ...w, page: said } : w }, [pathname, search, fixed, said])
  // Sponsor Banners → Page Layout looking at this page in a frame (two banners, src/components/site/SponsorWindows.tsx)
  const [placing, setPlacing] = useState(false)
  useEffect(() => { try { setPlacing(new URLSearchParams(search).get('sponsor_place') === '1' && window.parent !== window && window.parent.location.pathname.startsWith('/admin/')) } catch { setPlacing(false) } }, [search])
  const [mainEl, setMainEl] = useState<HTMLElement | null>(null)
  useEffect(() => { setMainEl(document.querySelector('main')) }, [])
  // a school previewing a banner (School Profile → Sponsor Banners): the page is opened with the picture to show,
  // ?sponsor_draft=<its address>&sponsor_name=&sponsor_school=<id>&sponsor_g=M|F (&sponsor_draft_phone=). Only that
  // banner shows, with the school's thank-you bar; nothing is counted. The picture must be one this browser is holding
  // (blob:) or one already uploaded to the sponsor bucket.
  const draft = useMemo(() => {
    const q = new URLSearchParams(search)
    const ok = (u: string | null) => (u && (u.startsWith(`blob:${typeof window === 'undefined' ? '' : window.location.origin}`) || /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/sponsor-banners\//.test(u)) ? u : null)
    const img = ok(q.get('sponsor_draft'))
    return img ? { img, phone: ok(q.get('sponsor_draft_phone')), name: (q.get('sponsor_name') ?? 'Sponsor').slice(0, 120), school: Number(q.get('sponsor_school')) || 0, g: q.get('sponsor_g') === 'F' ? 'F' : 'M' } : null
  }, [search])
  const [draftLook, setDraftLook] = useState<{ look: SchoolThanks | null; thanksLook?: ThanksLook } | null>(null)
  useEffect(() => {
    if (!draft?.school) return
    fetch(`/api/sponsors?look=${draft.school}&g=${draft.g}`).then(r => r.json()).then(setDraftLook).catch(() => {})
  }, [draft?.school, draft?.g])
  const on = !!demo || SPONSORS_LIVE
  const page = where?.page ?? null
  const [feed, setFeed] = useState<AdFeed | null>(demo ?? null)
  // the space is kept only where the last look found a sponsor, so pages don't jump when one loads
  const [keep, setKeep] = useState(false)

  useEffect(() => {
    if (demo) { setFeed(demo); return }
    setFeed(null)
    if (draft || !on || !page) return
    try { setKeep(sessionStorage.getItem(`mw-sp-${page}`) === '1') } catch { /* private mode */ }
    let gone = false, last = ''
    const load = () => {
      if (gone) return
      const g = where?.gender ?? sideOfPage(), ids = schoolsOnPage().join(',')
      const key = `${g}|${ids}|${placing}`
      if (key === last) return
      last = key
      fetch(`/api/sponsors?page=${page}&g=${g}&lay=${where?.layout ?? page}${ids ? `&schools=${ids}` : ''}${placing ? `&place=1&t=${Date.now()}` : ''}`).then(r => r.json()).then((d: AdFeed) => {
        if (gone || !d || !Array.isArray(d.whizzer)) return
        const has = d.whizzer.length > 0 || d.schools.some(s => s.ads.length)
        try { sessionStorage.setItem(`mw-sp-${page}`, has ? '1' : '0') } catch { /* private mode */ }
        setKeep(has); setFeed(d)
      }).catch(() => {})
    }
    // once the page's own data has had a moment to draw its school links, and once more for slow lists
    const t1 = setTimeout(load, 900), t2 = setTimeout(load, 4000)
    return () => { gone = true; clearTimeout(t1); clearTimeout(t2) }
  }, [on, page, pathname, demo, skipHome, where?.gender, where?.layout, draft, placing])

  const { ad, tick, thanks } = useRotation(feed)

  // times shown: one per turn while the tab is in front, sent each minute and when the page is left
  const tally = useRef<Record<string, number>>({})
  const twoRef = useRef(false)
  useEffect(() => { if (ad && !demo && !twoRef.current && !(skipHome && page === 'home') && document.visibilityState === 'visible') tally.current[ad.id] = (tally.current[ad.id] ?? 0) + 1 }, [ad, tick, demo]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (demo || !page) return
    const send = () => {
      const shows = tally.current
      if (!Object.keys(shows).length) return
      tally.current = {}
      const body = JSON.stringify({ page, shows })
      if (!navigator.sendBeacon?.('/api/sponsors/count', new Blob([body], { type: 'application/json' }))) fetch('/api/sponsors/count', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {})
    }
    const iv = setInterval(send, 60_000)
    const hide = () => { if (document.visibilityState === 'hidden') send() }
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', send)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', send); send() }
  }, [page, demo])

  // two banners (live, or the Page Layout tool is looking): the layout's banner draws both windows on every page, the
  // home pages' own banner steps aside
  const two = !demo && !draft && !!feed?.layout && (feed.layout.live || placing)
  twoRef.current = two
  if (two && page) {
    if (fixed || !mainEl) return null
    return <SponsorWindows feed={feed!} placing={placing} main={mainEl} layoutKey={where?.layout ?? page}
      renderAd={a => <Slot ad={a} page={page} count={!placing && !a.id.startsWith('sample-')} />}
      renderThanks={(a, sc) => (feed?.thanksLook?.on !== false ? <ThanksBar company={a.name} school={sc} look={feed?.thanksLook} /> : null)}
      onShown={a => { if (document.visibilityState === 'visible') tally.current[a.id] = (tally.current[a.id] ?? 0) + 1 }} />
  }
  if (!on || !page || (skipHome && page === 'home' && !demo)) return null
  if (draft) return (
    <div className="px-3 py-2" data-sponsor-banner={page}>
      <Slot ad={{ id: 'draft', name: draft.name, img: draft.img, img_phone: draft.phone, link: null }} page={page} count={false} />
      {draftLook?.look && draftLook.thanksLook?.on !== false && <ThanksBar company={draft.name} school={draftLook.look} look={draftLook.thanksLook} />}
    </div>
  )
  if (!ad) return keep ? <div className="px-3 py-2" aria-hidden><div className="mx-auto w-full max-w-[728px] aspect-[728/90]" /></div> : null
  return <div className="px-3 py-2" data-sponsor-banner={page}><Slot ad={ad} page={page} count={!demo} />{thanks && feed?.thanksLook?.on !== false && <ThanksBar company={ad.name} school={thanks} look={feed?.thanksLook} />}</div>
}

/** made-up ads for the Aesthetic Tool: plain colored boxes with the sponsor's name */
export function demoFeed(schoolNames: string[] = ['School sponsor 1', 'School sponsor 2'], thanks: SchoolThanks[] = []): AdFeed {
  const box = (name: string, bg: string, w = AD_SIZE.w, h = AD_SIZE.h) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="54%" font-family="Arial, sans-serif" font-size="${Math.round(h * 0.34)}" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">${name}</text></svg>`)}`
  const mk = (id: string, name: string, bg: string): Ad => ({ id, name, img: box(name, bg), img_phone: box(name, bg, AD_PHONE.w, AD_PHONE.h), link: null })
  return {
    seconds: 4, slots: 6, school_slots: 4,
    whizzer: [mk('w1', 'Mat Whizzer sponsor A', '#0f172a'), mk('w2', 'Mat Whizzer sponsor B', '#7c2d12')],
    schools: schoolNames.map((n, i) => ({ school_id: i + 1, ads: [mk(`s${i}`, n, ['#14532d', '#1e3a8a', '#581c87'][i % 3])], thanks: thanks[i] })),
  }
}
