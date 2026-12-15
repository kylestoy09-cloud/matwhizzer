'use client'

import { insightTabs } from '@/components/insight/InsightShell'
import { schoolIlikeOr } from '@/lib/saintNames'
import { hitLine, type WrestlerHit } from '@/lib/wrestlerHit'
import { useState, useRef, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { ScoreTicker } from '@/components/site/ScoreTicker'
import type { User } from '@supabase/supabase-js'
import { Bebas_Neue } from 'next/font/google'
import { JOIN_FLAG, JOIN_CLASS, JoinLabel, LiveScoringJoinStyle, LiveScoringJoinNote } from '@/components/site/LiveScoringJoin'

const bebas = Bebas_Neue({ weight: '400', subsets: ['latin'] })

// Boys / Girls always goes to that side's home page, even from the side you're on (Kyle, 2026-11-07)
const genderHome = (target: 'boys' | 'girls') => `/${target}`

type SchoolResult = {
  id: number
  display_name: string
  logo_url: string | null
}

// layout (the saved site look): 'proposed' puts the account menu left of the logo and Boys / Girls left
// of the search box (the search box shortens to fit on phones); 'live' is the earlier layout
export function HeaderNav({ layout = 'proposed' }: { layout?: 'live' | 'proposed' }) {
  const proposed = layout === 'proposed'
  const pathname  = usePathname()
  const router    = useRouter()
  const userMenuRef = useRef<HTMLDivElement>(null)
  const searchRef   = useRef<HTMLDivElement>(null)
  const [userOpen, setUserOpen] = useState(false)
  const [user, setUser]         = useState<User | null>(null)
  const [username, setUsername] = useState<string | null>(null)
  const [isAdmin, setIsAdmin]   = useState(false)
  // a parent the program switched on to live score (Kyle 2026-12-11): "Live scoring" in the account menu
  const [scores, setScores]     = useState(false)
  // a school account (Kyle 2026-12-14): "School Access Panel" in the account menu; menuDemo = the welcome's short demo
  // (the menu opens by itself with that item lit up and a note pointing at it)
  const [school, setSchool]     = useState(false)
  // Live Scoring just joined the menu (they pressed Accept scoring access a moment ago): played once
  const [scoreNew, setScoreNew] = useState(false)
  const [menuDemo, setMenuDemo] = useState(false)
  useEffect(() => {
    const go = () => { setSchool(true); setUserOpen(true); setMenuDemo(true) }
    window.addEventListener('mw-school-menu-demo', go)
    return () => window.removeEventListener('mw-school-menu-demo', go)
  }, [])
  const [openMenu, setOpenMenu] = useState<string | null>(null)   // header menu opened by tap/click
  const navRef = useRef<HTMLDivElement>(null)
  // the header's height as --header-h (the sticky school / wrestler / conference bars pin under it)
  const headerRef = useRef<HTMLElement>(null)
  // typing on a phone (Kyle 2026-12-06: the keyboard took half the screen and the pinned header + ticker the other half):
  // while a text box has focus on a small screen, the header stops pinning and scrolls away with the page
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const isText = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes((el as HTMLInputElement).type)) || el.isContentEditable)
    const small = () => window.matchMedia('(max-width: 1023px)').matches
    // a box in the page only: the header's own search stays where it is (review 2026-12-06: it scrolled away with the page)
    const inHeader = (el: EventTarget | null) => el instanceof Node && !!headerRef.current?.contains(el)
    const on = (e: FocusEvent) => { if (small() && isText(e.target) && !inHeader(e.target)) setTyping(true) }
    const off = () => setTimeout(() => { if (!isText(document.activeElement) || inHeader(document.activeElement)) setTyping(false) }, 50)
    document.addEventListener('focusin', on)
    document.addEventListener('focusout', off)
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off) }
  }, [])
  useEffect(() => {
    const h = headerRef.current
    if (!h) return
    // while typing on a phone the header scrolls away, so the bars under it pin to the top
    const set = () => document.documentElement.style.setProperty('--header-h', typing ? '0px' : `${h.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(h)
    return () => ro.disconnect()
  }, [typing])

  // ── Search state ─────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('')
  const [wrestlers,   setWrestlers]   = useState<WrestlerHit[]>([])
  const [wrestlerTotal, setWrestlerTotal] = useState(0)
  const [schools,     setSchools]     = useState<SchoolResult[]>([])
  const [searchOpen,  setSearchOpen]  = useState(false)

  // ── Gender persistence ───────────────────────────────────────────────────
  // When the path explicitly names a gender, that wins and we save it.
  // On gender-neutral pages (/schedule, /wrestler/…, etc.) we fall back to
  // the last saved preference so the header colour doesn't reset to boys.
  const [savedGender, setSavedGender] = useState<'boys' | 'girls'>('boys')
  useEffect(() => {
    const saved = localStorage.getItem('mw_gender') as 'boys' | 'girls' | null
    if (saved) setSavedGender(saved)
  }, [])
  useEffect(() => {
    if (pathname.includes('/girls')) {
      setSavedGender('girls')
      localStorage.setItem('mw_gender', 'girls')
    } else if (pathname.includes('/boys')) {
      setSavedGender('boys')
      localStorage.setItem('mw_gender', 'boys')
    }
  }, [pathname])

  const isBoys = pathname.includes('/boys') ? true
               : pathname.includes('/girls') ? false
               : pathname === '/postseason/team' ? true   // the boys team bracket
               : savedGender === 'boys'

  // ── Colour tokens ────────────────────────────────────────────────────────
  const rowOneBg    = isBoys ? 'bg-slate-900'  : 'bg-rose-900'
  const rowTwoBg    = isBoys ? 'bg-slate-800'  : 'bg-rose-800'
  const dropdownBg  = isBoys ? 'bg-slate-800 border-slate-700' : 'bg-rose-800 border-rose-700'
  const dropdownHov = isBoys ? 'hover:bg-slate-700' : 'hover:bg-rose-700'

  // ── Nav links (gender-aware) ─────────────────────────────────────────────
  const homeHref = '/'
  // menu: shown on hover (desktop) or tap. menuOnly: the label only opens the menu (no page of its own)
  type NavItem = { href: string; label: string; menu?: { href: string; label: string }[]; menuOnly?: boolean }
  const standingsHref = isBoys ? '/boys/standings' : '/girls/standings'
  const navItems: NavItem[] = [
    // a parent who scores for a team (Kyle 2026-12-11: "a new tab in the header appears - 'Live Scoring' make it first")
    ...(scores ? [{ href: '/score', label: 'Live Scoring' }] : []),
    { href: isBoys ? '/boys/schedule'    : '/girls/schedule',                    label: 'Scores'       },
    { href: standingsHref,                                                        label: 'Standings',
      menu: [{ href: `${standingsHref}?view=group`, label: 'Group' }, { href: `${standingsHref}?view=conference`, label: 'Conference' }] },
    { href: isBoys ? '/boys/leaderboards': '/girls/leaderboards',                label: 'Leaders'      },
    { href: isBoys ? '/boys/tournaments' : '/girls/tournaments',                 label: 'Tournaments'  },
    { href: isBoys ? '/boys/postseason'  : '/girls/postseason',                  label: 'Post Season', menuOnly: true,
      menu: isBoys
        ? [{ href: '/postseason/team', label: 'Team' }, { href: '/postseason/individual/boys', label: 'Individual' }]
        : [{ href: '/postseason/team/girls', label: 'Team' }, { href: '/postseason/individual/girls', label: 'Individual' }] },
    { href: isBoys ? '/boys/h2h'         : '/girls/h2h',                         label: 'H2H'          },
    // Insight: a menu of all its pages (Kyle 2026-11-18), the same list as its tabs (InsightShell)
    { href: isBoys ? '/boys/insight'     : '/girls/insight',                     label: 'Insight',
      menu: insightTabs(isBoys ? 'boys' : 'girls').map(t => ({ href: `${isBoys ? '/boys' : '/girls'}/insight/${t.key}`, label: t.label })) },
  ]

  // ── Auth ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const supabase = createSupabaseBrowser()
    function loadProfile(uid: string, userMeta?: Record<string, unknown>) {
      supabase.from('users').select('username').eq('id', uid).maybeSingle()
        .then(({ data: profile }) => {
          setUsername(profile?.username ?? (userMeta?.username as string) ?? null)
        })
      supabase.from('app_users').select('role').eq('id', uid).maybeSingle()
        .then(({ data: appUser }) => {
          setIsAdmin(appUser?.role === 'admin')
        })
      fetch('/api/score/mine', { cache: 'no-store' }).then(r => r.json()).then(d => {
        const on = (d?.scoring ?? 0) > 0
        setScores(on)
        try { if (on && sessionStorage.getItem(JOIN_FLAG)) { sessionStorage.removeItem(JOIN_FLAG); setScoreNew(true) } } catch { /* private mode */ }
      }).catch(() => {})
      fetch('/api/school-access/welcome', { cache: 'no-store' }).then(r => r.json()).then(d => setSchool(!!d?.school)).catch(() => {})
    }

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user)
      if (data.user) loadProfile(data.user.id, data.user.user_metadata)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        loadProfile(session.user.id, session.user.user_metadata)
      } else {
        setUsername(null)
        setIsAdmin(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  async function handleSignOut() {
    const supabase = createSupabaseBrowser()
    await supabase.auth.signOut()
    document.cookie = 'wrestling_pref=;path=/;max-age=0'
    setUser(null)
    setUsername(null)
    setUserOpen(false)
    router.refresh()
  }

  // ── Close user menu on outside click ─────────────────────────────────────
  useEffect(() => {
    if (!userOpen) return
    function onMouseDown(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserOpen(false); setMenuDemo(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [userOpen])

  // ── Close a tapped header menu on outside click ───────────────────────────
  useEffect(() => {
    if (!openMenu) return
    function onDown(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [openMenu])

  // ── Close everything on route change ─────────────────────────────────────
  useEffect(() => {
    setOpenMenu(null)
    setUserOpen(false)
    setSearchOpen(false)
    setSearchQuery('')
  }, [pathname])

  // ── Search: debounced parallel fetch ─────────────────────────────────────
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 2) {
      setWrestlers([])
      setSchools([])
      setSearchOpen(false)
      return
    }

    const timer = setTimeout(async () => {
      const supabase = createSupabaseBrowser()
      const parts = q.split(/\s+/)

      // wrestlers: nicknames, close spellings, every wrestler with the last name (src/lib/wrestlerSearch.ts)
      const wrestlerQuery = fetch(`/api/search/wrestlers?q=${encodeURIComponent(q)}&gender=${isBoys ? 'M' : 'F'}&limit=6`)
        .then(r => r.json() as Promise<{ total: number; rows: WrestlerHit[] }>).catch(() => ({ total: 0, rows: [] as WrestlerHit[] }))

      // schools: this side's season names and merges (src/app/api/search/schools)
      const schoolQuery = fetch(`/api/search/schools?q=${encodeURIComponent(q)}&gender=${isBoys ? 'M' : 'F'}`)
        .then(r => r.json() as Promise<{ rows: SchoolResult[] }>).then(d => ({ data: d.rows ?? [] })).catch(() => ({ data: [] as SchoolResult[] }))

      const [wrestlerRes, schoolRes] = await Promise.all([wrestlerQuery, schoolQuery])

setWrestlers(wrestlerRes.rows ?? [])
      setWrestlerTotal(wrestlerRes.total ?? 0)
      setSchools((schoolRes.data ?? []) as SchoolResult[])
      setSearchOpen(true)
    }, 300)

    return () => clearTimeout(timer)
  }, [searchQuery])

  // ── Close search dropdown on outside click ────────────────────────────────
  useEffect(() => {
    if (!searchOpen) return
    function onMouseDown(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node))
        setSearchOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [searchOpen])

  function handleResultClick() {
    setSearchOpen(false)
    setSearchQuery('')
  }

  const genderParam    = isBoys ? 'boys' : 'girls'
  const hasWrestlers   = wrestlers.length > 0
  const hasSchools     = schools.length > 0

  const genderToggle = (
    <div className="flex border border-white/30 flex-shrink-0">
      <button
        onClick={() => router.push(genderHome('boys'))}
        className={`px-4 py-1 text-xs font-bold tracking-wide transition-colors ${
          isBoys
            ? 'bg-white text-slate-900'
            : 'text-white/60 hover:text-white hover:bg-white/10'
        }`}
      >
        Boys
      </button>
      <button
        onClick={() => router.push(genderHome('girls'))}
        className={`px-4 py-1 text-xs font-bold tracking-wide transition-colors border-l border-white/30 ${
          !isBoys
            ? 'bg-rose-200 text-rose-900'
            : 'text-white/60 hover:text-white hover:bg-white/10'
        }`}
      >
        Girls
      </button>
    </div>
  )

  return (
    <>
    <header ref={headerRef} className={`${rowOneBg} ${typing ? 'relative' : 'sticky top-0'} z-40 shadow-none`}>

      {/* ── Row 1 — logo + auth ──────────────────────────────────────────── */}
      <div className={`px-4 py-2 flex items-center border-b border-black/30 ${proposed ? 'justify-start gap-2' : 'justify-between'}`}>

        {/* Logo */}
        <Link href={homeHref} className="inline-flex flex-col hover:opacity-90 transition-opacity">
          <Image
            src="/images/Mat Whizzer Header Logo.png"
            alt="Mat Whizzer"
            width={3411}
            height={540}
            className="h-10 w-auto"
            priority
          />
          {/* the tagline (Kyle 2026-12-04): a line, then Bebas Neue 20px spaced to the logo's width (253px at h-10), one line.
              It makes row 1 28px taller: the header is 167px (measured into --header-h; the score ticker sits under it, unpinned) */}
          <span className="h-px bg-white/80 mt-1 mb-[3px]" />
          <span className={`${bebas.className} block whitespace-nowrap leading-none text-white/80`} style={{ fontSize: 20, letterSpacing: '3.2px', marginRight: '-3.2px' }}>Tracking NJSIAA Wrestling</span>
        </Link>

        {/* Auth (proposed layout: left of the logo) */}
        <div className={`flex items-center gap-3 ${proposed ? 'order-first' : ''}`}>
          {user ? (
            <div ref={userMenuRef} className="relative">
              <button
                onClick={() => setUserOpen(v => !v)}
                className="flex items-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors px-2 py-1 rounded-none hover:bg-white/10"
              >
                <span className="w-7 h-7 rounded-none bg-white/20 flex items-center justify-center">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </span>
                {username && !proposed && <span className="hidden sm:inline text-sm">{username}</span>}
              </button>
              {userOpen && (
                <div className={`absolute ${proposed ? 'left-0' : 'right-0'} top-full mt-1 w-44 rounded-none shadow-none border border-black z-50 ${menuDemo ? 'overflow-visible' : 'overflow-hidden'} ${dropdownBg}`}>
                  <div className="px-4 py-2 border-b border-white/10">
                    <p className="text-xs text-slate-400">Signed in as</p>
                    <p className="text-sm text-white font-medium truncate">{username ?? user?.email ?? ''}</p>
                  </div>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      onClick={() => setUserOpen(false)}
                      className={`block w-full text-left px-4 py-3 text-sm text-slate-100 ${dropdownHov} hover:text-white transition-colors`}
                    >
                      Admin Panel
                    </Link>
                  )}
                  {school && (
                    <div className="relative">
                      <Link
                        href="/coach"
                        onClick={() => { setUserOpen(false); setMenuDemo(false) }}
                        className={`block w-full text-left px-4 py-3 text-sm font-semibold text-white ${dropdownHov} transition-colors ${menuDemo ? 'animate-pulse bg-emerald-600 outline outline-2 outline-emerald-300' : ''}`}
                      >
                        School Access Panel
                      </Link>
                      {menuDemo && (
                        <div className={`absolute top-0 z-50 w-56 border border-emerald-700 bg-white p-3 text-left shadow-xl ${proposed ? 'left-full ml-2' : 'right-full mr-2'} max-sm:static max-sm:m-0 max-sm:w-full`}>
                          <p className="text-sm font-bold text-slate-900">This is new</p>
                          <p className="mt-1 text-xs text-slate-700">School Access Panel is in this menu whenever you’re signed in. It opens your School Profile.</p>
                          <button onClick={() => setMenuDemo(false)} className="mt-2 bg-black px-3 py-1 text-xs font-semibold text-white">Got it</button>
                        </div>
                      )}
                    </div>
                  )}
                  {scores && (
                    <Link
                      href="/score"
                      onClick={() => setUserOpen(false)}
                      className={`block w-full text-left px-4 py-3 text-sm text-slate-100 ${dropdownHov} hover:text-white transition-colors`}
                    >
                      Live scoring
                    </Link>
                  )}
                  <Link
                    href="/settings"
                    onClick={() => setUserOpen(false)}
                    className={`block w-full text-left px-4 py-3 text-sm text-slate-100 ${dropdownHov} hover:text-white transition-colors`}
                  >
                    Settings
                  </Link>
                  <button
                    onClick={handleSignOut}
                    className={`block w-full text-left px-4 py-3 text-sm text-slate-100 ${dropdownHov} hover:text-white transition-colors`}
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/signin"
              className="text-sm text-slate-300 hover:text-white transition-colors px-3 py-1.5 rounded-none border border-white/20 hover:border-white/50"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* ── Row 2 — sub-nav ──────────────────────────────────────────────── */}
      <div ref={navRef}>
      {scoreNew && <><LiveScoringJoinStyle /><LiveScoringJoinNote onClose={() => setScoreNew(false)} /></>}
      <div className={`${rowTwoBg} border-b border-black overflow-x-auto sm:overflow-visible`}>
        <div className="flex items-center gap-0.5 px-3 py-1.5 whitespace-nowrap min-w-max w-full">

          {/* Nav links */}
          {navItems.map(item => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
              || (item.menu ?? []).some(m => pathname === m.href.split('?')[0])
            const itemClass = `px-3 py-1 text-sm transition-colors rounded-none ${
              isActive
                ? 'text-white font-semibold underline underline-offset-4'
                : 'text-white/70 hover:text-white hover:bg-white/10'
            }`
            const link = item.menuOnly ? (
              <button
                key={item.href}
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenu === item.label}
                onClick={() => setOpenMenu(o => (o === item.label ? null : item.label))}
                className={itemClass}
              >
                {item.label} <span className="text-[10px]">▾</span>
              </button>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={`${itemClass} ${scoreNew && item.href === '/score' ? JOIN_CLASS : ''}`}
              >
                <JoinLabel on={scoreNew && item.href === '/score'}>{item.label}</JoinLabel>
              </Link>
            )
            if (!item.menu) return link
            return (
              <div key={item.href} className="relative group">
                {link}
                <div className={`hidden ${openMenu === item.label ? 'sm:block' : ''} sm:group-hover:block absolute left-0 top-full pt-1.5 z-50`}>
                  <div className={`w-44 rounded-none border border-black overflow-hidden ${dropdownBg}`}>
                    {item.menu.map(m => (
                      <Link
                        key={m.label}
                        href={m.href}
                        className={`block px-4 py-2 text-sm text-slate-100 ${dropdownHov} hover:text-white transition-colors`}
                      >
                        {m.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}

          {/* Boys / Girls in the nav row: the 'live' layout only (desktop right-aligned, phones after the links) */}
          {!proposed && <>
            <div className="hidden sm:flex ml-auto">{genderToggle}</div>
            <div className="sm:hidden flex ml-4">{genderToggle}</div>
          </>}
        </div>
      </div>

      {/* Phones: a tapped menu opens as a strip under the nav row (the row scrolls sideways) */}
      {navItems.filter(i => i.menu && openMenu === i.label).map(i => (
        <div key={i.label} className={`sm:hidden ${rowTwoBg} border-b border-black flex`}>
          {i.menu!.map(m => (
            <Link key={m.label} href={m.href} className={`flex-1 text-center px-4 py-2 text-sm text-white ${dropdownHov}`}>
              {m.label}
            </Link>
          ))}
        </div>
      ))}
      </div>

      {/* ── Row 3 — combined search ───────────────────────────────────────── */}
      <div className={`${rowTwoBg} border-b border-black/60`}>
        <div className={`px-4 py-1 ${proposed ? 'flex items-center gap-2' : ''}`}>
          {/* proposed layout: Boys / Girls left of the search box, which takes the rest of the row */}
          {proposed && genderToggle}
          <div ref={searchRef} className={`relative ${proposed ? 'min-w-0 flex-1 max-w-lg' : 'w-full max-w-lg'}`}>
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') { setSearchOpen(false); setSearchQuery('') }
                // Enter: every match on the search page, to sort and narrow (Kyle 2026-11-29)
                if (e.key === 'Enter' && searchQuery.trim().length >= 2) { router.push(`/${isBoys ? 'boys' : 'girls'}/search?q=${encodeURIComponent(searchQuery.trim())}`); setSearchOpen(false) }
              }}
              placeholder="Search wrestlers or schools…"
              autoComplete="off"
              className="w-full border border-slate-300 rounded-none px-4 py-1.5 text-sm shadow-none focus:outline-none focus:ring-2 focus:ring-slate-500 bg-white text-slate-900 placeholder-slate-400"
            />

            {searchOpen && (
              <div className={`absolute left-0 right-0 top-full z-50 border border-black overflow-hidden ${dropdownBg}`}>
                {!hasWrestlers && !hasSchools ? (
                  <div className="px-4 py-3 text-sm text-white/50">
                    No results found
                  </div>
                ) : (
                  <>
                    {hasWrestlers && (
                      <div>
                        <div className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white/40 border-b border-white/10">
                          Wrestlers
                        </div>
                        {wrestlers.map(w => (
                          <Link prefetch={false}
                            key={w.id}
                            href={`/wrestler/${w.id}`}
                            onClick={handleResultClick}
                            className={`block px-4 py-2.5 text-sm text-white ${dropdownHov} transition-colors`}
                          >
                            <span className="font-medium">{w.name}</span>
                            {hitLine(w) && <span className="block text-xs text-white/50">{hitLine(w)}</span>}
                          </Link>
                        ))}
                        {wrestlerTotal > wrestlers.length && (
                          <Link
                            href={`/${genderParam}/search?q=${encodeURIComponent(searchQuery.trim())}`}
                            onClick={handleResultClick}
                            className={`block px-4 py-2 text-xs font-semibold text-white/70 ${dropdownHov} transition-colors`}
                          >
                            See all {wrestlerTotal} wrestlers →
                          </Link>
                        )}
                      </div>
                    )}

                    {hasSchools && (
                      <div className={hasWrestlers ? 'border-t border-white/10' : ''}>
                        <div className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white/40 border-b border-white/10">
                          Schools
                        </div>
                        {schools.map(s => (
                          <Link
                            key={s.id}
                            href={`/${genderParam}/schools/${s.id}`}
                            onClick={handleResultClick}
                            className={`flex items-center gap-2 px-4 py-2.5 text-sm text-white ${dropdownHov} transition-colors`}
                          >
                            {s.logo_url && (
                              <div className="w-5 h-5 rounded-full bg-white/10 p-0.5 shrink-0 flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={s.logo_url} alt="" aria-hidden className="w-full h-full object-contain" />
                              </div>
                            )}
                            {s.display_name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

    </header>
    {/* the score ticker under the header on every page, no longer pinned (Kyle 2026-12-06: "it takes up too much
        screen space"); Top 25 shows each school's rank, the fan's schools first in their colors */}
    <ScoreTicker key={isBoys ? 'M' : 'F'} gender={isBoys ? 'M' : 'F'} showRanks mine tournaments />
    </>
  )
}
